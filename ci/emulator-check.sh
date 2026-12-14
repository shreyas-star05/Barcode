#!/usr/bin/env bash
# Runs on the CI emulator: installs the test build, opens every screen with sample data in the
# light and night looks, checks the back button and the phone's night mode, looks up a real
# product in Open Food Facts through the Android side, and reads two test label photos with
# ML Kit on the phone. Mirage can't run here (the emulator isn't ARM); its status is recorded.
set -uo pipefail
OUT=ci-out
mkdir -p "$OUT/screens"
PKG=com.shreyas.barcode.debug
ACT="$PKG/com.shreyas.barcode.MainActivity"
status=0

A() { timeout 40 adb "$@"; }
alive() { timeout 10 adb get-state 2>/dev/null | grep -q device; }
problem() { echo "PROBLEM: $*" | tee -a "$OUT/problems.txt"; status=1; }
note() { echo "$*" | tee -a "$OUT/checks.txt"; }
logs() { A logcat -d 2>/dev/null; }
finish() {
  if alive; then logs >> "$OUT/logcat-full.txt" || true; fi
  grep -E "Barcode|BarcodeWeb|BarcodeTest|BarcodeOcr|BarcodeMirage|AndroidRuntime|FATAL|chromium" "$OUT/logcat-full.txt" 2>/dev/null | tail -800 > "$OUT/logcat.txt" || true
  grep -q "FATAL EXCEPTION" "$OUT/logcat-full.txt" 2>/dev/null && problem "the app crashed"
  grep -q "JSERROR" "$OUT/logcat-full.txt" 2>/dev/null && problem "page script errors: $(grep -m3 JSERROR "$OUT/logcat-full.txt" | tr '\n' ' ')"
  grep -E "BarcodeWeb.*ERROR" "$OUT/logcat-full.txt" > "$OUT/console-errors.txt" 2>/dev/null && problem "page console errors (see console-errors.txt)"
  grep -q "page process ended" "$OUT/logcat-full.txt" 2>/dev/null && note "note: the page process was restarted at least once"
  exit $status
}
need() { alive || { problem "emulator stopped responding before: $1"; finish; }; logs >> "$OUT/logcat-full.txt" || true; }
shot() { sleep "$2"; A exec-out screencap -p > "$OUT/screens/$1.png"; }
go() { A shell am start -n "$ACT" "$@" > /dev/null 2>&1; }
waitlog() { # waitlog <pattern> <seconds>
  local i
  for i in $(seq 1 "$2"); do
    if logs | grep -q -- "$1"; then return 0; fi
    sleep 1
  done
  return 1
}
front() { A shell dumpsys activity activities 2>/dev/null | grep -E "topResumedActivity|mResumedActivity" | head -3; }

adb wait-for-device
A shell input keyevent KEYCODE_WAKEUP || true
A shell wm dismiss-keyguard || true
A shell settings put system screen_off_timeout 600000 || true
A shell cmd uimode night no || true
A install -r -g apks/BarcodeTest.apk > "$OUT/install.txt" 2>&1 || problem "install failed"
A logcat -c || true

# ---- Light look, sample data, every screen ----
go --ez demo true --ez reset true --es theme light --es screen home; shot 01-home 25
need "first screen"
waitlog "READY" 20 && note "page ready: yes" || problem "the page never said it was ready"
logs | grep -q "INSETS top=[1-9]" && note "page knows the status bar size: $(logs | grep -o 'INSETS top=[0-9]* bottom=[0-9]*' | tail -1)" || problem "the page was not told the status bar size"
go --ez demo true --es screen result --es code 8900000000017; shot 02-result-noodles 5
go --ez demo true --es screen result --es code 8900000000017 --es scrollTo reasons; shot 03-result-reasons 4
go --ez demo true --es screen result --es code 8900000000017 --es open secAdditives --es scrollTo secAdditives; shot 04-result-additives 4
go --ez demo true --es screen result --es code 8900000000024; shot 05-result-oats 4
go --ez demo true --es screen compare; shot 06-compare 4
go --ez demo true --es screen basket; shot 07-shop-mode 4
go --ez demo true --es screen label; shot 08-label 4
go --ez demo true --es screen review; shot 09-review 4
go --ez demo true --es screen profile; shot 10-profile 4
A logcat -c || true
go --ez demo true --es screen settings; shot 11-settings 4
m=$(logs | grep -o "MIRAGE supported=.*" | tail -1)
note "Mirage on this emulator: ${m:-no status logged}"
go --ez demo true --es screen how; shot 12-how-it-works 4
need "light screens"

# ---- Back button: goes back a screen and the app stays open ----
go --ez demo true --es screen home; sleep 2
go --ez demo true --es screen result --es code 8900000000031; sleep 4
A shell input keyevent KEYCODE_BACK; shot 13-after-back 3
front > "$OUT/front-after-back.txt"
grep -q "$PKG" "$OUT/front-after-back.txt" && note "back goes to the previous screen and stays in the app: yes" || problem "back left the app instead of going back a screen"

# ---- Night look ----
go --ez demo true --es theme dark --es screen home; shot 14-home-dark 5
go --ez demo true --es screen result --es code 8900000000017; shot 15-result-dark 4
go --ez demo true --es screen settings; shot 16-settings-dark 4
need "night screens"

