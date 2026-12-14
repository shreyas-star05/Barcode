// Nutri-Score, 2023 version (foods 2022 update, drinks 2023 update), as implemented by Open Food Facts.
// Points are given per 100 g (food) or per 100 ml (drinks). Score = negative points - positive points.

const T = {
  energy: [335, 670, 1005, 1340, 1675, 2010, 2345, 2680, 3015, 3350], // kJ
  energy_beverages: [30, 90, 150, 210, 240, 270, 300, 330, 360, 390],
  sugars: [3.4, 6.8, 10, 14, 17, 20, 24, 27, 31, 34, 37, 41, 44, 48, 51], // g
  sugars_beverages: [0.5, 2, 3.5, 5, 6, 7, 8, 9, 10, 11],
  saturated_fat: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], // g
  salt: [0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 4], // g
  energy_from_saturated_fat: [120, 240, 360, 480, 600, 720, 840, 960, 1080, 1200], // kJ
  saturated_fat_ratio: [10, 16, 22, 28, 34, 40, 46, 52, 58, 64], // %
  fruits_vegetables_legumes: [40, 60, 80, 80, 80], // %
  fruits_vegetables_legumes_beverages: [40, 40, 60, 60, 80, 80],
  fiber: [3.0, 4.1, 5.2, 6.3, 7.4], // g
  proteins: [2.4, 4.8, 7.2, 9.6, 12, 14, 17], // g
  proteins_beverages: [1.2, 1.5, 1.8, 2.1, 2.4, 2.7, 3.0],
};

const LABELS = {
  energy: "Energy", energy_from_saturated_fat: "Energy from saturated fat", sugars: "Sugars",
  saturated_fat: "Saturated fat", saturated_fat_ratio: "Saturated fat share of fat", salt: "Salt",
  non_nutritive_sweeteners: "Artificial sweeteners", proteins: "Protein", fiber: "Fibre",
  fruits_vegetables_legumes: "Fruit, vegetables & legumes",
};

function points(table, v, gte = false) {
  if (v == null) return 0;
  let p = 0;
  for (const t of table) if (gte ? v >= t : v > t) p++;
  return p;
}

/**
 * input: { kind: "food"|"drink"|"water"|"fat"|"cheese", redMeat, energyKcal, sugars, satFat, fat,
 *          sodiumMg, fibre, protein, fvl (%), sweeteners (bool) }
 * Missing values count as 0, as in Nutri-Score; callers flag what was missing.
 */
