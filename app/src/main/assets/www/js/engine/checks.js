// Sanity checks on label numbers (to catch misreads) and the confidence badge.

import { has, fmt } from "./util.js";

/** Returns [{ key, level: "error"|"warn", text }] for numbers that don't add up. */
export function sanityChecks(n, liquid) {
  const out = [];
  const per = liquid ? "100 ml" : "100 g";
  if (has(n.energyKcal) && (has(n.fat) || has(n.carbs) || has(n.protein))) {
    const calc = 9 * (n.fat || 0) + 4 * (n.carbs || 0) + 4 * (n.protein || 0) + 2 * (n.fibre || 0);
    if (calc > 20 || n.energyKcal > 20) {
      const diff = Math.abs(calc - n.energyKcal) / Math.max(calc, n.energyKcal);
      if (diff > 0.25) out.push({ key: "energy", level: "error", text: `Energy is ${fmt(n.energyKcal, 0)} kcal, but fat, carbs and protein add up to about ${fmt(calc, 0)} kcal. One of them is probably misread.` });
      else if (diff > 0.15) out.push({ key: "energy", level: "warn", text: `Energy (${fmt(n.energyKcal, 0)} kcal) and the macros (about ${fmt(calc, 0)} kcal) differ by ${Math.round(diff * 100)}%.` });
    }
  }
  if (has(n.sugars) && has(n.carbs) && n.sugars > n.carbs + 0.5) out.push({ key: "sugars", level: "error", text: `Sugar (${fmt(n.sugars)} g) can't be more than total carbs (${fmt(n.carbs)} g).` });
  if (has(n.addedSugars) && has(n.sugars) && n.addedSugars > n.sugars + 0.5) out.push({ key: "addedSugars", level: "error", text: `Added sugar (${fmt(n.addedSugars)} g) can't be more than total sugar (${fmt(n.sugars)} g).` });
  if (has(n.satFat) && has(n.fat) && n.satFat > n.fat + 0.5) out.push({ key: "satFat", level: "error", text: `Saturated fat (${fmt(n.satFat)} g) can't be more than total fat (${fmt(n.fat)} g).` });
  if (has(n.transFat) && has(n.fat) && n.transFat > n.fat + 0.1) out.push({ key: "transFat", level: "error", text: `Trans fat (${fmt(n.transFat, 2)} g) can't be more than total fat (${fmt(n.fat)} g).` });
  if (has(n.fibre) && has(n.carbs) && n.fibre > n.carbs + 25) out.push({ key: "fibre", level: "warn", text: `Fibre (${fmt(n.fibre)} g) looks high next to carbs (${fmt(n.carbs)} g).` });
  const mass = (n.fat || 0) + (n.carbs || 0) + (n.protein || 0) + (n.fibre || 0) + ((n.sodiumMg || 0) * 2.5) / 1000;
  if (mass > 105) out.push({ key: "total", level: "error", text: `Fat, carbs, protein and salt add up to ${fmt(mass, 0)} g per ${per}, which is more than 100 g.` });
  if (has(n.sodiumMg) && n.sodiumMg > 40000) out.push({ key: "sodiumMg", level: "error", text: `Sodium of ${fmt(n.sodiumMg, 0)} mg per ${per} isn't possible. Check the unit (mg or g).` });
  if (has(n.energyKcal) && n.energyKcal > 900) out.push({ key: "energyKcal", level: "error", text: `${fmt(n.energyKcal, 0)} kcal per ${per} is above pure fat (900). It may be kJ.` });
  return out;
}

const REQUIRED = [
  ["energyKcal", "energy", 20],
  ["sugars", "sugar", 15],
  ["satFat", "saturated fat", 15],
  ["sodiumMg", "sodium or salt", 15],
  ["protein", "protein", 8],
  ["fat", "total fat", 5],
  ["fibre", "fibre", 4],
];

/**
 * How much to trust the score. 100 = complete, consistent data the person checked.
 * source: "off" (Open Food Facts), "label" (photo read), "manual" (typed); confirmed: user reviewed it.
 */
export function confidence({ n, parsed, issues, source, confirmed, offComplete }) {
  let c = 100;
  const notes = [];
  const missing = [];
  for (const [k, label, pen] of REQUIRED) {
    if (!has(n[k])) {
      c -= pen;
      missing.push(label);
    }
  }
  if (missing.length) notes.push(`Missing: ${missing.join(", ")}. Missing values count as zero, as in Nutri-Score.`);
  if (!parsed || !parsed.flat || !parsed.flat.length) {
    c -= 20;
    notes.push("No ingredient list, so additives and processing couldn't be checked.");
  }
  const errors = issues.filter((i) => i.level === "error").length;
  const warns = issues.filter((i) => i.level === "warn").length;
  if (errors) {
    c -= 20 * errors;
    notes.push(`${errors} number${errors > 1 ? "s" : ""} on the label don't add up.`);
  }
  if (warns) c -= 5 * warns;
  if (source === "label" && !confirmed) {
    c -= 10;
    notes.push("Read from a photo and not yet checked by you.");
  }
  if (source === "off" && typeof offComplete === "number" && offComplete < 0.5) {
    c -= 10;
    notes.push("The Open Food Facts entry is incomplete.");
  }
  c = Math.max(0, Math.min(100, c));
  const level = c >= 80 ? "high" : c >= 55 ? "medium" : "low";
  return { level, value: c, notes, missing };
}
