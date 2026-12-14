#!/usr/bin/env python3
"""Builds app/src/main/assets/www/js/engine/data/additives.js.

Input: Open Food Facts' additives taxonomy (taxonomies/additives.txt, ODbL 1.0,
https://github.com/openfoodfacts/openfoodfacts-server). From it we take names, synonyms,
classes, EFSA over-exposure flags, sweetener flags and vegetarian/vegan status.

On top of that, CURATED below gives Barcode's own risk level for each additive, with a
one-line reason and its source. Anything not curated falls back to the EFSA over-exposure
flag (EFSA high -> moderate, EFSA moderate -> low), then to "none" for known additives.

Usage: python3 ci/tools/build_additives.py path/to/additives.txt
"""
import json
import re
import sys

# risk: high | moderate | low | none
# High caps a product at 49/100 (the rule Yuka uses), so it is kept for strong evidence:
# a cancer classification by WHO's agency (IARC), an EFSA safety withdrawal, or a ban by a
# major regulator.
CURATED = {}


def add(codes, risk, why, src):
    for c in codes.split():
        CURATED[c] = (risk, why, src)


# ---- High ----
add("249 250", "high",
    "Nitrite can form nitrosamines. WHO's cancer agency (IARC) classes ingested nitrite in conditions that form "
    "nitrosamines as probably carcinogenic (Group 2A).", "IARC")
add("251 252", "high",
    "Nitrate turns into nitrite in the body. IARC classes ingested nitrate in conditions that form nitrosamines as "
    "probably carcinogenic (Group 2A).", "IARC")
add("320", "high", "IARC classes BHA as possibly carcinogenic (Group 2B).", "IARC")
add("951 962", "high",
    "IARC classed aspartame as possibly carcinogenic (Group 2B) in 2023. JECFA kept its safe daily limit at "
    "40 mg per kg of body weight, so this is a cautious rating.", "IARC/JECFA")
add("171", "high",
    "EFSA said in 2021 that it can no longer be considered safe as a food additive. The EU banned it in food in 2022.",
    "EFSA")
add("924 924a 924b", "high",
    "IARC classes potassium bromate as possibly carcinogenic (Group 2B). FSSAI removed it from permitted bread "
    "additives in 2016.", "IARC/FSSAI")
add("127", "high", "The US FDA revoked its use in food in January 2025.", "FDA")
add("123", "high", "Banned as a food colour in the US since 1976.", "FDA")
add("128", "high", "Withdrawn in the EU in 2007 after a cancer-safety concern.", "EFSA")

# ---- Moderate ----
add("102 104 110 122 124 129", "moderate",
    "One of the six 'Southampton' colours. In the EU, foods with it must warn that it may affect activity and "
    "attention in children.", "EU")
add("150c 150d", "moderate",
    "Ammonia caramel can contain 4-MEI, which IARC classes as possibly carcinogenic (Group 2B).", "IARC")
add("155", "moderate", "EFSA found that intake can exceed the safe daily limit.", "EFSA")
add("210 211 212 213", "moderate",
    "With vitamin C it can form small amounts of benzene. EFSA found some children may exceed the safe daily limit.",
    "EFSA")
add("220 221 222 223 224 225 226 227 228", "moderate",
    "Sulphite. It can trigger asthma-like reactions in sensitive people, and EFSA found intake can exceed the safe "
    "daily limit.", "EFSA")
add("338 339 340 343 450 451 452", "moderate",
    "Added phosphate. EFSA (2019) set a group limit and found that some people, especially children, may exceed it.",
    "EFSA")
add("620 621 622 623 624 625", "moderate",
    "Glutamate flavour enhancer. EFSA (2017) set a group limit of 30 mg per kg a day and found that typical intake "
    "can exceed it.", "EFSA")
add("319", "moderate",
    "Synthetic antioxidant with a low safe daily limit (EFSA: 0.7 mg per kg of body weight).", "EFSA")
add("321", "moderate", "Synthetic antioxidant that the French food agency ANSES lists as an additive of concern.",
    "ANSES")
add("310 311 312", "moderate", "Synthetic antioxidant that can cause allergic reactions in sensitive people.", "EFSA")
add("407 407a", "moderate",
    "Carrageenan. It caused gut inflammation in animal studies and was linked to higher cancer risk in the large "
    "French NutriNet-Santé cohort (2024).", "NutriNet-Santé")
add("433 466", "moderate",
    "Emulsifier that disturbed gut bacteria and promoted gut inflammation in lab studies.", "Research")
