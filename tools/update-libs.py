#!/usr/bin/env python3
"""Brings the bundled PDF libraries in assets/vendor/ to the latest stable npm release.

  python3 tools/update-libs.py            download newer versions and update loader.js
  python3 tools/update-libs.py --check    only report; exit code 1 if something is outdated

Each download is verified against the SHA-512 checksum published by the npm registry.
"""
import base64, hashlib, io, json, pathlib, re, sys, tarfile, urllib.request

root = pathlib.Path(__file__).resolve().parent.parent
vendor = root / "assets/vendor"
loader = root / "assets/js/pdf/loader.js"
LIBS = {   # npm package: browser build inside the package
    "jspdf": "dist/jspdf.umd.min.js",
    "jspdf-autotable": "dist/jspdf.plugin.autotable.min.js",
}


def fetch(url):
    with urllib.request.urlopen(url, timeout=60) as response:
        return response.read()


source = loader.read_text(encoding="utf-8")
outdated = False
for name, member in LIBS.items():
    latest = json.loads(fetch(f"https://registry.npmjs.org/{name}/latest"))
    match = re.search(rf'"{name}-(\d[\w.-]*)\.min\.js"', source)
    assert match, f"{name} not found in loader.js"
    current, version = match.group(1), latest["version"]
    target = vendor / f"{name}-{version}.min.js"
    if current == version and target.exists():
        print(f"{name} {current}: up to date")
        continue
    outdated = True
    print(f"{name} {current} -> {version}")
    if "--check" in sys.argv:
        continue
    archive = fetch(latest["dist"]["tarball"])
    checksum = "sha512-" + base64.b64encode(hashlib.sha512(archive).digest()).decode()
    if checksum != latest["dist"]["integrity"]:
        sys.exit(f"{name}: checksum mismatch, nothing changed")
    with tarfile.open(fileobj=io.BytesIO(archive)) as tar:
        code = tar.extractfile("package/" + member).read()
    code = re.sub(rb"\n?//# sourceMappingURL=\S+\s*$", b"\n", code)   # the source map is not bundled
    vendor.mkdir(parents=True, exist_ok=True)
    for old in vendor.glob("*.min.js"):
        if re.fullmatch(rf"{name}-\d[\w.-]*\.min\.js", old.name):
            old.unlink()
    target.write_bytes(code)
    source = source.replace(match.group(0), f'"{target.name}"')
    loader.write_text(source, encoding="utf-8")

sys.exit(1 if outdated and "--check" in sys.argv else 0)
