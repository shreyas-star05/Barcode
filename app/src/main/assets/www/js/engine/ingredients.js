// Reads an Indian ingredient list into a tree, estimates how much of the pack each ingredient is,
// and finds additives (INS numbers, names, and label phrases like "permitted synthetic food colours").

import { ADDITIVES, ADDITIVE_NAMES } from "./data/additives.js";
import { CATEGORY_RULES, ALLERGENS } from "./lexicon.js";
import { norm, clamp, uniq } from "./util.js";

const CLASS_WORDS = [
  ["emulsifier", /emulsif(?:ier|iers|ying agents?)/],
  ["stabiliser", /stabili[sz](?:er|ers|ing agents?)/],
  ["thickener", /thicken(?:er|ers|ing agents?)/],
  ["acidity-regulator", /acidity regulators?|acidulants?|acidifying agents?/],
  ["raising-agent", /raising agents?|leavening agents?|leaveners?/],
  ["preservative", /(?:class ?i{1,2} )?preservatives?/],
  ["antioxidant", /anti ?oxidants?/],
  ["colour", /colou?rs?|colou?ring(?: agents?)?/],
  ["flavour-enhancer", /flavou?r enhancers?|taste enhancers?/],
  ["sweetener", /(?:artificial |non nutritive |high intensity )?sweeteners?/],
  ["humectant", /humectants?/],
  ["anti-caking-agent", /anti ?caking agents?|free flowing agents?/],
  ["firming-agent", /firming agents?/],
  ["glazing-agent", /glazing agents?/],
  ["gelling-agent", /gelling agents?/],
  ["sequestrant", /sequestrants?/],
  ["flour-treatment-agent", /flour treatment agents?|improvers?|dough conditioners?|bleaching agents?/],
  ["bulking-agent", /bulking agents?/],
  ["carbonating-agent", /carbonating agents?/],
];

const CODE_RE = /^(?:ins|e)?\s*[-:.]?\s*(\d{3,4})\s*([a-z])?\s*(?:\(\s*([ivx]{1,4})\s*\)|([ivx]{1,4}))?$/i;
const INLINE_CODE_RE = /\b(?:ins|e)\s*[-:.]?\s*(\d{3,4})\s*([a-z])?(?:\s*\(\s*([ivx]{1,4})\s*\))?/gi;

/** "500(ii)" -> "500ii", "E-150d" -> "150d", or null when the text isn't an additive number. */
export function codeOf(part) {
  const m = String(part).trim().match(CODE_RE);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  if (n < 100 || n > 1600) return null;
  return (m[1] + (m[2] || "") + (m[3] || m[4] || "")).toLowerCase();
}

/** Finds the table entry for a code, falling back from "451i" to "451". */
export function additiveInfo(code) {
  if (!code) return null;
  if (ADDITIVES[code]) return { code, ...ADDITIVES[code] };
  const base = code.replace(/[ivx]+$/, "");
  if (ADDITIVES[base]) return { code, ...ADDITIVES[base] };
  const num = code.replace(/\D.*$/, "");
  if (ADDITIVES[num]) return { code, ...ADDITIVES[num] };
  return null;
}

export function additiveByName(name) {
  const k = norm(name).replace(/[%.]/g, "").trim();
  if (!k) return null;
  const tries = [k, k.replace(/s$/, ""), k.replace(/^(?:edible |permitted |added |natural |food )+/, "")];
  for (const t of tries) {
    if (ADDITIVE_NAMES[t]) return ADDITIVE_NAMES[t];
  }
  return null;
}

function classOf(name) {
  const n = norm(name);
  for (const [cls, re] of CLASS_WORDS) {
    const m = n.match(re);
    if (m && m[0].length >= n.replace(/\b(permitted|added|natural|nature identical|synthetic|food|edible|and|contains?)\b/g, "").trim().length - 2) {
      return cls;
    }
  }
  for (const [cls, re] of CLASS_WORDS) if (re.test(n)) return cls;
  return null;
}

export function categoryOf(text) {
  const t = " " + norm(text) + " ";
  for (const [cat, re] of CATEGORY_RULES) if (re.test(t)) return cat;
  return "other";
}

