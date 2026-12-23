#!/usr/bin/env python3
"""Stamps a content-based version into rechner.html and writes version.json.

The block between the VERSIONED markers in rechner.html (stylesheet, import map, module preloads,
entry script) is generated here, so the browser discovers every file immediately and fetches them
in parallel, each URL carrying ?v=<version> to defeat stale caches.

The version derives from the content of rechner.html (without the generated block), assets/, sw.js
and the manifest, so it only changes when the app really changes. Run before every commit; tools/pre-commit does it for you.
"""
import hashlib, json, pathlib, re, datetime

root = pathlib.Path(__file__).resolve().parent.parent
html_path = root / "rechner.html"
version_path = root / "version.json"
BLOCK = re.compile(r"(<!-- BEGIN VERSIONED.*?-->\n).*?(<!-- END VERSIONED -->)", re.S)

html = html_path.read_text(encoding="utf-8")
assert BLOCK.search(html), "markers missing in rechner.html"

files = sorted(p for p in (root / "assets").rglob("*") if p.is_file())
extra = [root / "manifest.webmanifest", root / "sw.js"]
digest = hashlib.sha1()
digest.update(BLOCK.sub(r"\1\2", html).encode())          # page without the generated block
for path in files + extra:
    digest.update(path.relative_to(root).as_posix().encode())
    digest.update(path.read_bytes())
hash8 = digest.hexdigest()[:8]

assets = [p.relative_to(root).as_posix() for p in files]      # version.json: sw.js stores these for offline use
modules = [a for a in assets if a.startswith("assets/js/")]   # assets/vendor/ holds classic scripts, not modules
old = json.loads(version_path.read_text()) if version_path.exists() else {}
if old.get("hash") == hash8:
    version = old["version"]
    print("version unchanged:", version)
else:
    version = datetime.datetime.now(datetime.timezone.utc).strftime("%Y.%m.%d.%H%M") + "-" + hash8
    version_path.write_text(json.dumps({"version": version, "hash": hash8, "files": assets}, indent=2) + "\n")
    print("new version:", version)

q = "?v=" + version
imports = {"./" + m: "./" + m + q for m in modules}
block = "\n".join([
    f'<meta name="app-version" content="{version}">',
    f'<link rel="stylesheet" href="assets/css/rechner.css{q}">',
    '<script type="importmap">' + json.dumps({"imports": imports}, indent=1) + "</script>",
    # pdf/ is loaded on demand (dynamic import), so it is not preloaded
    *[f'<link rel="modulepreload" href="{m}{q}">' for m in modules if "/pdf/" not in m],
    f'<script type="module" src="assets/js/main.js{q}"></script>',
]) + "\n"
html_path.write_text(BLOCK.sub(lambda m: m.group(1) + block + m.group(2), html), encoding="utf-8")
