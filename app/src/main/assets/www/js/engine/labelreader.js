// Reads phone-OCR output (ML Kit or Mirage) into nutrition numbers, the ingredient list and
// front-of-pack claims. Uses where each word sits, so it can pick the "per 100 g" column.

import { parseNumber, norm } from "./util.js";
import { detectClaims } from "./india.js";

const ROWS = [
  // key, label pattern, things that must NOT be on the same label
  ["addedSugars", /added sugars?/i, null],
  ["sugars", /(total\s+)?sugars?\b/i, /added|free|alcohol/i],
  ["transFat", /trans\s*-?\s*fat|trans fatty|\btfa\b/i, null],
  ["satFat", /saturated|saturates|\bsfa\b|sat\.?\s*fat/i, /un\s*saturated|mono|poly/i],
  ["fat", /(total\s+)?fat\b|fats\b/i, /saturated|trans|mono|poly|mufa|pufa|sfa|tfa|fatty/i],
  ["carbs", /carbo\s*hydrates?|carbs\b|carbohydrate/i, null],
  ["fibre", /fib(re|er)/i, null],
  ["protein", /proteins?\b/i, null],
  ["sodiumMg", /sodium\b/i, null],
  ["saltG", /\bsalt\b/i, /iodi[sz]ed|rock|black|sea|edible/i],
  ["cholesterolMg", /cholesterol/i, null],
  ["energy", /energy|calori(e|es)\b|\bkcal\b|\bkj\b/i, null],
];

function center(b) {
  return { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, h: Math.max(1, b[3] - b[1]) };
}

/** Flattens ML Kit-style blocks -> lines -> words. Lines without words get one word per token. */
export function flattenOcr(ocr) {
  const lines = [];
  for (const b of ocr.blocks || []) {
    for (const l of b.lines || []) {
      const box = l.box || b.box || [0, 0, 0, 0];
      let words = (l.words || []).filter((w) => w.text && w.box);
      if (!words.length) {
        const toks = String(l.text || "").split(/\s+/).filter(Boolean);
        const step = (box[2] - box[0]) / Math.max(1, toks.length);
        words = toks.map((t, i) => ({ text: t, box: [box[0] + i * step, box[1], box[0] + (i + 1) * step, box[3]] }));
      }
      lines.push({ text: l.text || words.map((w) => w.text).join(" "), box, words });
    }
  }
  return deskew(lines);
}

/**
 * Photos are rarely straight. The slope of long lines of words tells how tilted the label is;
 * every box is turned back by that much, so a value on the far right still lines up with its row.
 */
export function skewOf(lines) {
  const slopes = [];
  for (const l of lines) {
    const ws = l.words.filter((w) => w.box && String(w.text).trim()).slice().sort((a, b) => a.box[0] - b.box[0]);
    if (ws.length < 3) continue;
    const a = center(ws[0].box);
    const b = center(ws[ws.length - 1].box);
    const dx = b.x - a.x;
    if (dx < 120) continue;
    slopes.push((b.y - a.y) / dx);
  }
  if (slopes.length < 2) return 0;
  slopes.sort((x, y) => x - y);
  const s = slopes[Math.floor(slopes.length / 2)];
  // Ignore tiny tilts (under about 0.25 degrees) and implausible ones (over about 11 degrees).
  return Math.abs(s) < 0.004 || Math.abs(s) > 0.2 ? 0 : s;
}

function deskew(lines) {
  const s = skewOf(lines);
  if (!s) return lines;
  const t = Math.atan(s);
  const cos = Math.cos(t);
  const sin = Math.sin(t);
  const rot = (b) => {
    const cx = (b[0] + b[2]) / 2;
    const cy = (b[1] + b[3]) / 2;
    const w = b[2] - b[0];
    const h = b[3] - b[1];
    const x = cx * cos + cy * sin;
    const y = -cx * sin + cy * cos;
    // A tilted line's upright box is taller than its text; take back what the tilt added.
    const hh = Math.max(4, h - Math.abs(w * sin));
    return [x - w / 2, y - hh / 2, x + w / 2, y + hh / 2];
  };
  return lines.map((l) => ({ ...l, box: rot(l.box), words: l.words.map((w) => ({ ...w, box: rot(w.box) })), skew: s }));
}