/** Splits at commas/semicolons that are not inside brackets. */
function splitTop(s) {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if ((ch === "," || ch === ";") && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** "Name (a) (b, c) 12%" -> { name, groups: ["a", "b, c"], percent } */
function splitParens(tok) {
  const groups = [];
  let name = "";
  let depth = 0;
  let cur = "";
  for (const ch of tok) {
    if (ch === "(") {
      if (depth === 0) {
        cur = "";
      } else cur += ch;
      depth++;
      continue;
    }
    if (ch === ")") {
      depth--;
      if (depth === 0) {
        groups.push(cur.trim());
        cur = "";
      } else if (depth > 0) cur += ch;
      depth = Math.max(0, depth);
      continue;
    }
    if (depth > 0) cur += ch;
    else name += ch;
  }
  if (depth > 0 && cur.trim()) groups.push(cur.trim());
  let percent = null;
  name = name.replace(/(\d+(?:[.,]\d+)?)\s*%/, (m, v) => {
    percent = parseFloat(v.replace(",", "."));
    return " ";
  });
  return { name: name.replace(/\s+/g, " ").replace(/^[\s:.\-–]+|[\s:.\-–]+$/g, ""), groups, percent };
}

function parseItem(tok, depth = 0) {
  const { name, groups, percent } = splitParens(tok);
  const item = { name, raw: tok, percent, children: [], codes: [], notes: [], cls: null };
  // Inline numbers: "INS 211", "E-471", "Emulsifier 322"
  for (const m of name.matchAll(INLINE_CODE_RE)) {
    const c = codeOf(m[0]);
    if (c) item.codes.push(c);
  }
  item.cls = classOf(name);
  if (item.cls) {
    for (const m of name.matchAll(/\b(\d{3,4})\s*([a-z])?(?:\(\s*([ivx]{1,4})\s*\))?\b/gi)) {
      const c = codeOf(m[0]);
      if (c) item.codes.push(c);
    }
  }
  const bare = codeOf(name);
  if (bare) item.codes.push(bare);
  for (const g of groups) {
    const pm = g.match(/^(\d+(?:[.,]\d+)?)\s*%$/);
    if (pm) {
      item.percent = parseFloat(pm[1].replace(",", "."));
      continue;
    }
    const parts = splitTop(g);
    const codes = parts.map(codeOf);
    if (parts.length && codes.every(Boolean)) {
      item.codes.push(...codes);
      continue;
    }
    // A percentage glued to a list: "(28.2%, onion, garlic)" is rare; strip it.
    if (parts.length === 1 && !/[,;]/.test(g)) {
      const sub = parseItem(g, depth + 1);
      if (sub.codes.length && !sub.name.replace(/\b(ins|e)\b/gi, "").trim()) {
        item.codes.push(...sub.codes);
      } else if (item.cls || additiveByName(g)) {
        item.children.push(sub);
      } else {
        item.notes.push(g);
        item.codes.push(...sub.codes);
        if (sub.percent != null && item.percent == null) item.percent = sub.percent;
      }
      continue;
    }
    if (depth < 3) item.children.push(...parts.map((p) => parseItem(p, depth + 1)));
  }
  item.codes = uniq(item.codes);
  return item;
}

const STOP = /\b(allergen(?:s| information| advice| declaration)?\b|nutrition(?:al)? (?:information|facts|value)|best before|use by|mfd\b|mfg\b|manufactured|packed (?:by|on|in)|marketed by|net (?:wt|weight|quantity|qty)|m\.?r\.?p|batch no|fssai lic|lic\.? no|storage|store in|customer care|consumer care|for queries|directions|how to (?:use|prepare)|serving suggestion)/i;

function sliceAllergenStatements(text) {
  const contains = [];
  const mayContain = [];
  const extra = [];
  let t = text;
  // "May contain (traces of) X, Y" first, so "contain" isn't read as "contains".
  t = t.replace(/(?:allergen\s+(?:information|advice)\s*:?\s*)?may\s+contain(?:\s+traces?\s+of)?\s*:?\s*([^.]*)(\.|$)/gi, (m, list) => {
    mayContain.push(list);
    return " ";
  });
  t = t.replace(/(?:allergen\s+(?:information|advice)\s*:?\s*)?\bcontains?\s*:?\s*([^.]*)(\.|$)/gi, (m, list) => {
    if (/colou?r|flavou?r|preservative|emulsifier|stabili[sz]er|sweetener|antioxidant|class ii|ins\s*\d|e\s?\d{3}/i.test(list)) {
      extra.push(list.replace(/^(?:permitted|added)\s+/i, (x) => x));
    } else contains.push(list);
    return " ";
  });
  return { text: t, contains, mayContain, extra };
}

function allergenKeys(lists) {
  const keys = new Set();
  for (const l of lists) {
    const t = " " + norm(l) + " ";
    for (const [k, a] of Object.entries(ALLERGENS)) if (a.re.test(t)) keys.add(k);
  }
  return [...keys];
}

/** Common slips when a phone reads a label: "lodised" for "Iodised", "500(1)" for "500(i)". */
export function fixOcrSlips(t) {
  return t
    .replace(/\blod(i[sz]ed)\b/gi, "Iod$1")
    .replace(/(\b\d{3,4}[a-z]?)\s*\(\s*(1{1,3})\s*\)/g, (m, c, ones) => `${c}(${"i".repeat(ones.length)})`)
    .replace(/(\b\d{3,4}[a-z]?)\(\s*(i{1,3}|iv|vi{0,3})(?![\w)])/gi, "$1($2)");
}

/** Closes brackets left open at the end of a sentence, so one missing ")" can't swallow the rest of the list. */
export function closeBrackets(t) {
  let out = "";
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === "(") depth++;
    else if (ch === ")") {
      if (depth === 0) continue;
      depth--;
    } else if (ch === "." && depth > 0 && /^\.\s+[A-Z]/.test(t.slice(i, i + 3))) {
      out += ")".repeat(depth);
      depth = 0;
    }
    out += ch;
  }
  return out + ")".repeat(depth);
}

