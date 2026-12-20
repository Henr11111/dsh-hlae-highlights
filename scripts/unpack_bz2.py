"""Safely decompress one Valve .dem.bz2 download to a caller-provided .part file."""
import bz2
import os
import shutil
import sys


def main():
    if len(sys.argv) != 3:
        raise SystemExit("usage: unpack_bz2.py <source.dem.bz2> <destination.part>")
    source, target = map(os.path.abspath, sys.argv[1:3])
    try:
        with bz2.open(source, "rb") as incoming, open(target, "wb") as outgoing:
            shutil.copyfileobj(incoming, outgoing, length=1024 * 1024)
    except Exception:
        try:
            os.unlink(target)
        except OSError:
            pass
        raise


if __name__ == "__main__":
    main()
