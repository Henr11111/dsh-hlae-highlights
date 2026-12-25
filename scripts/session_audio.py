"""Recoverable, process-scoped Windows session audio control for Easy CSDemo Recording.

The helper never changes global endpoint volume.  It only targets audio sessions
for one explicit PID, records the original per-session state in an atomic journal
*before* muting, and restores by session instance identifier (never by list index).
If the target process disappears while muted, Windows may remember the per-app
mute; the next normal launch can then be repaired explicitly with ``repair``.

The module keeps COM access behind a small adapter so transaction logic can be
unit-tested with fake sessions without initializing Windows audio.
"""
import argparse
import ctypes
import json
import os
import subprocess
import sys
import time
import uuid

JOURNAL_VERSION = 1
STILL_ACTIVE = 259
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000

if os.name == "nt":
    from ctypes import POINTER, byref, c_void_p, c_ulong, c_long, c_int, c_ushort, c_ubyte, c_wchar_p
    ole32 = ctypes.windll.ole32
    kernel32 = ctypes.windll.kernel32
    oleaut32 = ctypes.windll.oleaut32
    ole32.CoInitializeEx.argtypes = [c_void_p, c_ulong]
    ole32.CoInitializeEx.restype = c_long
    ole32.CoCreateInstance.argtypes = [c_void_p, c_void_p, c_ulong, c_void_p, POINTER(c_void_p)]
    ole32.CoCreateInstance.restype = c_long
    ole32.CoTaskMemFree.argtypes = [c_void_p]
    ole32.CoTaskMemFree.restype = None
    kernel32.OpenProcess.argtypes = [c_ulong, c_int, c_ulong]
    kernel32.OpenProcess.restype = c_void_p
    kernel32.GetExitCodeProcess.argtypes = [c_void_p, POINTER(c_ulong)]
    kernel32.GetExitCodeProcess.restype = c_int
    kernel32.GetProcessTimes.argtypes = [c_void_p] + [POINTER(ctypes.c_ulonglong)] * 4
    kernel32.GetProcessTimes.restype = c_int
    kernel32.QueryFullProcessImageNameW.argtypes = [c_void_p, c_ulong, c_wchar_p, POINTER(c_ulong)]
    kernel32.QueryFullProcessImageNameW.restype = c_int
    kernel32.CloseHandle.argtypes = [c_void_p]
    kernel32.CloseHandle.restype = c_int
else:
    POINTER = byref = c_void_p = c_ulong = c_long = c_int = c_ushort = c_ubyte = c_wchar_p = None


# ---- Pure journal/state algorithms (also exercised by tests) -----------------

class FakeSession:
    def __init__(self, instance_id, pid, muted=False):
        self.instance_id = instance_id
        self.pid = pid
        self.muted = bool(muted)
        self.mutations = 0

    def get_mute(self):
        return self.muted

    def set_mute(self, value):
        self.mutations += 1
        self.muted = bool(value)