export function nutriScore(input) {
  const kind = input.kind || "food";
  const isBev = kind === "drink" || kind === "water";
  const isFat = kind === "fat";
  const v = {
    energy: input.energyKcal != null ? input.energyKcal * 4.184 : null,
    sugars: input.sugars,
    saturated_fat: input.satFat,
    salt: input.sodiumMg != null ? (input.sodiumMg * 2.5) / 1000 : null,
    fiber: input.fibre,
    proteins: input.protein,
    fruits_vegetables_legumes: input.fvl,
  };
  if (isFat) {
    v.energy_from_saturated_fat = input.satFat != null ? input.satFat * 37 : null;
    v.saturated_fat_ratio = input.satFat != null && input.fat ? (input.satFat / input.fat) * 100 : input.satFat != null ? 0 : null;
  }
  const tbl = (id) => (isBev && T[id + "_beverages"] ? T[id + "_beverages"] : T[id]);
  const energyId = isFat ? "energy_from_saturated_fat" : "energy";
  const satId = isFat ? "saturated_fat_ratio" : "saturated_fat";
  const neg = [];
  for (const id of [energyId, "sugars", satId, "salt"]) {
    neg.push({ id, label: LABELS[id], value: v[id], points: points(tbl(id), v[id], id === "saturated_fat_ratio"), max: tbl(id).length });
  }
  if (isBev) neg.push({ id: "non_nutritive_sweeteners", label: LABELS.non_nutritive_sweeteners, value: input.sweeteners ? 1 : 0, points: input.sweeteners ? 4 : 0, max: 4 });
  const negPoints = neg.reduce((a, c) => a + c.points, 0);

  let countProteins = false;
  let proteinReason = "";
  if (isBev) {
    countProteins = true;
    proteinReason = "drink";
  } else if (kind === "cheese") {
    countProteins = true;
    proteinReason = "cheese";
  } else if (isFat) {
    countProteins = negPoints < 7;
    proteinReason = countProteins ? "negative points under 7" : "negative points 7 or more";
  } else {
    countProteins = negPoints < 11;
    proteinReason = countProteins ? "negative points under 11" : "negative points 11 or more";
  }
  const pos = [];
  const fvlTbl = tbl("fruits_vegetables_legumes");
  pos.push({ id: "fiber", label: LABELS.fiber, value: v.fiber, points: points(T.fiber, v.fiber), max: T.fiber.length });
  pos.push({ id: "fruits_vegetables_legumes", label: LABELS.fruits_vegetables_legumes, value: v.fruits_vegetables_legumes, points: points(fvlTbl, v.fruits_vegetables_legumes), max: fvlTbl.length });
  const protTbl = tbl("proteins");
  let protPts = points(protTbl, v.proteins);
  if (input.redMeat && protPts > 2) protPts = 2;
  pos.push({ id: "proteins", label: LABELS.proteins, value: v.proteins, points: countProteins ? protPts : 0, max: protTbl.length, counted: countProteins, note: proteinReason });
  const posPoints = pos.reduce((a, c) => a + c.points, 0);
  const score = negPoints - posPoints;
  return { score, grade: grade(score, kind), kind, negative: neg, positive: pos, negPoints, posPoints, countProteins };
}

export function grade(score, kind) {
  if (kind === "water") return "a";
  if (kind === "drink") return score <= 2 ? "b" : score <= 6 ? "c" : score <= 9 ? "d" : "e";
  if (kind === "fat") return score <= -6 ? "a" : score <= 2 ? "b" : score <= 10 ? "c" : score <= 18 ? "d" : "e";
  return score <= 0 ? "a" : score <= 2 ? "b" : score <= 10 ? "c" : score <= 18 ? "d" : "e";
}

/**
 * Turns a Nutri-Score into 0-100 so it can be combined with the other parts.
 * Bands follow the letter grades: A 80-100, B 70-79, C 50-69, D 25-49, E 0-24.
 */
export function nutritionPoints(score, kind) {
  if (kind === "water") return 100;
  const curves = {
    food: [[-17, 100], [0, 80], [2, 70], [10, 50], [18, 25], [30, 6], [40, 0]],
    cheese: [[-17, 100], [0, 80], [2, 70], [10, 50], [18, 25], [30, 6], [40, 0]],
    fat: [[-17, 100], [-6, 80], [2, 70], [10, 50], [18, 25], [30, 6], [40, 0]],
    drink: [[-15, 90], [2, 70], [6, 50], [9, 30], [15, 8], [22, 0]],
  };
  const pts = curves[kind] || curves.food;
  if (score <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (score <= pts[i][0]) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return y0 + ((y1 - y0) * (score - x0)) / (x1 - x0);
    }
  }
  return 0;
}

/** How many 0-100 nutrition points one Nutri-Score point is worth around this score. */
export function slopeAt(score, kind) {
  const a = nutritionPoints(score - 0.5, kind);
  const b = nutritionPoints(score + 0.5, kind);
  return Math.abs(a - b) || 2;
}

/** The value at which this nutrient would lose one negative point (for "what would help" hints). */
export function nextLowerThreshold(component, kind) {
  const isBev = kind === "drink";
  const key = isBev && T[component.id + "_beverages"] ? component.id + "_beverages" : component.id;
  const table = T[key];
  if (!table || component.points <= 0) return null;
  return table[component.points - 1];
}
