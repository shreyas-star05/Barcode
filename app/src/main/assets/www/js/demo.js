// Test build only: loads sample products and opens a given screen, for the automatic emulator
// and browser checks. The real app never calls this.

import { Store } from "./store.js";
import { score, saveScored, readPhoto, mirageToOcr } from "./flows.js";

const SAMPLES = [
  { barcode: "8900000000017", name: "Masala instant noodles", brand: "Sample", quantity: "70 g", unit: "g", source: "off", category: "en:instant-noodles",
    n: { energyKcal: 427, protein: 8.6, carbs: 63.5, sugars: 2.6, addedSugars: 1, fat: 15.3, satFat: 7.5, transFat: 0.1, fibre: 2.6, sodiumMg: 1230 },
    serving: { size: 70, unit: "g" },
    ingredientsText: "Ingredients: Noodles: Refined Wheat Flour (Maida) (60%), Edible Vegetable Oil (Palmolein), Salt, Thickeners (508, 412), Acidity Regulators (501(i), 500(i)), Humectant (451(i)). Tastemaker: Mixed Spices (28.2%) [Onion Powder, Coriander, Chilli Powder, Garlic Powder, Cumin, Turmeric], Hydrolysed Groundnut Protein, Sugar, Salt, Flavour Enhancer (635), Thickener (508), Starch, Colour (150d), Edible Vegetable Oil (Palmolein), Acidity Regulator (330). CONTAINS WHEAT, NUT. MAY CONTAIN MILK, MUSTARD, OATS AND SOY.",
    claims: ["no_msg"] },
  { barcode: "8900000000024", name: "Rolled oats", brand: "Sample", quantity: "1 kg", unit: "g", source: "off", category: "en:rolled-oats",
    n: { energyKcal: 389, protein: 13, carbs: 66, sugars: 1, fat: 7, satFat: 1.2, fibre: 10, sodiumMg: 2 }, ingredientsText: "Ingredients: Rolled Oats (100%)." },
  { barcode: "8900000000031", name: "Glucose biscuits", brand: "Sample", quantity: "250 g", unit: "g", source: "off", category: "en:biscuits",
    n: { energyKcal: 451, protein: 7, carbs: 77, sugars: 25, addedSugars: 24, fat: 13, satFat: 6.4, transFat: 0.1, fibre: 1, sodiumMg: 260 },
    ingredientsText: "Ingredients: Wheat Flour (68%), Sugar, Edible Vegetable Oil (Palm), Invert Sugar Syrup, Leavening Agents [503(ii), 500(ii)], Milk Solids, Salt, Emulsifiers [322, 471], Dough Conditioner (223). Contains added flavours (natural and nature identical flavouring substances). Allergen information: Contains Wheat, Milk, Soy." },
  { barcode: "8900000000048", name: "Protein bar choco", brand: "Sample", quantity: "60 g", unit: "g", source: "label", confirmed: true,
    n: { energyKcal: 390, protein: 20, carbs: 45, sugars: 12, addedSugars: 8, fat: 14, satFat: 6, fibre: 8, sodiumMg: 180 },
    ingredientsText: "Ingredients: Protein Blend (Whey Protein Concentrate, Soy Protein Isolate) (25%), Dates (18%), Almonds (12%), Oats (10%), Dark Chocolate (Sugar, Cocoa Solids, Cocoa Butter, Emulsifier (322)), Liquid Glucose, Sweetener (965), Added Flavour (Natural Flavouring Substances). Contains: Milk, Soy, Almonds, Oats.",
    claims: ["high_protein", "no_added_sugar"] },
  { barcode: "8900000000055", name: "Cola", brand: "Sample", quantity: "750 ml", unit: "ml", kind: "drink", source: "off", category: "en:colas",
    n: { energyKcal: 44, protein: 0, carbs: 10.9, sugars: 10.9, addedSugars: 10.9, fat: 0, satFat: 0, sodiumMg: 10 },
    ingredientsText: "INGREDIENTS: Carbonated Water, Sugar, Acidity Regulator (338), Colour (150d), Caffeine, Natural Flavouring Substances." },
];

export function runDemo(App, d) {
  if (!Store.history().length || d.reset) {
    Store.clearHistory();
    for (const p of SAMPLES.slice().reverse()) saveScored({ ...p }, score({ ...p }));
    Store.saveProfiles([{ id: "me", name: "Me", goals: ["low_salt", "blood_sugar"], allergies: ["peanut"], diet: "veg" }, { id: "p2", name: "Dad", goals: ["heart"], allergies: [], diet: "jain" }]);
    Store.setActive("me");
    console.log("DEMO loaded");
  }
  if (d.theme) {
    Store.setSetting("theme", d.theme);
    App.applyTheme();
  }
  const screen = d.screen;
  if (!screen) {
    App.render();
    return;
  }
  if (screen === "home") App.home();
  else if (screen === "result") App.go("result", { id: `b${d.code || "8900000000017"}` });
  else if (screen === "compare") App.go("compare", { ids: ["b8900000000017", "b8900000000024", "b8900000000031"] });
  else if (screen === "review") App.go("review", { product: JSON.parse(JSON.stringify(SAMPLES[3])) });
  else if (screen === "label") App.go("label", { reason: "Demo: this product isn't in Open Food Facts yet." });
  else if (screen === "basket") {
    for (const s of SAMPLES) Store.addToBasket(`b${s.barcode}`);
    App.go("basket");
  } else App.go(screen, {});
  if (d.open) setTimeout(() => document.getElementById(d.open)?.setAttribute("open", ""), 300);
  if (d.scrollTo) setTimeout(() => document.getElementById(d.scrollTo)?.scrollIntoView({ block: "start" }), 400);
}

/** Test build only: a label photo read on the phone (CI pushes a test picture), checked and shown. */
export function ocrTest(App, r) {
  if (!r.ok) {
    console.log(`OCRTEST failed error=${r.error}`);
    return;
  }
  let first = null;
  for (const x of r.results || []) {
    const ocr = x.engine === "mirage" && x.ok ? mirageToOcr(x.json, x.w || r.w, x.h || r.h) : x.ocr;
    if (!x.ok || !ocr) {
      console.log(`OCRTEST engine=${x.engine} ok=false error=${x.error}`);
      continue;
    }
    const read = readPhoto(ocr);
    first = first || read;
    console.log(`OCRTEST engine=${x.engine} ok=true ms=${x.ms} values=${read.nutritionFound} n=${JSON.stringify(read.n)} serving=${read.serving ? read.serving.size : "none"} claims=${read.claims.join("|") || "none"} ingredients=${(read.ingredients || "none").slice(0, 400)}`);
  }
  if (first) App.go("review", { product: { n: first.n, ingredientsText: first.ingredients, claims: first.claims, serving: first.serving, source: "label" } });
}
