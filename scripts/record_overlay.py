"""Full-screen recording progress guard for Windows.

The process that calls BlockInput(True) must also call BlockInput(False).  All exit
paths below release the input lock.  A heartbeat from the Node job prevents an
orphaned overlay from keeping the desktop locked if the host process exits.
"""
import argparse
import ctypes
import json
import os
import sys
import time

try:
    import tkinter as tk
except Exception as exc:  # pragma: no cover - depends on the local Python build
    print(json.dumps({"overlay": "unavailable", "error": str(exc)}), flush=True)
    raise SystemExit(2)


def read_state(path):
    for _ in range(5):
        try:
            with open(path, "r", encoding="utf-8") as handle:
                return json.load(handle)
        except (OSError, ValueError):
            time.sleep(0.025)
    return {}


def text_fitting(canvas, value, max_width, start_size, min_size=14, bold=False):
    """Return a size at which a single line fits the supplied pixel width."""
    size = start_size
    while size > min_size:
        canvas.config(font=("Microsoft YaHei UI", size, "bold" if bold else "normal"))
        if canvas.bbox("measure", text=value) and canvas.bbox("measure")[2] <= max_width:
            break
        size -= 1
    return size


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--state", required=True)
    parser.add_argument("--ready", required=True)
    parser.add_argument("--heartbeat-sec", type=float, default=15.0)
    args = parser.parse_args()
    user32 = ctypes.windll.user32
    user32.BlockInput.argtypes = [ctypes.c_int]
    user32.BlockInput.restype = ctypes.c_int
    locked = False
    released = False
    closed_at = None
    last_beat = None
    beat_since = time.monotonic()
    last_key = None

    root = tk.Tk()
    root.title("EASY CSDEMO RECORDING · 录制进度")
    root.configure(bg="#0b1220")
    root.overrideredirect(True)
    root.attributes("-topmost", True)
    root.geometry(f"{root.winfo_screenwidth()}x{root.winfo_screenheight()}+0+0")
    canvas = tk.Canvas(root, bg="#0b1220", highlightthickness=0, bd=0)
    canvas.pack(fill="both", expand=True)

    def release():
        nonlocal locked, released
        if locked and not released:
            try:
                user32.BlockInput(False)
            finally:
                released = True
        locked = False

    def close_now():
        release()
        try:
            root.destroy()
        except Exception:
            pass

    root.protocol("WM_DELETE_WINDOW", close_now)

    def draw(state):
        nonlocal locked, last_beat, beat_since, closed_at
        w = root.winfo_screenwidth()
        h = root.winfo_screenheight()
        canvas.delete("all")
        # Deep-space blue backdrop with subtle bands; no external image assets.
        canvas.create_rectangle(0, 0, w, h, fill="#0b1220", width=0)
        canvas.create_rectangle(0, 0, w, max(8, int(h * .014)), fill="#36d6c4", width=0)
        canvas.create_text(int(w * .08), int(h * .105), anchor="w", text="EASY CSDEMO RECORDING",
                           fill="#5ce8d5", font=("Segoe UI", max(12, int(h * .023)), "bold"))
        canvas.create_text(int(w * .08), int(h * .195), anchor="w", text="正在录制 CS2 精彩片段",
                           fill="#f2f7ff", font=("Microsoft YaHei UI", max(28, int(h * .06)), "bold"))
        percent = max(0.0, min(1.0, float(state.get("percent") or 0)))
        canvas.create_text(int(w * .08), int(h * .405), anchor="w", text=f"{round(percent * 100):02d}%",
                           fill="#ffffff", font=("Segoe UI", max(62, int(h * .17)), "bold"))
        canvas.create_text(int(w * .085), int(h * .555), anchor="w", text=str(state.get("phase") or "准备录制"),
                           fill="#b9c7db", font=("Microsoft YaHei UI", max(15, int(h * .034))))
        # Progress rail.
        left, right, top = int(w * .08), int(w * .92), int(h * .66)
        height = max(14, int(h * .025))
        canvas.create_rectangle(left, top, right, top + height, fill="#1a2940", width=0)
        fill_right = left + int((right - left) * percent)
        if fill_right > left:
            canvas.create_rectangle(left, top, fill_right, top + height, fill="#38dbc7", width=0)
        canvas.create_text(left, int(h * .735), anchor="w", text=str(state.get("detail") or ""),
                           fill="#cbd5e1", font=("Microsoft YaHei UI", max(12, int(h * .023))))
        canvas.create_text(int(w * .08), int(h * .805), anchor="w", text=str(state.get("format") or ""),
                           fill="#7f93ad", font=("Microsoft YaHei UI", max(12, int(h * .025))))
        canvas.create_text(int(w * .92), int(h * .805), anchor="e",
                           text=str(state.get("eta") or "正在估算剩余时间"),
                           fill="#8fe8dc", font=("Microsoft YaHei UI", max(12, int(h * .025)), "bold"))
        # Status ribbon. Be accurate about whether Windows accepted the input lock.
        if state.get("status") in ("completed", "failed", "cancelled"):
            message = state.get("notice") or state.get("phase") or "录制已结束"
            color = "#7de6aa" if state.get("status") == "completed" else "#ffd27a"
        elif state.get("lockInput"):
            message = "录制期间已锁定键盘和鼠标 · 请等待自动完成" if locked else "当前权限无法锁定键鼠，请勿操作 · 录制仍在后台进行"
            color = "#7de6aa" if locked else "#ffd27a"
        else:
            message = "全屏进度模式 · 未开启键鼠锁定"
            color = "#9fb3c8"
        canvas.create_text(int(w * .08), int(h * .895), anchor="w", text=message,
                           fill=color, font=("Microsoft YaHei UI", max(13, int(h * .028)), "bold"))
        canvas.create_text(int(w * .08), int(h * .95), anchor="w", text="完成后将自动恢复输入并返回桌面",
                           fill="#627891", font=("Microsoft YaHei UI", max(10, int(h * .018))))

    def complete_and_exit():
        nonlocal closed_at
        release()
        if closed_at is None:
            closed_at = time.monotonic()
        if time.monotonic() - closed_at >= 1.25:
            try:
                root.destroy()
            except Exception:
                pass

    def tick():
        nonlocal locked, last_beat, beat_since
        state = read_state(args.state)
        try:
            last_key = args.state + str(os.stat(args.state).st_mtime_ns)
        except OSError:
            last_key = None
        beat = state.get("heartbeat") or 0
        if beat != last_beat:
            last_beat = beat
            beat_since = time.monotonic()
        status = state.get("status") or "running"
        draw(state)
        # Keep the overlay out of the game's way: topmost stays above, but keyboard
        # focus belongs to CS2 after it has launched. PostMessage from the bridge is
        # unaffected by BlockInput.
        if state.get("lockInput") and not locked and not released and status == "running":
            try:
                root.update_idletasks()
                locked = bool(user32.BlockInput(True))
                beat_since = time.monotonic()
                draw(state)
            except Exception:
                locked = False
        if status == "running" and time.monotonic() - beat_since > args.heartbeat_sec:
            # The job owner disappeared or stopped heartbeating: never keep the
            # desktop locked indefinitely.
            release()
            try:
                root.destroy()
            except Exception:
                pass
            return
        if status in ("completed", "failed", "cancelled"):
            complete_and_exit()
        root.after(120, tick)

    try:
        root.update_idletasks()
        with open(args.ready, "w", encoding="utf-8") as ready:
            ready.write(str(os.getpid()))
        # Short initial state paint before blocking real input.
        draw(read_state(args.state))
        root.after(120, tick)
        root.mainloop()
    finally:
        release()


if __name__ == "__main__":
    main()
