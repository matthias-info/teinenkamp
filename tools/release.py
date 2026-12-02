#!/usr/bin/env python3
"""Writes version.json (cache-busting version + module list).

The version is derived from the content of rechner.html and everything under assets/,
so it only changes when the app actually changes. Run it before every commit
(the git pre-commit hook in tools/pre-commit does this automatically).
"""
import hashlib, json, pathlib, datetime

root = pathlib.Path(__file__).resolve().parent.parent
files = sorted(p for p in (root / "assets").rglob("*") if p.is_file())
digest = hashlib.sha1()
for path in [root / "rechner.html", *files]:
    digest.update(path.relative_to(root).as_posix().encode())
    digest.update(path.read_bytes())

modules = [p.relative_to(root).as_posix() for p in files if p.suffix == ".js"]
version_file = root / "version.json"

old = json.loads(version_file.read_text()) if version_file.exists() else {}
hash8 = digest.hexdigest()[:8]
if old.get("hash") == hash8:
    print("version unchanged:", old["version"])
else:
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y.%m.%d.%H%M")
    data = {"version": f"{stamp}-{hash8}", "hash": hash8, "files": modules}
    version_file.write_text(json.dumps(data, indent=2) + "\n")
    print("new version:", data["version"])
