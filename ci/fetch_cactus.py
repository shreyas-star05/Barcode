#!/usr/bin/env python3
"""Fetches the pinned Cactus engine build for Android arm64 so the app can include Mirage.

The engine release (Cactus 4.2.2) lives on Hugging Face at a fixed commit. Its manifest is
checked against a known SHA-256, and every file against the manifest, the same way the
official Cactus client does it (cactus/agent/fetch.py). Static libraries and headers go to
app/src/main/cpp/cactus/android-arm64; the Gradle build then links them into the app.

Also downloads the Mirage weights once to check that the URL the app uses still serves the
expected file (the weights are not put in the APK; the app downloads them on request).

If anything fails, nothing is written and the app is built without Mirage.
Usage: python3 ci/fetch_cactus.py <dest dir> <report file>
"""
import hashlib
import json
import os
import shutil
import sys
import time
import urllib.request

REPO = "Cactus-Compute/cactus"
VERSION = "4.2.2"
REVISION = "7a7cdaecce37d83bea9060a1b8be81daba02c00c"
MANIFEST_SHA256 = "bf121e6c66e933b0a310d39e36606509aff1e1aa4ff63aa7544683ee32b5e1a7"
PLATFORM = "android-arm64"
BASE = f"https://huggingface.co/{REPO}/resolve/{REVISION}/releases/{VERSION}/"
WEIGHTS_URL = "https://huggingface.co/Cactus-Compute/mirage/resolve/76c1e9e53381aca8fc3843c636216c96ff220122/mirage.cact"
WEIGHTS_SHA256 = "4249a0f7515272ff76b9414bec17d7e7daf84b15b66c7fb4f17fce1e66f9f237"
KEEP = (".a", ".h", ".hpp")

report = []


def say(msg):
    print(msg, flush=True)
    report.append(msg)


def get(url, tries=3):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "barcode-ci/1.0"})
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read()
        except Exception as e:  # network hiccups: retry
            last = e
            time.sleep(3 * (i + 1))
    raise RuntimeError(f"download failed: {url}: {last}")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def main():
    dest = sys.argv[1] if len(sys.argv) > 1 else "app/src/main/cpp/cactus/android-arm64"
    out_report = sys.argv[2] if len(sys.argv) > 2 else "ci-out/mirage-engine.txt"
    os.makedirs(os.path.dirname(out_report) or ".", exist_ok=True)
    ok = False
    tmp = dest + ".tmp"
    try:
        manifest_raw = get(BASE + "manifest.json")
        if sha(manifest_raw) != MANIFEST_SHA256:
            raise RuntimeError("manifest checksum mismatch")
        manifest = json.loads(manifest_raw)
        if manifest.get("version") != VERSION or manifest.get("api") != "cactus":
            raise RuntimeError(f"unexpected manifest: version={manifest.get('version')} api={manifest.get('api')}")
        files = sorted(p for p in manifest["files"] if p.startswith(PLATFORM + "/"))
        say(f"Cactus {VERSION} @ {REVISION[:12]}: {len(files)} files for {PLATFORM}")
        for p in files:
            say(f"  {p}  {manifest['files'][p]['size']} bytes")
        if not files:
            raise RuntimeError(f"{PLATFORM} is missing from the release")
        shutil.rmtree(tmp, ignore_errors=True)
        os.makedirs(tmp)
        kept = 0
        for p in files:
            name = os.path.basename(p)
            entry = manifest["files"][p]
            if not name.endswith(KEEP) and not name.endswith(".zip") and not name.endswith(".tar.gz"):
                say(f"  skip {name} (not a library or header)")
                continue
            data = get(BASE + p)
            if len(data) != entry["size"] or sha(data) != entry["sha256"]:
                raise RuntimeError(f"checksum mismatch: {p}")
            if name.endswith(".zip"):
                import io
                import zipfile
                with zipfile.ZipFile(io.BytesIO(data)) as z:
                    for m in z.namelist():
                        if m.endswith(KEEP):
                            target = os.path.join(tmp, os.path.basename(m))
                            with open(target, "wb") as f:
                                f.write(z.read(m))
                            kept += 1
                            say(f"  unzipped {m}")
            elif name.endswith(".tar.gz"):
                import io
                import tarfile
                with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as t:
                    for m in t.getmembers():
                        if m.isfile() and m.name.endswith(KEEP):
                            target = os.path.join(tmp, os.path.basename(m.name))
                            with open(target, "wb") as f:
                                f.write(t.extractfile(m).read())
                            kept += 1
                            say(f"  extracted {m.name}")
            else:
                with open(os.path.join(tmp, name), "wb") as f:
                    f.write(data)
                kept += 1
                say(f"  verified {name}")
        if not any(n.endswith(".a") for n in os.listdir(tmp)):
            raise RuntimeError("no static library in the release")
        shutil.rmtree(dest, ignore_errors=True)
        os.makedirs(os.path.dirname(dest) or ".", exist_ok=True)
        os.replace(tmp, dest)
        ok = True
        say(f"Engine ready in {dest} ({kept} files)")
    except Exception as e:
        say(f"ENGINE NOT FETCHED: {e}. The app will be built without Mirage.")
        shutil.rmtree(tmp, ignore_errors=True)
    # The weights URL the app downloads from, checked once here.
    try:
        data = get(WEIGHTS_URL)
        s = sha(data)
        say(f"Mirage weights: {len(data)} bytes, sha256 {'OK' if s == WEIGHTS_SHA256 else 'MISMATCH ' + s}")
    except Exception as e:
        say(f"Mirage weights check failed: {e}")
    with open(out_report, "w") as f:
        f.write("\n".join(report) + "\n")
    return 0 if ok else 0


if __name__ == "__main__":
    sys.exit(main())
