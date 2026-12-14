// Personal flags from your profile: goals, allergies and diet. They sit on top of the score and never
// change it, so the same product always has the same score.

import { ALLERGENS, NON_VEG, NOT_VEGAN, NOT_JAIN, SULPHITE_CODES } from "./lexicon.js";
import { CONFIG } from "./config.js";
import { has, fmt, norm } from "./util.js";

// Additives that are commonly made from animal sources as well as plant ones.
const VEG_UNCLEAR = new Set(["471", "472a", "472b", "472c", "472d", "472e", "472f", "473", "474", "475", "477", "481",
  "482", "483", "491", "492", "493", "494", "495", "570", "631", "627", "635", "920", "422", "470", "470a", "470b",
  "430", "431", "432", "433", "434", "435", "436", "1105"]);

export const GOALS = {
  weight_loss: "Weight loss",
  blood_sugar: "Blood sugar control",
  low_salt: "Low salt (blood pressure)",
  heart: "Heart health",
  protein: "More protein",
  kids: "Food for kids",
};

export const DIETS = { veg: "Vegetarian", eggless: "Eggless", vegan: "Vegan", jain: "Jain" };

/** profile: { goals: [], allergies: [], diet: "" } */
export function personalFlags(profile, product, parsed, a) {
  const out = [];
  if (!profile) return out;
  const n = product.n || {};
  const liquid = product.kind === "drink" || product.kind === "water";
  const per = liquid ? "100 ml" : "100 g";
  const fs = liquid ? CONFIG.fssai.liquid : CONFIG.fssai.solid;
  const flat = parsed?.flat || [];
  const adds = parsed?.additives || [];
  const allText = " " + norm(flat.map((i) => [i.name, ...(i.notes || [])].join(" ")).join(" ; ")) + " ";
  const first = flat.find((i) => !i.statement);
  const add = (level, goal, title, detail) => out.push({ level, goal, title, detail });
  const goals = new Set(profile.goals || []);

  if (goals.has("weight_loss")) {
    if (has(n.energyKcal)) {
      if (n.energyKcal > (liquid ? 70 : 400)) add("red", "weight_loss", "Very energy-dense", `${fmt(n.energyKcal, 0)} kcal per ${per}. Easy to overeat.`);
      else if (n.energyKcal > fs.energyKcal) add("amber", "weight_loss", "Energy-dense", `${fmt(n.energyKcal, 0)} kcal per ${per}, above FSSAI's proposed ${fs.energyKcal} kcal mark.`);
      else add("green", "weight_loss", "Light on calories", `${fmt(n.energyKcal, 0)} kcal per ${per}.`);
    }
    const fill = has(n.energyKcal) && n.energyKcal > 0 ? (((n.protein || 0) + (n.fibre || 0)) * 100) / n.energyKcal : null;
    if (fill != null && fill >= 6) add("green", "weight_loss", "Filling", `${fmt(fill)} g protein + fibre per 100 kcal keeps you full longer.`);
  }
  if (goals.has("blood_sugar")) {
    const sug = has(n.addedSugars) ? n.addedSugars : null;
    if (sug != null && sug > fs.addedSugar) add("red", "blood_sugar", "Added sugar", `${fmt(sug)} g added sugar per ${per}.`);
    else if (has(n.sugars) && n.sugars > (liquid ? 5 : 10)) add("red", "blood_sugar", "High in sugar", `${fmt(n.sugars)} g sugar per ${per}.`);
    if (first && (first.category === "refined_flour" || first.category === "refined_starch" || first.category === "refined_grain")) {
      add("red", "blood_sugar", "Refined carbs first", `The main ingredient is ${first.name.toLowerCase()}, which raises blood sugar quickly.`);
    }
    if (has(n.carbs) && n.carbs >= 30 && has(n.fibre) && n.fibre > 0 && n.carbs / n.fibre > 15) add("amber", "blood_sugar", "Low fibre for its carbs", `${fmt(n.carbs)} g carbs to ${fmt(n.fibre)} g fibre.`);
    if (adds.some((x) => x.info && x.info.nns)) add("amber", "blood_sugar", "Sweeteners", "Uses non-sugar sweeteners. WHO (2023) advises against using them for weight control.");
    if (has(n.sugars) && n.sugars <= 5 && !(first && /refined/.test(first.category))) add("green", "blood_sugar", "Low sugar", `${fmt(n.sugars)} g sugar per ${per}.`);
  }
  if (goals.has("low_salt") && has(n.sodiumMg)) {
    const salt = n.sodiumMg * 2.5;
    if (salt > fs.saltMg) add("red", "low_salt", "High salt", `${fmt(salt / 1000, 2)} g salt per ${per}. ICMR-NIN advises under 5 g a day in all.`);
    else if (n.sodiumMg <= 120) add("green", "low_salt", "Low sodium", `${fmt(n.sodiumMg, 0)} mg sodium per ${per}.`);
    else add("amber", "low_salt", "Some salt", `${fmt(salt / 1000, 2)} g salt per ${per}.`);
  }
  if (goals.has("heart")) {
    if (has(n.transFat) && n.transFat >= 0.2) add("red", "heart", "Trans fat", `${fmt(n.transFat, 2)} g per ${per}. There is no safe amount.`);
    if (flat.some((i) => i.category === "hydrogenated")) add("red", "heart", "Hydrogenated fat", "A source of trans fat.");
    if (has(n.satFat) && n.satFat > 5) add("red", "heart", "High saturated fat", `${fmt(n.satFat)} g per ${per}.`);
    if (flat.some((i) => i.category === "palm")) add("amber", "heart", "Palm oil", "High in saturated fat.");
    if (has(n.sodiumMg) && n.sodiumMg * 2.5 > fs.saltMg) add("amber", "heart", "Salty", `${fmt((n.sodiumMg * 2.5) / 1000, 2)} g salt per ${per}.`);
  }
  if (goals.has("protein") && has(n.protein)) {
    const perKcal = has(n.energyKcal) && n.energyKcal > 0 ? (n.protein * 100) / n.energyKcal : null;
    if (perKcal != null && perKcal >= 5) add("green", "protein", "Protein-rich", `${fmt(n.protein)} g per ${per} (${fmt(perKcal)} g per 100 kcal).`);
    else if (perKcal != null && perKcal < 2.5) add("amber", "protein", "Low in protein", `${fmt(n.protein)} g per ${per}; mostly carbs or fat.`);
  }
  if (goals.has("kids")) {
    const colours = adds.filter((x) => ["102", "104", "110", "122", "124", "129", "synthetic-colour"].includes(x.code));
    if (colours.length) add("red", "kids", "Colours linked to hyperactivity", colours.map((x) => x.info?.n || x.code).join(", ") + ". The EU requires a warning for children.");
    if (/caffeine|coffee|cola|energy drink|guarana|taurine/.test(allText)) add("red", "kids", "Caffeine", "Not advised for children.");
    if (adds.some((x) => x.info && x.info.nns)) add("amber", "kids", "Artificial sweetener", "Not recommended for children.");
    if (has(n.addedSugars) && n.addedSugars > 0) add("amber", "kids", "Added sugar", "ICMR-NIN advises no added sugar for children under 2.");
  }

  // Allergies: listed ingredients, the "Contains" line, and the "May contain" line.
  for (const key of profile.allergies || []) {
    const al = ALLERGENS[key];
    if (!al) continue;
    const inList = al.re.test(allText) || (key === "sulphite" && adds.some((x) => SULPHITE_CODES.has(x.code)));
    if (inList || (parsed?.contains || []).includes(key)) add("red", "allergy", `Contains ${al.label.toLowerCase()}`, "Listed in the ingredients or the allergen line.");
    else if ((parsed?.mayContain || []).includes(key)) add("amber", "allergy", `May contain ${al.label.toLowerCase()}`, "Made where it may pick up traces.");
  }

  // Diet
  const diet = profile.diet;
  if (diet) {
    const nonVegAdd = adds.filter((x) => x.info && x.info.vt === "no");
    const maybeAdd = adds.filter((x) => x.info && x.info.vt !== "no" && VEG_UNCLEAR.has(x.code));
    const egg = /\beggs?\b|egg powder|albumen/.test(allText);
    const meat = NON_VEG.test(allText) && !(egg && !/chicken|mutton|meat|fish|gelatin|prawn|lard|tallow|beef|pork/.test(allText));
    if (diet === "veg" || diet === "eggless" || diet === "vegan" || diet === "jain") {
      if (meat || nonVegAdd.length) add("red", "diet", "Not vegetarian", [meat ? "Has a meat, fish or gelatin ingredient." : "", nonVegAdd.map((x) => `${x.info.n} (${x.code}) is animal-derived.`).join(" ")].join(" ").trim());
      if (egg && diet !== "veg") add("red", "diet", "Contains egg", "Listed in the ingredients.");
      else if (egg) add("amber", "diet", "Contains egg", "In India, egg makes a product non-vegetarian (brown mark).");
    }
    if (diet === "vegan" && NOT_VEGAN.test(allText)) add("red", "diet", "Not vegan", "Has milk, ghee, honey or another animal product.");
    if (diet === "jain" && NOT_JAIN.test(allText)) add("red", "diet", "Not Jain", "Has onion, garlic, potato or another root vegetable or honey.");
    if (maybeAdd.length && !nonVegAdd.length && diet !== "") add("amber", "diet", "Source unclear", `${maybeAdd.map((x) => `${x.info.n} (${x.code})`).slice(0, 3).join(", ")} can be plant- or animal-based. Check for the green dot.`);
  }
  return out;
}
