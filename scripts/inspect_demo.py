"""Inspect a CS2 demo once and return a compact JSON timeline for recording.

Usage: python inspect_demo.py <demo.dem> <directory containing demoparser2 and polars>
The output is UTF-8 JSON on stdout. No game process is touched here.
"""
import sys, os, json, math, bisect


def clean(value):
    if value is None:
        return None
    if isinstance(value, float) and math.isnan(value):
        return None
    try:
        if value != value:  # pandas/polars NaN-like sentinel
            return None
    except Exception:
        pass
    if hasattr(value, "item"):
        try:
            value = value.item()
        except Exception:
            pass
    return value


def text(value, fallback=""):
    value = clean(value)
    return fallback if value is None else str(value)


def main():
    if len(sys.argv) < 3:
        raise SystemExit("usage: inspect_demo.py <demo.dem> <parserDepsDir>")
    demo = os.path.abspath(sys.argv[1])
    deps = os.path.abspath(sys.argv[2])
    if deps and os.path.isdir(deps):
        sys.path.insert(0, deps)
    try:
        from demoparser2 import DemoParser
    except Exception as exc:
        raise SystemExit(
            "需要 demoparser2。请用插件的 pythonPath 执行 -m pip install -r requirements.txt，"
            "或把 parserDepsDir 指向已安装依赖的目录。原始错误: " + repr(exc)
        )
    parser = DemoParser(demo)
    header = parser.parse_header() or {}
    deaths = parser.parse_event("player_death")
    round_start = parser.parse_event("round_start")
    try:
        planted_events = parser.parse_event("bomb_planted")
    except Exception:
        planted_events = None
    try:
        defused_events = parser.parse_event("bomb_defused")
    except Exception:
        defused_events = None
    round_starts = sorted({int(x) for x in round_start["tick"].tolist()}) if len(round_start) else []
    ticks = parser.parse_ticks(["tick", "user_id", "name", "team_num"])
    if len(ticks) == 0:
        raise RuntimeError("demo 没有可解析的玩家状态帧")
    max_tick = int(ticks["tick"].max())
    min_tick = int(ticks["tick"].min())
    # map and max_tick are needed even when this demo has zero deaths.
    cols = ["steamid", "user_id", "name", "team_num"]
    for col in cols:
        if col not in ticks.columns:
            raise RuntimeError("当前 demoparser2 输出缺少字段: " + col)
    # Some platform recordings (observed on 5E) start during a warm-up where only the
    # recording client is present in the first tick. Build the roster from all observed
    # players (latest identity per SteamID64), never from the first tick alone.
    latest_rows = (
        ticks.sort_values("tick", kind="stable")
        .drop_duplicates(subset=["steamid"], keep="last")
        .to_dict("records")
    )
    players = {}
    for row in latest_rows:
        sid = text(row.get("steamid"))
        uid = clean(row.get("user_id"))
        if not sid or uid is None:
            continue
        try:
            team_num = int(clean(row.get("team_num")) or 0)
        except Exception:
            team_num = 0
        name = text(row.get("name"), "未知玩家")
        players[sid] = {
            "steamId": sid,
            "name": name,
            "userId": int(uid),
            "entityIndex": int(uid) + 1,
            "teamNum": team_num,
            "team": "T" if team_num == 2 else ("CT" if team_num == 3 else "未知"),
            "kills": [],
            "deaths": [],
            "killCount": 0,
            "deathCount": 0,
        }
    del ticks  # large frame table no longer needed
    if not players:
        raise RuntimeError("未能建立玩家到 HLAE 实体索引的映射")

    def round_of(tick):
        return bisect.bisect_right(round_starts, int(tick))

    death_rows = []
    for row in deaths.to_dict("records"):
        tick = int(clean(row.get("tick")) or 0)
        attacker = text(row.get("attacker_steamid"))
        victim = text(row.get("user_steamid"))
        attacker_name = text(row.get("attacker_name"), players.get(attacker, {}).get("name", "环境/自杀"))
        victim_name = text(row.get("user_name"), players.get(victim, {}).get("name", "未知受害者"))
        weapon = text(row.get("weapon"), "unknown")
        headshot = bool(clean(row.get("headshot")) or False)
        rnd = round_of(tick)
        base = {
            "tick": tick, "round": rnd, "weapon": weapon, "headshot": headshot,
            "victimId": victim, "victimName": victim_name,
            "attackerId": attacker, "attackerName": attacker_name,
            "assisterName": text(row.get("assister_name"), "") or None,
            # These fields are optional across demo protobuf versions. Keep only
            # informative highlights; false flags do not alter normal recording.
            "noscope": bool(clean(row.get("noscope")) or False),
            "attackerblind": bool(clean(row.get("attackerblind")) or False),
            "penetrated": int(clean(row.get("penetrated")) or 0),
            "thrusmoke": bool(clean(row.get("thrusmoke")) or False),
            "distance": float(clean(row.get("distance")) or 0),
            "teamKill": bool(attacker and victim and attacker != victim
                             and attacker in players and victim in players
                             and players[attacker]["teamNum"] == players[victim]["teamNum"]),
        }
        death_rows.append(base)
        # A player's kill highlight is recorded from the attacker's POV.
        if attacker and victim and attacker != victim and attacker in players:
            players[attacker]["kills"].append(dict(base, kind="kill", opponentId=victim,
                                                     opponentName=victim_name))
        # A death highlight is recorded from the victim's POV, including self/environment deaths.
        if victim in players:
            players[victim]["deaths"].append(dict(base, kind="death", opponentId=attacker,
                                                   opponentName=attacker_name))
    for p in players.values():
        p["kills"].sort(key=lambda e: (e["tick"], e["victimId"]))
        p["deaths"].sort(key=lambda e: (e["tick"], e["attackerId"]))
        p["killCount"] = len(p["kills"])
        p["deathCount"] = len(p["deaths"])

    # The C4 fuse is about 40 seconds. Emit enough information for the host to
    # label a genuinely last-second defuse without turning every completed
    # defuse into a highlight. Missing events on older demos are simply omitted.
    planted = []
    if planted_events is not None and len(planted_events):
        for row in planted_events.to_dict("records"):
            tick = int(clean(row.get("tick")) or 0)
            if tick:
                planted.append(tick)
    planted.sort()
    special = []
    if defused_events is not None and len(defused_events):
        for row in defused_events.to_dict("records"):
            tick = int(clean(row.get("tick")) or 0)
            if not tick:
                continue
            earlier = [t for t in planted if t <= tick]
            elapsed = tick - earlier[-1] if earlier else None
            player_id = text(row.get("user_steamid"))
            player_name = text(row.get("user_name"), players.get(player_id, {}).get("name", ""))
            special.append({
                "kind": "defuse", "tick": tick, "round": round_of(tick),
                "playerId": player_id, "playerName": player_name,
                "plantedTick": earlier[-1] if earlier else None, "elapsedTicks": elapsed,
            })
    # Scoreboard is descriptive metadata for the demo cards; a missing/unknown
    # round_end field on an older parser must never block recording.
    score_t = score_ct = 0
    try:
        ends = parser.parse_event("round_end")
        for row in ends.to_dict("records"):
            winner = int(clean(row.get("winner")) or 0)
            if winner == 2:
                score_t += 1
            elif winner == 3:
                score_ct += 1
    except Exception:
        score_t = score_ct = None
    result = {
        "schema": 1,
        "path": demo,
        "fileName": os.path.basename(demo),
        "mapName": text(header.get("map_name"), "unknown_map"),
        "serverName": text(header.get("server_name"), ""),
        "clientName": text(header.get("client_name"), ""),
        "demoVersion": text(header.get("demo_version_name"), ""),
        "patchVersion": text(header.get("patch_version"), ""),
        "minTick": min_tick,
        "maxTick": max_tick,
        "roundStarts": round_starts,
        "roundCount": len(round_starts),
        "deathEventCount": len(death_rows),
        "score": {"t": score_t, "ct": score_ct},
        "special": special,
        "players": sorted(players.values(), key=lambda p: (p["entityIndex"], p["name"])),
    }
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    json.dump(result, sys.stdout, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