def atomic_json_write(path, value):
    folder = os.path.dirname(os.path.abspath(path))
    os.makedirs(folder, exist_ok=True)
    temp = f"{path}.tmp-{os.getpid()}-{time.time_ns()}"
    with open(temp, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(value, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(temp, path)


def read_journal(path):
    with open(path, "r", encoding="utf-8-sig") as handle:
        value = json.load(handle)
    if not isinstance(value, dict) or value.get("version") != JOURNAL_VERSION:
        raise ValueError("不支持的音频事务记录版本")
    if not isinstance(value.get("sessions"), list):
        raise ValueError("音频事务缺少会话列表")
    return value


def remove_quiet(path):
    try:
        os.remove(path)
    except FileNotFoundError:
        pass


def mute_transaction(target_pid, job_id, identity, sessions, adapter, journal_path, launcher_pid=None, owner_pid=None, owner_identity=None):
    """Journal first, then mute only sessions that were not already muted by the user."""
    if os.path.exists(journal_path):
        raise RuntimeError("该任务的音频事务记录已存在，拒绝覆盖")
    entries = []
    for session in sessions:
        entries.append({
            "instanceId": str(session["instanceId"]), "pid": int(session["pid"]),
            "originalMuted": bool(session["muted"]),
        })
    changed = [entry for entry in entries if not entry["originalMuted"]]
    if not changed:
        return {"ok": True, "count": 0, "matched": len(entries), "original": [int(e["originalMuted"]) for e in entries], "changed": []}
    journal = {
        "version": JOURNAL_VERSION, "jobId": str(job_id), "targetPid": int(target_pid),
        "ownerPid": owner_pid, "ownerIdentity": owner_identity or {}, "launcherPid": launcher_pid, "identity": identity or {},
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "sessions": entries,
    }
    # The journal is durable BEFORE the first SetMute.  Recovery after any later
    # failure is allowed to call SetMute(false) on an original-false session;
    # doing so before the corresponding mute landed is harmless and idempotent.
    atomic_json_write(journal_path, journal)
    changed_ids = {entry["instanceId"] for entry in changed}
    try:
        for session in sessions:
            if session["instanceId"] in changed_ids:
                adapter.set_mute(session, True)
    except Exception as exc:
        rollback = restore_transaction(journal_path, adapter)
        return {"ok": False, "error": f"静音中途失败：{exc}；回滚{'成功' if rollback.get('ok') else '未完成'}", "journalKept": not rollback.get("ok")}
    return {"ok": True, "count": len(changed), "matched": len(entries), "original": [int(e["originalMuted"]) for e in entries], "changed": [e["instanceId"] for e in changed]}


def restore_transaction(journal_path, adapter):
    """Restore only original-unmuted sessions, matched by instance identifier."""
    try:
        journal = read_journal(journal_path)
    except FileNotFoundError:
        return {"ok": True, "restored": 0, "preserved": 0, "missing": [], "noJournal": True}
    entries = journal["sessions"]
    target_pid = int(journal["targetPid"])
    identity = journal.get("identity") or {}
    alive = bool(adapter.is_alive(target_pid, identity))
    sessions = adapter.list_sessions(target_pid if alive else None)
    by_id = {str(s["instanceId"]): s for s in sessions}
    restored, preserved, missing, errors = 0, 0, [], []
    for entry in entries:
        if entry["originalMuted"]:
            preserved += 1
            continue
        session = by_id.get(str(entry["instanceId"]))
        if session is None:
            missing.append(entry["instanceId"])
            continue
        try:
            adapter.set_mute(session, False)
            restored += 1
        except Exception as exc:
            errors.append(str(exc))
    if missing or errors:
        gone = not alive and not missing or not alive and len(missing) == len([e for e in entries if not e["originalMuted"]])
        code = "target_gone" if gone else "restore_incomplete"
        detail = "目标 CS2 已退出，无法再访问其原音频会话" if gone else f"尚有 {len(missing)} 个原会话未找到、{len(errors)} 个恢复失败"
        return {"ok": False, "code": code, "error": detail, "restored": restored, "preserved": preserved, "missing": missing, "errors": errors, "journalKept": True}
    # Keep originalTrue sessions untouched even if their current state differs.
    remove_quiet(journal_path)
    return {"ok": True, "restored": restored, "preserved": preserved, "missing": [], "noJournal": False}


def repair_sessions(sessions, adapter):
    """Explicit user-requested repair: unmute every session of a normal CS2 PID."""
    restored, errors = 0, []
    for session in sessions:
        if not session["muted"]:
            continue
        try:
            adapter.set_mute(session, False)
            restored += 1
        except Exception as exc:
            errors.append(str(exc))
    if errors:
        return {"ok": False, "error": str(len(errors)) + " audio session(s) could not be unmuted: " + "; ".join(errors)[:300], "restored": restored}
    return {"ok": True, "okCount": len(sessions), "restored": restored}


def process_alive(pid):
    if not pid or pid <= 0:
        return False
    if os.name != "nt":
        try:
            os.kill(pid, 0)
            return True
        except OSError:
            return False
    handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, int(pid))
    if not handle:
        return False
    try:
        code = c_ulong()
        if not kernel32.GetExitCodeProcess(handle, byref(code)):
            return False
        return code.value == STILL_ACTIVE
    finally:
        kernel32.CloseHandle(handle)


# ---- Windows Core Audio adapter -----------------------------------------------

class GUID(ctypes.Structure if os.name == "nt" else object):
    _fields_ = [("Data1", c_ulong), ("Data2", c_ushort), ("Data3", c_ushort), ("Data4", c_ubyte * 8)]


def guid(text):
    return GUID.from_buffer_copy(uuid.UUID(text).bytes_le)


if os.name == "nt":
    CLSID_ENUM = guid("BCDE0395-E52F-467C-8E3D-C4579291692E")
    IID_ENUM = guid("A95664D2-9614-4F35-A746-DE8DB63617E6")
    IID_MANAGER2 = guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F")
    IID_CONTROL2 = guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D")
    IID_VOLUME = guid("87CE5498-68D6-44E5-9215-6DA47EF883D8")
    CLSCTX_ALL = 23


def fn(ptr, index, restype, *argtypes):
    if not ptr:
        raise RuntimeError("null COM pointer")
    table = ctypes.cast(ptr, POINTER(POINTER(c_void_p))).contents
    return ctypes.WINFUNCTYPE(restype, c_void_p, *argtypes)(table[index])


def release(ptr):
    if ptr:
        try:
            fn(ptr, 2, c_ulong)(ptr)
        except Exception:
            pass


def check(hr, what):
    if hr < 0:
        raise OSError(f"{what} failed: HRESULT 0x{hr & 0xffffffff:08x}")


class ComSession(dict):
    pass


class WindowsAudioAdapter:
    """ISimpleAudioVolume vtable after IUnknown:
    3 SetMasterVolume, 4 GetMasterVolume, 5 SetMute, 6 GetMute.
    Session identifiers come from IAudioSessionControl2 slots 12/13.
    """
    def list_sessions(self, target=None):
        hr = ole32.CoInitializeEx(None, 0)
        if hr not in (0, 1):
            check(hr, "CoInitializeEx")
        enum = c_void_p()
        device = c_void_p()
        manager = c_void_p()
        enumerator = c_void_p()
        result = []
        try:
            check(ole32.CoCreateInstance(byref(CLSID_ENUM), None, CLSCTX_ALL, byref(IID_ENUM), byref(enum)), "MMDeviceEnumerator")
            check(fn(enum, 4, c_long, c_int, c_int, POINTER(c_void_p))(enum, 0, 0, byref(device)), "GetDefaultAudioEndpoint")
            check(fn(device, 3, c_long, POINTER(GUID), c_ulong, c_void_p, POINTER(c_void_p))(device, byref(IID_MANAGER2), CLSCTX_ALL, None, byref(manager)), "Activate IAudioSessionManager2")
            check(fn(manager, 5, c_long, POINTER(c_void_p))(manager, byref(enumerator)), "GetSessionEnumerator")
            count = c_int()
            check(fn(enumerator, 3, c_long, POINTER(c_int))(enumerator, byref(count)), "GetCount")
            for i in range(count.value):
                ctrl, ctrl2, vol = c_void_p(), c_void_p(), c_void_p()
                try:
                    if fn(enumerator, 4, c_long, c_int, POINTER(c_void_p))(enumerator, i, byref(ctrl)) < 0 or not ctrl:
                        continue
                    if fn(ctrl, 0, c_long, POINTER(GUID), POINTER(c_void_p))(ctrl, byref(IID_CONTROL2), byref(ctrl2)) < 0 or not ctrl2:
                        continue
                    pid = c_ulong()
                    if fn(ctrl2, 14, c_ulong, POINTER(c_ulong))(ctrl2, byref(pid)) != 0:
                        continue
                    if target is not None and pid.value != int(target):
                        continue
                    if pid.value == 0 and target is None:
                        continue
                    ident = c_void_p()
                    check(fn(ctrl2, 13, c_long, POINTER(c_void_p))(ctrl2, byref(ident)), "GetSessionInstanceIdentifier")
                    if not ident.value:
                        continue
                    instance_id = ctypes.wstring_at(ident.value)
                    # COM string returns from this API are CoTaskMem-allocated,
                    # not SysAllocString BSTRs.  SysFreeString corrupts the heap.
                    ole32.CoTaskMemFree(ident.value)
                    if fn(ctrl2, 0, c_long, POINTER(GUID), POINTER(c_void_p))(ctrl2, byref(IID_VOLUME), byref(vol)) < 0 or not vol:
                        continue
                    object_ = ComSession(pid=int(pid.value), instanceId=instance_id, volume=vol)
                    # ISimpleAudioVolume: SetMute=5, GetMute=6 (after SetMasterVolume/GetMasterVolume).
                    state = c_int()
                    check(fn(vol, 6, c_long, POINTER(c_int))(vol, byref(state)), "GetMute")
                    object_["muted"] = bool(state.value)
                    vol_for_result = vol
                    vol = None
                    result.append((object_, vol_for_result))
                finally:
                    release(vol)
                    release(ctrl2)
                    release(ctrl)
            return result
        finally:
            release(enumerator)
            release(manager)
            release(device)
            release(enum)

    def set_mute(self, session, value):
        ptr = session.get("volume")
        if not ptr:
            raise RuntimeError("音频会话已失效")
        check(fn(ptr, 5, c_long, c_int, c_void_p)(ptr, 1 if value else 0, None), "SetMute")

    def is_alive(self, pid, identity):
        if not process_alive(pid):
            return False
        expected = str((identity or {}).get("creationTime", ""))
        if expected:
            now = process_identity(pid)
            if not now or str(now.get("creationTime")) != expected:
                return False
        return True

    @staticmethod
    def close(rows):
        for session, pointer in rows:
            release(pointer)


def process_identity(pid):
    if os.name != "nt" or not pid or pid <= 0:
        return None
    handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, int(pid))
    if not handle:
        return None
    try:
        code = c_ulong()
        if not kernel32.GetExitCodeProcess(handle, byref(code)) or code.value != STILL_ACTIVE:
            return None
        creation, exit_, kernel, user = (ctypes.c_ulonglong() for _ in range(4))
        creation_time = None
        if kernel32.GetProcessTimes(handle, byref(creation), byref(exit_), byref(kernel), byref(user)):
            creation_time = str(creation.value)
        buf = ctypes.create_unicode_buffer(32768)
        length = c_ulong(len(buf))
        exe = buf.value if kernel32.QueryFullProcessImageNameW(handle, 0, buf, byref(length)) else ""
        return {"pid": int(pid), "creationTime": creation_time, "exePath": exe}
    finally:
        kernel32.CloseHandle(handle)