add("432 434 435 436", "moderate", "Polysorbate emulsifier. EFSA found intake can exceed the safe daily limit.",
    "EFSA")
add("471", "moderate",
    "Linked to higher heart-disease and cancer risk in the French NutriNet-Santé cohort (2023, 2024). It can be "
    "made from animal fat.", "NutriNet-Santé")
add("472e", "moderate", "Linked to higher heart-disease risk in the French NutriNet-Santé cohort (2023).",
    "NutriNet-Santé")
add("473 491 492 493 494 495", "moderate", "Emulsifier. EFSA found intake can exceed the safe daily limit.", "EFSA")
add("950", "moderate",
    "Artificial sweetener linked to higher cancer and heart-disease risk in the French NutriNet-Santé cohort (2022).",
    "NutriNet-Santé")
add("955", "moderate",
    "Artificial sweetener linked to higher heart-disease risk in the French NutriNet-Santé cohort (2022).",
    "NutriNet-Santé")
add("952", "moderate", "Artificial sweetener banned in the US since 1970.", "FDA")
add("968", "moderate",
    "A 2023 study in Nature Medicine linked high blood erythritol to blood clotting and heart attack and stroke risk.",
    "Research")
add("173 520 521 522 523 541 554 555 556 558 559", "moderate",
    "Contains aluminium. EFSA found that some people's aluminium intake can exceed the tolerable weekly limit.",
    "EFSA")
add("927a", "moderate", "Flour-treatment agent that is not allowed in the EU. It breaks down into semicarbazide.",
    "EU")
add("239", "moderate", "Preservative that releases formaldehyde.", "EFSA")

# ---- Low ----
add("131 132 133 142 143 151 154 180", "low",
    "Synthetic colour. It adds nothing nutritionally and marks a heavily processed food.", "EFSA")
add("150a 150b", "low", "Caramel colour. It adds colour only.", "EFSA")
add("120", "low", "Red colour made from insects. It can cause allergic reactions and is not vegetarian.", "EFSA")
add("160b 160bi 160bii", "low", "Annatto colour. It can cause allergic reactions in sensitive people.", "EFSA")
add("200 202 203", "low", "Sorbate preservative. It has low toxicity, though EFSA noted high intake in some groups.",
    "EFSA")
add("280 281 282 283", "low", "Propionate preservative, common in bread.", "EFSA")
add("234 235", "low", "Preservative used mainly in cheese and dairy.", "EFSA")
add("341 341i 341ii 341iii", "low", "Calcium phosphate. Often added as a mineral, but it still adds phosphate.", "EFSA")
add("627 631 635 626 628 629 630 632 633 634", "low",
    "Flavour enhancer used to boost a savoury taste, often next to MSG. Some forms come from meat or fish.", "EFSA")
add("420 421 953 965 966 967", "low",
    "Sugar alcohol. Larger amounts can cause bloating or a laxative effect.", "EFSA")
add("954 961 969", "low", "Artificial sweetener.", "EFSA")
add("960 960a", "low", "Sweetener of plant origin. EFSA notes that some heavy users may exceed the safe daily limit.",
    "EFSA")
add("551", "low", "Anti-caking agent. EFSA (2018) asked for more data on its nano-sized particles.", "EFSA")
add("553b 900 905 914 1520 1505 1518 385 459 476 477 481 482 483 535 536 538 425 416 153 172 174 175", "low",
    "Approved additive with minor open questions or limits on use.", "EFSA")
add("460 460i 460ii 461 463 464 465 468 469", "low", "Modified cellulose thickener or emulsifier.", "EFSA")
add("472a 472b 472c 472d 472f 474 475", "low", "Emulsifier made from fats.", "EFSA")
add("1404 1410 1412 1413 1414 1420 1422 1440 1442 1450 1451 1452", "low",
    "Chemically modified starch. Safe, but a marker of ultra-processed food.", "EFSA")
add("1200", "low", "Polydextrose, a bulking agent.", "EFSA")
add("904", "low", "Shellac glaze, made from an insect secretion.", "EFSA")
add("920", "low", "Flour treatment agent. It can be made from animal hair or feathers.", "EFSA")
add("542", "low", "Bone phosphate, made from animal bones.", "EFSA")

# ---- None (common, well-studied, harmless at food levels) ----
add("100 101 101i 101ii 140 141 160a 160ai 160aii 160c 160d 161b 162 163 170 170i 170ii", "none",
    "Colour from a natural source or a vitamin.", "EFSA")
