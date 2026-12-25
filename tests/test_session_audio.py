"""Pure transaction tests for scripts/session_audio.py (no audio device needed)."""
import importlib.util
import json
import pathlib
import tempfile
import unittest


ROOT = pathlib.Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("session_audio", ROOT / "scripts" / "session_audio.py")
session_audio = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(session_audio)


class FakeAdapter:
    def __init__(self, sessions, alive=True):
        self.sessions = sessions
        self.alive = alive
        self.mutations = []
        self.fail_on = None

    def list_sessions(self, target=None):
        return list(self.sessions)

    def is_alive(self, pid, identity):
        return self.alive

    def set_mute(self, session, value):
        if session is self.fail_on:
            self.fail_on = None
            raise OSError("device was removed")
        self.mutations.append((session["instanceId"], value))
        session["muted"] = value


class SessionAudioTransactions(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="easy-csdemo-audio-unit-")
        self.addCleanup(self.temp.cleanup)
        self.journal = str(pathlib.Path(self.temp.name) / "audio" / "job.json")

    def run_mute(self, sessions, adapter=None):
        adapter = adapter or FakeAdapter(sessions)
        result = session_audio.mute_transaction(
            42, "job", {"creationTime": "123"}, sessions, adapter, self.journal,
            launcher_pid=43, owner_pid=99,
        )
        return result, adapter

    def test_journal_is_durable_before_the_first_mutation(self):
        sessions = [{"instanceId": "|first|", "pid": 42, "muted": False}]
        adapter = FakeAdapter(sessions)
        seen = {}
        original = adapter.set_mute

        def check_journal(session, value):
            seen.update(json.loads(pathlib.Path(self.journal).read_text(encoding="utf-8")))
            return original(session, value)

        adapter.set_mute = check_journal
        result, _ = self.run_mute(sessions, adapter)
        self.assertTrue(result["ok"])
        self.assertEqual(result["count"], 1)
        self.assertEqual(seen["targetPid"], 42)
        self.assertEqual(seen["ownerPid"], 99)
        self.assertEqual(seen["launcherPid"], 43)
        self.assertEqual(seen["identity"], {"creationTime": "123"})
        self.assertEqual(seen["sessions"][0]["instanceId"], "|first|")
        self.assertEqual(adapter.mutations, [("|first|", True)])

    def test_already_muted_sessions_are_never_touched_or_remembered(self):
        sessions = [{"instanceId": "|keep|", "pid": 42, "muted": True}]
        result, adapter = self.run_mute(sessions)
        self.assertTrue(result["ok"])
        self.assertEqual(result["count"], 0)
        self.assertEqual(result["matched"], 1)
        self.assertEqual(adapter.mutations, [])
        self.assertFalse(pathlib.Path(self.journal).exists())

    def test_mixed_sessions_only_mute_original_false_and_restore_preserves_original_true(self):
        first = {"instanceId": "|a|", "pid": 42, "muted": False}
        kept = {"instanceId": "|b|", "pid": 42, "muted": True}
        result, adapter = self.run_mute([first, kept])
        self.assertEqual(result["count"], 1)
        self.assertEqual(adapter.mutations, [("|a|", True)])
        # Even if another process changes a user-muted session, our transaction
        # only restores sessions whose original state was unmuted.
        kept["muted"] = False
        result = session_audio.restore_transaction(self.journal, adapter)
        self.assertTrue(result["ok"])
        self.assertEqual(result["restored"], 1)
        self.assertEqual(result["preserved"], 1)
        self.assertFalse(first["muted"])
        self.assertFalse(kept["muted"])
        self.assertEqual(adapter.mutations, [("|a|", True), ("|a|", False)])
        self.assertFalse(pathlib.Path(self.journal).exists())

    def test_restore_matches_instance_id_not_new_enumeration_position(self):
        target = {"instanceId": "|ours|", "pid": 42, "muted": False}
        result, _ = self.run_mute([target])
        self.assertTrue(result["ok"])
        # A re-enumeration can reorder sessions. The unrelated session at the old
        # index must be left alone; our exact instance is restored.
        unrelated = {"instanceId": "|other-app|", "pid": 8, "muted": False}
        fresh_target = {"instanceId": "|ours|", "pid": 42, "muted": True}
        fresh = FakeAdapter([unrelated, fresh_target])
        result = session_audio.restore_transaction(self.journal, fresh)
        self.assertTrue(result["ok"])
        self.assertEqual(fresh.mutations, [("|ours|", False)])
        self.assertFalse(unrelated["muted"])

    def test_partial_mutation_failure_rolls_back_and_removes_journal(self):
        one = {"instanceId": "|a|", "pid": 42, "muted": False}
        two = {"instanceId": "|b|", "pid": 42, "muted": False}
        adapter = FakeAdapter([one, two])
        adapter.fail_on = two
        result, _ = self.run_mute([one, two], adapter)
        self.assertFalse(result["ok"])
        self.assertIn("回滚成功", result["error"])
        self.assertFalse(one["muted"])
        self.assertFalse(two["muted"])
        self.assertFalse(pathlib.Path(self.journal).exists())

    def test_missing_unmuted_session_keeps_journal_for_retry(self):
        target = {"instanceId": "|ours|", "pid": 42, "muted": False}
        result, _ = self.run_mute([target])
        self.assertTrue(result["ok"])
        result = session_audio.restore_transaction(self.journal, FakeAdapter([]))
        self.assertFalse(result["ok"])
        self.assertEqual(result["code"], "restore_incomplete")
        self.assertEqual(len(result["missing"]), 1)
        self.assertTrue(pathlib.Path(self.journal).exists())

    def test_target_gone_is_explicit_and_keeps_journal_for_repair_diagnostics(self):
        target = {"instanceId": "|ours|", "pid": 42, "muted": False}
        result, _ = self.run_mute([target])
        self.assertTrue(result["ok"])
        result = session_audio.restore_transaction(self.journal, FakeAdapter([], alive=False))
        self.assertFalse(result["ok"])
        self.assertEqual(result["code"], "target_gone")
        self.assertTrue(pathlib.Path(self.journal).exists())

    def test_missing_journal_is_idempotent_success(self):
        result = session_audio.restore_transaction(self.journal, FakeAdapter([]))
        self.assertTrue(result["ok"])
        self.assertTrue(result["noJournal"])
        self.assertEqual(result["restored"], 0)

    def test_repair_only_touches_currently_muted_sessions(self):
        muted = {"instanceId": "|muted|", "pid": 42, "muted": True}
        normal = {"instanceId": "|normal|", "pid": 42, "muted": False}
        adapter = FakeAdapter([muted, normal])
        result = session_audio.repair_sessions([muted, normal], adapter)
        self.assertTrue(result["ok"])
        self.assertEqual(result["restored"], 1)
        self.assertEqual(adapter.mutations, [("|muted|", False)])


if __name__ == "__main__":
    unittest.main(verbosity=2)