function numericTokens(words) {
  const out = [];
  for (const w of words) {
    const t = w.text.replace(/[|]/g, "").trim();
    if (!/\d/.test(t) || /%/.test(t)) continue;
    const v = parseNumber(t);
    if (v == null) continue;
    out.push({ v, text: t, box: w.box, c: center(w.box), unit: (t.match(/(kcal|kj|mg|mcg|µg|g|ml)\b/i) || [])[1]?.toLowerCase() || null });
  }
  return out;
}

/** Finds the x-position of the "per 100 g / 100 ml" column, and whether it's g or ml. */
function findHeader(lines) {
  for (const l of lines) {
    const t = l.text.toLowerCase().replace(/\s+/g, " ");
    const m = t.match(/(?:per\s*)?100\s*(g|gm|gms|grams?|ml)\b/);
    if (!m) continue;
    // Locate the word holding "100"
    const w = l.words.find((x) => /100/.test(x.text)) || l.words[0];
    const unit = /ml/.test(m[1]) ? "ml" : "g";
    return { x: center(w.box).x, y: center(w.box).y, unit, line: l };
  }
  return null;
}

/** Reads nutrition per 100 g/ml. Returns { n, unit, serving, found: {key: {value, how}}, header }. */
export function readNutrition(ocr) {
  const lines = flattenOcr(ocr);
  const allWords = lines.flatMap((l) => l.words);
  const header = findHeader(lines);
  const servingCol = lines.find((l) => /per\s*serv(e|ing)|serving|per pack|per piece/i.test(l.text) && !/servings? per/i.test(l.text));
  const found = {};
  const used = new Set();
  for (const [key, re, not] of ROWS) {
    const cands = lines.filter((l) => {
      const label = l.text.replace(/[\d.,]+\s*(kcal|kj|mg|g|%)?/gi, " ");
      return re.test(label) && !(not && not.test(label)) && !used.has(l);
    });
    if (!cands.length) continue;
    // Energy: prefer the kcal line over kJ.
    if (key === "energy") cands.sort((a, b) => (/kcal|calorie/i.test(b.text) ? 1 : 0) - (/kcal|calorie/i.test(a.text) ? 1 : 0));
    // The first candidate line with numbers beside it wins (an ingredient list can mention "salt" too).
    let line = null;
    let nums = [];
    for (const cand of cands) {
      const lc = center(cand.box);
      // The label is the words before the first number on the line ("Energy", not the "kJ" after "1850").
      const ordered = cand.words.slice().sort((a, b) => a.box[0] - b.box[0]);
      const firstNum = ordered.findIndex((w) => /\d/.test(w.text) && !/^\(?\s*(mg|g|kcal|kj)\s*\)?$/i.test(w.text));
      const labelWords = firstNum > 0 ? ordered.slice(0, firstNum) : firstNum === 0 ? [] : ordered;
      const labelRight = labelWords.length ? Math.max(...labelWords.map((w) => w.box[2])) : cand.box[0];
      const band = (w) => {
        const c = center(w.box);
        return Math.abs(c.y - lc.y) <= Math.max(lc.h, c.h) * 0.6;
      };
      let ns = numericTokens(allWords.filter((w) => band(w) && w.box[0] >= labelRight - 4));
      // Drop numbers that belong to the label itself, like "100" in "per 100 g".
      ns = ns.filter((t) => !(t.v === 100 && /100\s*(g|ml)/i.test(cand.text) && t.c.x < labelRight + 5));
      if (ns.length) {
        line = cand;
        nums = ns;
        break;
      }
    }
    if (!line) continue;
    let pick;
    let how;
    if (header) {
      pick = nums.reduce((best, t) => (Math.abs(t.c.x - header.x) < Math.abs(best.c.x - header.x) ? t : best));
      how = "per-100 column";
    } else {
      pick = nums.reduce((best, t) => (t.c.x < best.c.x ? t : best));
      how = "first number in the row";
    }
    used.add(line);
    let v = pick.v;
    const rowText = line.text.toLowerCase() + " " + pick.text.toLowerCase();
    if (key === "energy") {
      const kj = /\bkj\b/.test(rowText) && !/kcal/.test(rowText);
      if (kj || v > 900) {
        found.energyKcal = { value: v / 4.184, how: how + ", converted from kJ", raw: pick.text };
      } else found.energyKcal = { value: v, how, raw: pick.text };
      continue;
    }
    if (key === "sodiumMg" || key === "cholesterolMg") {
      const inG = /\(\s*g\s*\)|\bg\b/.test(line.text.toLowerCase()) && !/mg/.test(rowText);
      if (inG && v < 50) v *= 1000;
    }
    if (key === "saltG") {
      if (/mg/.test(rowText)) v /= 1000;
      found.sodiumMg = found.sodiumMg || { value: v * 400, how: how + ", from salt", raw: pick.text };
      continue;
    }
    found[key] = { value: v, how, raw: pick.text };
  }
  const n = {};
  for (const [k, f] of Object.entries(found)) n[k] = Math.round(f.value * 100) / 100;
  const text = lines.map((l) => l.text).join("\n");
  return { n, unit: header?.unit || (/100\s*ml/i.test(text) ? "ml" : "g"), serving: readServing(text), found, header: !!header, servingColumn: !!servingCol };
}

