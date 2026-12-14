// NOVA processing groups, worked out from the ingredient list the way Open Food Facts does it:
// 1 unprocessed or minimally processed, 2 culinary ingredient, 3 processed, 4 ultra-processed.

import { NOVA4_INGREDIENTS, NOVA3_INGREDIENTS, NOVA4_ADDITIVE_CLASSES, NOVA3_ADDITIVES, NOVA2_SINGLE } from "./lexicon.js";
import { norm, uniq } from "./util.js";

const NOVA4_CODE_RANGES = [
  [100, 182], [322, 329], [400, 495], [551, 551], [620, 650], [900, 907], [938, 943], [950, 969], [1104, 1104],
  [1400, 1452], [1505, 1505], [1521, 1521], [290, 290],
];

function codeIsNova4(code) {
  const n = parseInt(String(code).replace(/\D.*$/, ""), 10);
  if (!Number.isFinite(n)) return false;
  return NOVA4_CODE_RANGES.some(([a, b]) => n >= a && n <= b);
}

/** parsed: result of parseIngredients(). Returns { group, markers: [{text, group}], known }. */
export function nova(parsed, opts = {}) {
  if (!parsed || !parsed.flat || parsed.flat.length === 0) return { group: null, markers: [], known: false };
  const markers4 = [];
  const markers3 = [];
  const NOVA3_CLASSES = new Set(["preservative", "anti-caking-agent", "raising-agent"]);
  const hasFlavourAdditive = (parsed.additives || []).some((a) => /flavour/.test(a.code));
  for (const it of parsed.flat) {
    if (it.codes && it.codes.length) continue; // listed by additive name below
    if (it.cls) {
      // A class word with no number, e.g. "Emulsifier" or "Permitted synthetic colours".
      if (NOVA4_ADDITIVE_CLASSES.has(it.cls)) markers4.push(it.name);
      else if (NOVA3_CLASSES.has(it.cls)) markers3.push(it.name);
      continue;
    }
    const t = " " + norm([it.name, ...(it.notes || [])].join(" ")) + " ";
    if (/flavou?r|essence/.test(t) && hasFlavourAdditive) continue; // counted once, as the flavour additive
    if (NOVA4_INGREDIENTS.test(t)) markers4.push(it.name);
    else if (NOVA3_INGREDIENTS.test(t)) markers3.push(it.name);
  }
  // Additive numbers: Open Food Facts' list of ultra-processing markers (colours, emulsifiers and thickeners,
  // flavour enhancers, sweeteners, glazing agents, modified starches...).
  for (const a of parsed.additives || []) {
    const name = a.info ? a.info.n : a.code;
    const label = /^[0-9]/.test(a.code) ? `${name} (${a.code})` : name;
    if (/flavour/.test(a.code)) markers4.push(label);
    else if (a.code === "synthetic-colour") markers4.push(label);
    else if (NOVA3_ADDITIVES.has(a.code)) markers3.push(label);
    else if (codeIsNova4(a.code)) markers4.push(label);
  }
  const m4 = uniq(markers4);
  const m3 = uniq(markers3);
  let group = 1;
  if (m4.length) group = 4;
  else if (m3.length) group = 3;
  // A culinary ingredient sold on its own (oil, ghee, sugar, salt, honey) is group 2.
  const real = parsed.flat.filter((i) => !i.statement);
  if (group <= 3 && real.length === 1 && NOVA2_SINGLE.test(" " + norm(real[0].name) + " ")) group = 2;
  if (group === 3 && opts.kind === "fat" && real.length <= 2 && m3.length <= 1) group = 2;
  return { group, markers: group === 4 ? m4 : group === 3 ? m3 : [], known: true, count4: m4.length };
}