add("260 270 296 297 300 301 302 304 306 307 308 309 315 316 325 326 327 330 331 331i 331iii 332 "
    "333 334 335 336 337 350 351 352 375 392", "none", "Common acid, vitamin, mineral salt or antioxidant.", "EFSA")
add("322 322i 322ii", "none", "Lecithin, an emulsifier usually made from soy or sunflower.", "EFSA")
add("400 401 402 403 404 405 406 410 412 413 414 415 417 418 422 440 440i 440ii", "none",
    "Gum, gel or fibre-based thickener.", "EFSA")
add("500 500i 500ii 501 501i 501ii 503 503i 503ii 504 507 508 509 511 516 524 525 526 527 528 529 530 570 575 578",
    "none", "Raising agent, acidity regulator or mineral salt.", "EFSA")
add("290 938 939 941 942 948 949 640 1100 1101 1102 1104 1105 901 903", "none", "Processing aid, gas or enzyme.",
    "EFSA")

NAME_FIX = {"924": "Potassium bromate", "924a": "Potassium bromate", "500ii": "Sodium bicarbonate",
            "503ii": "Ammonium bicarbonate", "500i": "Sodium carbonate", "503i": "Ammonium carbonate",
            "322": "Lecithin", "322i": "Lecithin", "927a": "Azodicarbonamide"}

# Class-only mentions that Indian labels use without a number.
PSEUDO = {
    "synthetic-colour": {"n": "Synthetic food colour (number not given)", "c": ["colour"], "r": "moderate",
                         "w": "The label says synthetic colour but doesn't say which one. Several synthetic colours "
                              "carry EU warnings for children.", "s": "EU"},
    "artificial-flavour": {"n": "Artificial flavouring substances", "c": ["flavour"], "r": "low",
                           "w": "Lab-made flavour. It adds no nutrition and marks a heavily processed food.",
                           "s": "NOVA"},
    "ni-flavour": {"n": "Nature-identical flavouring substances", "c": ["flavour"], "r": "low",
                   "w": "Lab-made copies of natural flavour molecules. They mark a heavily processed food.",
                   "s": "NOVA"},
    "natural-flavour": {"n": "Natural flavouring substances", "c": ["flavour"], "r": "none",
                        "w": "Flavour taken from natural sources. Harmless, but a sign of a processed recipe.",
                        "s": "NOVA"},
    "flavour-enhancer": {"n": "Flavour enhancer (number not given)", "c": ["flavour-enhancer"], "r": "low",
                         "w": "Boosts savoury taste. The label doesn't say which one.", "s": "NOVA"},
}

SKIP_NAMES = {"caramel", "colour", "color", "e", "ins", "gum", "wax", "salt", "sugar", "starch", "gelatin",
              "gelatine", "glucose", "fructose", "lactose", "sucrose", "dextrose", "vitamin", "iron", "calcium",
              "acid", "milk", "egg", "whey", "fat", "oil", "flour"}