# ---- Follows the phone's own night mode ----
A logcat -c || true
go --ez demo true --es theme system --es screen home; sleep 3
A shell cmd uimode night yes; shot 17-phone-night-mode 6
waitlog "THEME dark" 15 && note "follows the phone's night mode: yes" || problem "did not switch to night when the phone did"
A logcat -c || true
A shell cmd uimode night no; sleep 4
waitlog "THEME light" 15 && note "switches back to light: yes" || problem "did not switch back to light"
need "night mode"

# ---- A real product from Open Food Facts, through the Android side ----
CODE=$(curl -s -A "Barcode-CI/1.0" "https://world.openfoodfacts.org/api/v2/search?countries_tags=en:india&categories_tags=en:biscuits&fields=code,product_name,nutriments&page_size=20&sort_by=unique_scans_n" \
  | python3 -c 'import json,sys
d=json.load(sys.stdin)
for p in d.get("products",[]):
    n=p.get("nutriments",{})
    if all(k in n for k in ("energy-kcal_100g","sugars_100g","fat_100g","saturated-fat_100g")) and p.get("code","").isdigit():
        print(p["code"]); break' 2>/dev/null)
# Open Food Facts' search is often busy; Parle-G (scored fine on an earlier run) is the fallback.
[ -n "$CODE" ] || CODE=8901719134845
if [ -n "$CODE" ]; then
  A logcat -c || true
  go --es lookup "$CODE"
  if waitlog "SCORED code=$CODE" 45; then
    note "real product looked up and scored on the phone: $(logs | grep -o "SCORED code=$CODE.*" | head -1 | cut -c1-160)"
  else
    l=$(logs | grep -o "LOOKUP code=$CODE.*" | head -1)
    case "$l" in
      *offline*) note "warning: Open Food Facts could not be reached from the emulator ($l)" ;;
      *) problem "real product $CODE was not scored (${l:-no lookup logged})" ;;
    esac
  fi
  shot 18-real-product 8
  if logs | grep -q "IMG ok"; then note "product photo loaded: yes"
  elif logs | grep -q "IMG failed"; then note "warning: product photo did not load: $(logs | grep -o 'IMG failed [^ ]*' | head -1)"
  else note "warning: product photo neither loaded nor failed within 8 seconds"; fi
else
  note "warning: could not pick a real product from Open Food Facts on the CI machine"
fi
# A made-up barcode (valid check digit) that Open Food Facts won't have: the app should ask for label photos.
UNKNOWN=$(python3 -c 'import random
b="8909"+"".join(random.choice("0123456789") for _ in range(8))
s=sum(int(d)*(1 if i%2==0 else 3) for i,d in enumerate(b))
print(b+str((10-s%10)%10))')
A logcat -c || true
go --es lookup "$UNKNOWN"
if waitlog "LOOKUP code=$UNKNOWN status=" 40; then
  st=$(logs | grep -o "LOOKUP code=$UNKNOWN status=[a-z]*" | head -1)
  note "made-up barcode: $st"
  case "$st" in *status=missing*) : ;; *offline*) note "warning: Open Food Facts not reachable for the made-up barcode" ;; *) problem "made-up barcode $UNKNOWN gave $st" ;; esac
else
  problem "made-up barcode lookup did not finish"
fi
shot 19-unknown-barcode 3
need "lookups"

# ---- Label photos read on the phone by ML Kit ----
for img in biscuit noodles; do
  A push "tests/labels/$img-label.jpg" "/data/local/tmp/$img-label.jpg" > /dev/null 2>&1
  A shell "run-as $PKG mkdir -p files; cat /data/local/tmp/$img-label.jpg | run-as $PKG sh -c 'cat > files/$img-label.jpg'" > /dev/null 2>&1
done
n=20
for img in biscuit noodles; do
  A logcat -c || true
  go --es ocrFile "$img-label.jpg" --es engines both
  if waitlog "OCRTEST engine=mlkit" 90; then
    logs | grep -o "OCRTEST.*" | sed 's/ @https.*//' > "$OUT/ocr-$img.txt"
    logs | grep -E "MLKIT lines|MIRAGE ok" | sed 's/.*BarcodeTest: //' >> "$OUT/ocr-$img.txt"
    python3 ci/check_ocr.py "$img" "$OUT/ocr-$img.txt" >> "$OUT/checks.txt" 2>&1 || problem "label photo '$img' was not read correctly (see ocr-$img.txt)"
  else
    problem "label photo '$img' was not read (no OCRTEST line)"
  fi
  shot "$n-label-read-$img" 3
  n=$((n + 1))
  need "label photo $img"
done

# ---- App shortcut: Scan. The Play services scanner may not be on this emulator; it must not crash. ----
A logcat -c || true
go --es action scan; shot 22-scan-shortcut 8
if logs | grep -q "FATAL EXCEPTION"; then problem "the scan shortcut crashed the app"; else note "scan shortcut opened without a crash"; fi
A shell input keyevent KEYCODE_BACK; sleep 2
need "scan shortcut"
finish