def live_rows(target=None):
    adapter = WindowsAudioAdapter()
    rows = adapter.list_sessions(target)
    return adapter, rows


def public_session(session):
    return {"pid": session["pid"], "instanceId": session["instanceId"], "muted": bool(session["muted"])}


def build_adapter(rows):
    adapter = WindowsAudioAdapter()
    adapter._rows = rows
    return adapter


def kill_tree(pid):
    if not pid or int(pid) <= 0:
        return
    try:
        subprocess.run(["taskkill", "/PID", str(int(pid)), "/T", "/F"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=6, check=False)
    except Exception:
        pass


def serve():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["mute", "restore", "recover", "inspect", "repair", "guard"])
    parser.add_argument("--pid", type=int)
    parser.add_argument("--journal", default="")
    parser.add_argument("--job-id", default="")
    parser.add_argument("--owner-pid", type=int)
    parser.add_argument("--launcher-pid", type=int)
    parser.add_argument("--parent-pid", type=int)
    parser.add_argument("--terminate", action="store_true")
    parser.add_argument("--retries", type=int, default=1)
    parser.add_argument("--interval", type=float, default=0.25)
    parser.add_argument("--timeout", type=float, default=600)
    args = parser.parse_args()
    try:
        if args.action == "mute":
            if not args.pid or args.pid <= 0 or not args.journal:
                raise ValueError("mute 需要有效的 --pid 与 --journal")
            adapter, rows = live_rows(args.pid)
            try:
                identity = process_identity(args.pid)
                if not identity:
                    raise RuntimeError("无法读取目标进程身份，未修改音频")
                sessions = []
                for session, pointer in rows:
                    session["volume"] = pointer
                    sessions.append(session)
                owner_identity = process_identity(args.owner_pid) if args.owner_pid else None
                result = mute_transaction(args.pid, args.job_id or os.path.basename(args.journal), identity, sessions, adapter, args.journal, args.launcher_pid, args.owner_pid, owner_identity)
            finally:
                adapter.close(rows)
        elif args.action in ("restore", "recover"):
            if not args.journal:
                raise ValueError("恢复需要 --journal")
            result = None
            for attempt in range(max(1, args.retries)):
                if attempt:
                    time.sleep(max(0.05, args.interval))
                adapter, rows = live_rows(None)
                try:
                    # Bind the fresh enumeration to the restore adapter.  The
                    # journal's saved instance IDs (never list positions or PIDs)
                    # are what identify the sessions we are allowed to unmute.
                    class BoundAdapter(WindowsAudioAdapter):
                        def list_sessions(self_inner, target=None):
                            return [dict(session, volume=pointer) for session, pointer in rows]
                        def close(self_inner, rows_inner):
                            return None
                    result = restore_transaction(args.journal, BoundAdapter())
                finally:
                    adapter.close(rows)
                if result.get("ok") or result.get("code") == "target_gone":
                    break
            if args.terminate and result.get("ok") and args.pid:
                kill_tree(args.pid)
                kill_tree(args.launcher_pid)
        elif args.action == "inspect":
            if not args.pid or args.pid <= 0:
                raise ValueError("inspect 需要 --pid")
            adapter, rows = live_rows(args.pid)
            try:
                sessions = [public_session(s) for s, _ in rows]
                result = {"ok": True, "pid": args.pid, "count": len(sessions), "muted": sum(1 for s in sessions if s["muted"]), "sessions": sessions}
            finally:
                adapter.close(rows)
        elif args.action == "repair":
            if not args.pid or args.pid <= 0:
                raise ValueError("repair 需要 --pid")
            adapter, rows = live_rows(args.pid)
            try:
                sessions = [dict(s, volume=p) for s, p in rows]
                result = repair_sessions(sessions, adapter)
                result["pid"] = args.pid
            finally:
                adapter.close(rows)
        else:  # guard
            if not args.journal or not args.parent_pid:
                raise ValueError("guard 需要 --journal 与 --parent-pid")
            deadline = time.time() + max(1, args.timeout)
            result = {"ok": True, "guard": "waiting"}
            while time.time() < deadline:
                if not os.path.exists(args.journal):
                    result = {"ok": True, "guard": "journal released"}
                    break
                try:
                    journal = read_journal(args.journal)
                except Exception:
                    time.sleep(args.interval)
                    continue
                target_pid = int(journal.get("targetPid") or 0)
                target_alive = bool(WindowsAudioAdapter().is_alive(target_pid, journal.get("identity") or {}))
                parent_alive = bool(WindowsAudioAdapter().is_alive(args.parent_pid, journal.get("ownerIdentity") or {}))
                if not parent_alive or not target_alive:
                    adapter, rows = live_rows(None)
                    try:
                        class BoundAdapter(WindowsAudioAdapter):
                            def list_sessions(self_inner, target=None):
                                return [dict(s, volume=p) for s, p in rows]
                            def close(self_inner, rows_inner):
                                return None
                        result = restore_transaction(args.journal, BoundAdapter())
                    finally:
                        adapter.close(rows)
                    if result.get("ok"):
                        kill_tree(target_pid)
                        kill_tree(journal.get("launcherPid"))
                        result["guard"] = "restored"
                        break
                    if result.get("code") == "target_gone":
                        # No live session exists to change.  Keep the record for
                        # diagnosis; the explicit repair action can fix the next launch.
                        result["guard"] = "target_gone"
                        break
                time.sleep(max(0.05, args.interval))
        print(json.dumps(result, ensure_ascii=False), flush=True)
        if not result.get("ok"):
            raise SystemExit(1)
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False), flush=True)
        raise SystemExit(1)


if __name__ == "__main__":
    serve()