/** Parses the full ingredient text from a label or a database. */
export function parseIngredients(input) {
  let text = closeBrackets(fixOcrSlips(String(input || "")
    .replace(/[\[{]/g, "(")
    .replace(/[\]}]/g, ")")
    .replace(/\s+/g, " ")
    .trim()));
  text = text.replace(/^.*?\bingredients?\b\s*[:\-–]?\s*/i, "");
  const al = sliceAllergenStatements(text);
  text = al.text.replace(/\ballergen(?:s| information| advice| declaration)?\s*:?\s*(?=\s|$)/gi, " ");
  const stop = text.search(STOP);
  if (stop > 20) text = text.slice(0, stop);
  // Sections like "Noodles (85%): a, b. Tastemaker (15%): c, d" become groups.
  const items = [];
  const sectionRe = /(?:^|[.;]\s*)([A-Za-z][A-Za-z &'/-]{2,40}?)\s*(\(\s*\d+(?:[.,]\d+)?\s*%\s*\))?\s*:\s*/g;
  const marks = [...text.matchAll(sectionRe)].filter((m) => !/^(ins|e)$/i.test(m[1].trim()));
  if (marks.length >= 1 && marks[0].index < 3 && marks.length >= 2) {
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i];
      const start = m.index + m[0].length;
      const end = i + 1 < marks.length ? marks[i + 1].index : text.length;
      const body = text.slice(start, end).replace(/^[\s.;]+|[\s.;]+$/g, "");
      const pct = m[2] ? parseFloat(m[2].replace(/[()%\s]/g, "").replace(",", ".")) : null;
      items.push({
        name: m[1].trim(), raw: m[0], percent: pct, codes: [], notes: [], cls: null, section: true,
        children: splitTop(body).map((p) => parseItem(p, 1)),
      });
    }
  } else {
    const body = text.replace(/\.\s*(?=[A-Z])/g, ", ").replace(/[.\s]+$/g, "");
    for (const tok of splitTop(body)) {
      const it = parseItem(tok);
      if (it.name || it.codes.length || it.children.length) items.push(it);
    }
  }
  for (const e of al.extra) {
    for (const tok of splitTop(e)) items.push({ ...parseItem(tok), statement: true });
  }
  estimateShares(items, 100);
  const flat = [];
  walk(items, (it, depth, isLeaf) => {
    if (isLeaf) flat.push(it);
  });
  for (const it of flat) {
    it.category = categoryOf([it.name, ...it.notes].join(" "));
  }
  const additives = findAdditives(items);
  return {
    items,
    flat,
    additives,
    count: flat.filter((i) => !i.statement).length,
    contains: allergenKeys(al.contains),
    mayContain: allergenKeys(al.mayContain),
    text: input,
  };
}

