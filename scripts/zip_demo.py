"""List or safely stream a .dem entry from a platform ZIP archive (Python stdlib only)."""
import json
import os
import shutil
import sys
import zipfile


def main():
    if len(sys.argv) < 3:
        raise SystemExit("usage: zip_demo.py list <archive.zip> | extract <archive.zip> <entry> <target.dem>")
    action, archive = sys.argv[1:3]
    with zipfile.ZipFile(archive) as zf:
        if action == "list":
            entries = [
                {"name": i.filename, "size": i.file_size, "dateTime": list(i.date_time)}
                for i in zf.infolist()
                if not i.is_dir() and i.filename.lower().endswith(".dem")
            ]
            sys.stdout.reconfigure(encoding="utf-8")
            print(json.dumps(entries, ensure_ascii=False))
            return
        if action != "extract" or len(sys.argv) != 5:
            raise SystemExit("usage: zip_demo.py extract <archive.zip> <entry> <target.dem>")
        entry, target = sys.argv[3:5]
        info = zf.getinfo(entry)
        if info.is_dir() or not entry.lower().endswith(".dem"):
            raise ValueError("only a .dem file inside the archive can be extracted")
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
        temp = target + ".part"
        with zf.open(info) as src, open(temp, "wb") as dst:
            shutil.copyfileobj(src, dst, length=4 * 1024 * 1024)
        if os.path.getsize(temp) != info.file_size:
            os.remove(temp)
            raise IOError("ZIP extraction size mismatch")
        os.replace(temp, target)
        print(json.dumps({"extracted": target, "bytes": info.file_size}))


if __name__ == "__main__":
    main()