export function readServing(text) {
  const t = String(text);
  let m = t.match(/serving size\s*[:\-]?\s*(?:[^\d(]{0,20}\()?\s*(\d+(?:[.,]\d+)?)\s*(g|gm|ml)\b/i) ||
    t.match(/per\s*serv(?:e|ing)\s*\(?\s*(\d+(?:[.,]\d+)?)\s*(g|gm|ml)\b/i) ||
    t.match(/(\d+(?:[.,]\d+)?)\s*(g|gm|ml)\s*per\s*serv/i);
  if (!m) return null;
  const size = parseFloat(m[1].replace(",", "."));
  if (!(size > 0 && size < 2000)) return null;
  return { size, unit: /ml/i.test(m[2]) ? "ml" : "g" };
}

/** Joins OCR lines in reading order and cuts out the ingredient list. */
export function readIngredients(ocr) {
  const lines = flattenOcr(ocr).slice().sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
  let text = (ocr.text && ocr.text.trim()) || lines.map((l) => l.text).join("\n");
  text = text.replace(/-\s*\n\s*/g, "").replace(/\s*\n\s*/g, " ");
  // English list first; a Hindi or Marathi list ("सामग्री", "घटक", "अवयव") only when there is no English one.
  let at = text.search(/ingred[il]ents?\s*[:\-–]?/i);
  const hindi = /(सामग्री|घटक|अवयव)\s*[:\-–]/;
  if (at < 0) at = text.search(hindi);
  if (at < 0) return { text: text.trim(), found: false };
  let out = text.slice(at);
  const stop = out.slice(12).search(/\b(nutrition(?:al)? (?:information|facts|value)|typical values|best before|use by|mfd\b|mfg\b|manufactured|packed (?:by|on)|marketed by|net (?:wt|weight|quantity)|m\.?r\.?p|batch no|fssai lic|lic\.? no|customer care|consumer care|store in|storage)/i);
  if (stop >= 0) out = out.slice(0, stop + 12);
  // The same list repeated in Hindi after the English one is left out.
  if (!hindi.test(out.slice(0, 12))) {
    const hi = out.slice(12).search(hindi);
    if (hi >= 0) out = out.slice(0, hi + 12);
  }
  return { text: out.trim(), found: true };
}

export function readClaims(ocr) {
  const text = (ocr.text || flattenOcr(ocr).map((l) => l.text).join("\n")).replace(/\s+/g, " ");
  return { claims: detectClaims(text), text };
}

/** Plain-text fallback when there are no word positions (e.g. pasted text). */
export function readNutritionFromText(text) {
  const lines = String(text).split(/\n+/).map((t, i) => ({ text: t, box: [0, i * 20, 1000, i * 20 + 18], words: [] }));
  return readNutrition({ blocks: [{ lines }] });
}

export function normWord(s) {
  return norm(s);
}
