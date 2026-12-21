"""Mute only the audio sessions of the CS2 process started for this job.

Uses the Windows Core Audio session API through ctypes (no extra packages).
This changes the listener's endpoint mute state only; HLAE's in-process mirror
capture still records the game's audio stream. The caller restores the original
states on every exit path. If the process exits, Windows removes its sessions.
"""
import argparse
import ctypes
import json
from ctypes import POINTER, byref, c_void_p, c_ulong, c_long, c_int

ole32 = ctypes.windll.ole32
ole32.CoInitializeEx.argtypes = [c_void_p, c_ulong]
ole32.CoInitializeEx.restype = c_long
ole32.CoCreateInstance.argtypes = [c_void_p, c_void_p, c_ulong, c_void_p, POINTER(c_void_p)]
ole32.CoCreateInstance.restype = c_long


class GUID(ctypes.Structure):
    _fields_ = [("Data1", c_ulong), ("Data2", ctypes.c_ushort), ("Data3", ctypes.c_ushort), ("Data4", ctypes.c_ubyte * 8)]


def guid(text):
    import uuid
    return GUID.from_buffer_copy(uuid.UUID(text).bytes_le)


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


def matching_sessions(target):
    """Return [(ISimpleAudioVolume*)...] for the given process on the default output."""
    hr = ole32.CoInitializeEx(None, 0)
    if hr not in (0, 1):
        check(hr, "CoInitializeEx")
    enum = c_void_p()
    check(ole32.CoCreateInstance(byref(CLSID_ENUM), None, CLSCTX_ALL, byref(IID_ENUM), byref(enum)), "MMDeviceEnumerator")
    device = c_void_p()
    manager = c_void_p()
    enumerator = c_void_p()
    volumes = []
    try:
        check(fn(enum, 4, c_long, c_int, c_int, POINTER(c_void_p))(enum, 0, 0, byref(device)), "GetDefaultAudioEndpoint")
        check(fn(device, 3, c_long, POINTER(GUID), c_ulong, c_void_p, POINTER(c_void_p))(device, byref(IID_MANAGER2), CLSCTX_ALL, None, byref(manager)), "Activate IAudioSessionManager2")
        check(fn(manager, 5, c_long, POINTER(c_void_p))(manager, byref(enumerator)), "GetSessionEnumerator")
        count = c_int()
        check(fn(enumerator, 3, c_long, POINTER(c_int))(enumerator, byref(count)), "GetCount")
        for i in range(count.value):
            ctrl = c_void_p()
            if fn(enumerator, 4, c_long, c_int, POINTER(c_void_p))(enumerator, i, byref(ctrl)) < 0 or not ctrl:
                continue
            ctrl2 = c_void_p()
            pid = c_ulong()
            vol = c_void_p()
            try:
                if fn(ctrl, 0, c_long, POINTER(GUID), POINTER(c_void_p))(ctrl, byref(IID_CONTROL2), byref(ctrl2)) < 0 or not ctrl2:
                    continue
                if fn(ctrl2, 14, c_ulong, POINTER(c_ulong))(ctrl2, byref(pid)) != 0:
                    continue
                if pid.value != target:
                    continue
                if fn(ctrl2, 0, c_long, POINTER(GUID), POINTER(c_void_p))(ctrl2, byref(IID_VOLUME), byref(vol)) < 0 or not vol:
                    continue
                volumes.append(vol)
                vol = None
            finally:
                release(vol)
                release(ctrl2)
                release(ctrl)
        return volumes
    finally:
        release(enumerator)
        release(manager)
        release(device)
        release(enum)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["mute", "restore"])
    parser.add_argument("--pid", type=int, required=True)
    parser.add_argument("--original", default="")
    args = parser.parse_args()
    if args.pid <= 0:
        raise SystemExit("invalid pid")
    try:
        vols = matching_sessions(args.pid)
        if args.action == "mute":
            original = []
            for v in vols:
                state = c_int()
                check(fn(v, 6, c_long, POINTER(c_int))(v, byref(state)), "GetMute")
                original.append(1 if state.value else 0)
                check(fn(v, 5, c_long, c_int, c_void_p)(v, 1, None), "SetMute")
            print(json.dumps({"ok": True, "count": len(vols), "original": original}), flush=True)
        else:
            original = [int(x) for x in args.original.split(",") if x in ("0", "1")]
            restored = 0
            for i, v in enumerate(vols):
                # Leave sessions muted by the user muted; unmute only ones this job changed.
                if i >= len(original) or original[i] == 0:
                    fn(v, 5, c_long, c_int, c_void_p)(v, 0, None)
                    restored += 1
            print(json.dumps({"ok": True, "restored": restored}), flush=True)
        for v in vols:
            release(v)
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False), flush=True)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
