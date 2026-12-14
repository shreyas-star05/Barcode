#!/usr/bin/env python3
"""Checks what the phone read from a test label photo against the label's real values."""
import json
import re
import sys

EXPECT = {
    "biscuit": {"energyKcal": 486, "protein": 6.1, "carbs": 68.4, "sugars": 30.2, "addedSugars": 28, "fat": 21, "satFat": 10.2, "transFat": 0.1, "sodiumMg": 310},
    "noodles": {"energyKcal": 427, "fat": 15.3, "satFat": 7.5, "carbs": 63.5, "sugars": 2.6, "fibre": 2.6, "protein": 8.6, "sodiumMg": 1232},
}
WANT_INGREDIENTS = {"biscuit": "Refined Wheat Flour", "noodles": "Refined Wheat Flour"}

name, path = sys.argv[1], sys.argv[2]
text = open(path, encoding="utf-8", errors="replace").read()
line = next((l for l in text.splitlines() if "engine=mlkit ok=true" in l), None)
if not line:
    print(f"{name}: ML Kit read nothing")
    sys.exit(1)
m = re.search(r"n=(\{[^}]*\})", line)
got = json.loads(m.group(1)) if m else {}
bad = []
for k, v in EXPECT[name].items():
    g = got.get(k)
    if g is None or abs(g - v) > max(0.06, abs(v) * 0.01):
        bad.append(f"{k} expected {v} got {g}")
ing = re.search(r"ingredients=(.*)$", line)
ing_ok = bool(ing and WANT_INGREDIENTS[name].lower() in ing.group(1).lower())
hindi_left = bool(ing and re.search(r"[ऀ-ॿ]", ing.group(1)))
print(f"{name}: ML Kit read {len(got)} values; {len(EXPECT[name]) - len(bad)}/{len(EXPECT[name])} right; ingredients {'found' if ing_ok else 'MISSING'}"
      + ("; Hindi copy left in the list" if hindi_left else ""))
for b in bad:
    print(f"  wrong: {b}")
mir = next((l for l in text.splitlines() if "engine=mirage" in l), None)
if mir:
    print(f"  mirage: {mir.split('engine=mirage', 1)[1][:200]}")
sys.exit(1 if bad or not ing_ok or hindi_left else 0)