function walk(items, fn, depth = 0) {
  for (const it of items) {
    const leaf = !it.children || it.children.length === 0;
    fn(it, depth, leaf);
    if (!leaf) walk(it.children, fn, depth + 1);
  }
}

/**
 * Ingredients are listed by weight, heaviest first (FSSAI rule). Declared percentages are kept;
 * the rest share what is left, falling off by position and never above the item before them.
 */
export function estimateShares(items, total) {
  const n = items.length;
  if (!n) return;
  const known = items.map((it) => (typeof it.percent === "number" && it.percent > 0 && it.percent <= 100 ? it.percent : null));
  const knownSum = known.reduce((a, b) => a + (b || 0), 0);
  // Declared percentages may be of the parent, so scale them to the parent's share.
  const scale = total / 100;
  let remaining = Math.max(0, 100 - knownSum);
  const unknownIdx = items.map((_, i) => i).filter((i) => known[i] == null);
  const w = unknownIdx.map((i) => 1 / Math.pow(i + 1, 1.15));
  const wSum = w.reduce((a, b) => a + b, 0) || 1;
  const est = known.slice();
  unknownIdx.forEach((i, j) => {
    est[i] = (remaining * w[j]) / wSum;
  });
  // Keep the order rule: nothing heavier than what comes before it.
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < n; i++) {
      if (known[i] == null && est[i] > est[i - 1]) est[i] = est[i - 1];
    }
    for (let i = n - 2; i >= 0; i--) {
      if (known[i] == null && known[i + 1] != null && est[i] < known[i + 1]) est[i] = known[i + 1];
    }
    const uSum = unknownIdx.reduce((a, i) => a + est[i], 0);
    if (uSum > 0 && remaining > 0) unknownIdx.forEach((i) => (est[i] = (est[i] * remaining) / uSum));
  }
  items.forEach((it, i) => {
    it.share = clamp(est[i] * scale, 0, total);
    it.shareKnown = known[i] != null;
    if (it.children && it.children.length) estimateShares(it.children, it.share);
  });
}

function findAdditives(items) {
  const found = new Map();
  const put = (code, via, cls) => {
    const info = additiveInfo(code);
    const key = info ? info.code : code;
    if (!found.has(key)) found.set(key, { code: key, info, via, cls: cls || null });
  };
  walk(items, (it, depth, isLeaf) => {
    for (const c of it.codes) put(c, it.name, it.cls);
    if (!isLeaf) return; // a group like "Added flavour (natural flavouring substances)" is read from its parts
    const byName = additiveByName(it.name) || it.notes.map(additiveByName).find(Boolean);
    if (byName && !it.codes.length) put(byName, it.name, it.cls);
    const n = norm([it.name, ...it.notes].join(" "));
    if (/synthetic|artificial/.test(n) && /colou?r/.test(n) && !it.codes.length) put("synthetic-colour", it.name, "colour");
    if (/flavou?r/.test(n) && !/enhancer/.test(n)) {
      if (/artificial/.test(n)) put("artificial-flavour", it.name, "flavour");
      else if (/nature identical/.test(n)) put("ni-flavour", it.name, "flavour");
      else if (/natural/.test(n) || it.cls === null) put(/natural/.test(n) ? "natural-flavour" : "ni-flavour", it.name, "flavour");
    }
    if (it.cls === "flavour-enhancer" && !it.codes.length && !it.children.length) put("flavour-enhancer", it.name, it.cls);
  });
  return [...found.values()];
}