def norm(s):
    s = s.lower().replace("’", "").replace("'", "")
    s = re.sub(r"[^a-z0-9 ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def main(path):
    raw = open(path, encoding="utf-8").read()
    table = {}
    names = {}
    for block in raw.split("\n\n"):
        lines = [l for l in block.split("\n") if l.strip() and not l.startswith("#")]
        en = [l for l in lines if l.startswith("en:")]
        if not en:
            continue
        syn = [s.strip() for s in en[0][3:].split(",") if s.strip()]
        props = {}
        for l in lines:
            m = re.match(r"^([a-z_]+):en:\s*(.*)$", l)
            if m:
                props[m.group(1)] = m.group(2).strip()
        m = re.match(r"^E(\d+[a-z]?(?:[ivx]+|\([ivx]+\))?)$", syn[0], re.I)
        code = m.group(1) if m else props.get("e_number")
        if not code:
            continue
        code = re.sub(r"[^0-9a-z]", "", code.lower())
        if not code:
            continue
        name = syn[1] if len(syn) > 1 and re.match(r"^E\d", syn[0], re.I) else syn[0]
        name = name.replace("\\", "").strip()
        e = {"n": name[:1].upper() + name[1:]}
        cl = props.get("additives_classes")
        if cl:
            e["c"] = [c.strip().replace("en:", "") for c in cl.split(",") if c.strip()]
        efsa = props.get("efsa_evaluation_overexposure_risk", "").replace("en:", "")
        if props.get("non_nutritive_sweetener", "").endswith("yes"):
            e["nns"] = 1
        for k, short in (("vegan", "vg"), ("vegetarian", "vt"), ("from_palm_oil", "palm")):
            v = props.get(k, "").replace("en:", "")
            if v in ("yes", "no", "maybe"):
                e[short] = v
        cur = CURATED.get(code) or CURATED.get(re.sub(r"[ivx]+$", "", code))
        if cur:
            e["r"], e["w"], e["s"] = cur
        elif efsa == "high":
            e["r"], e["w"], e["s"] = "moderate", "EFSA found that intake can exceed the safe daily limit.", "EFSA"
        elif efsa == "moderate":
            e["r"], e["w"], e["s"] = "low", "EFSA noted that some people may exceed the safe daily limit.", "EFSA"
        elif props.get("anses_additives_of_interest"):
            e["r"], e["w"], e["s"] = "low", "Listed by the French food agency ANSES as an additive to watch.", "ANSES"
        else:
            e["r"], e["w"], e["s"] = "none", "Approved additive with no notable concerns at food levels.", "EFSA"
        table[code] = e
        for s in syn:
            k = norm(s)
            if len(k) < 4 or k in SKIP_NAMES or re.fullmatch(r"e ?\d+[a-z]*", k) or k.isdigit():
                continue
            names.setdefault(k, code)
    # Curated codes the taxonomy may lack
    for code, (risk, why, src) in CURATED.items():
        if code not in table:
            table[code] = {"n": "INS " + code, "r": risk, "w": why, "s": src}
    for code, nm in NAME_FIX.items():
        if code in table:
            table[code]["n"] = nm
    table.update(PSEUDO)
    extra = {"ajinomoto": "621", "msg": "621", "tbhq": "319", "bha": "320", "bht": "321", "cmc": "466",
             "soya lecithin": "322", "soy lecithin": "322", "sunflower lecithin": "322", "baking soda": "500ii",
             "sodium bicarbonate": "500ii", "ammonium bicarbonate": "503ii", "sodium hydrogen carbonate": "500ii",
             "ammonium hydrogen carbonate": "503ii", "acetic acid": "260", "vinegar": None,
             "permitted synthetic food colour": "synthetic-colour", "synthetic food colour": "synthetic-colour",
             "permitted synthetic food colours": "synthetic-colour", "synthetic colour": "synthetic-colour",
             "artificial flavouring substances": "artificial-flavour", "artificial flavour": "artificial-flavour",
             "artificial flavours": "artificial-flavour", "artificial flavor": "artificial-flavour",
             "nature identical flavouring substances": "ni-flavour", "nature identical flavours": "ni-flavour",
             "nature identical flavour": "ni-flavour", "natural flavouring substances": "natural-flavour",
             "natural flavours": "natural-flavour", "natural flavour": "natural-flavour",
             "natural and nature identical flavouring substances": "ni-flavour",
             "sucralose": "955", "aspartame": "951", "acesulfame potassium": "950", "acesulfame k": "950",
             "stevia": "960", "steviol glycosides": "960", "erythritol": "968", "maltitol": "965", "sorbitol": "420",
             "xylitol": "967", "isomalt": "953", "saccharin": "954", "neotame": "961"}
    for k, v in extra.items():
        if v:
            names[norm(k)] = v
    order = sorted(table, key=lambda c: (re.sub(r"\D.*", "", c) == "", int(re.sub(r"\D.*", "", c) or 0), c))
    out = ["// Generated by ci/tools/build_additives.py. Do not edit by hand.",
           "// Names, classes and vegetarian status: Open Food Facts additives taxonomy (ODbL 1.0).",
           "// Risk levels and reasons: Barcode's own reading of EFSA, IARC, FDA, FSSAI and published studies.",
           "export const ADDITIVES = " + json.dumps({c: table[c] for c in order}, ensure_ascii=False,
                                                    separators=(",", ":")) + ";",
           "export const ADDITIVE_NAMES = " + json.dumps(dict(sorted(names.items())), ensure_ascii=False,
                                                         separators=(",", ":")) + ";", ""]
    dest = "app/src/main/assets/www/js/engine/data/additives.js"
    open(dest, "w", encoding="utf-8").write("\n".join(out))
    counts = {}
    for e in table.values():
        counts[e["r"]] = counts.get(e["r"], 0) + 1
    print(f"{len(table)} additives, {len(names)} names, risk counts {counts} -> {dest}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "taxonomies/additives.txt")
