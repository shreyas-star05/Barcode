// Every weight, threshold and cap the score uses, in one place.
// SCORING.md explains where each one comes from.

export const ENGINE_VERSION = "1.0";

export const CONFIG = {
  // The three parts of the score (they add up to 100). Nutrition counts most, as in Yuka (60%),
  // EWG (about 70%) and Truthin. Ingredients are second, processing third (EWG's order).
  weights: { nutrition: 50, ingredients: 30, processing: 20 },

  // Inside the ingredients part: what the food is made of, and its additives, count equally.
  ingredientSplit: { quality: 0.5, additives: 0.5 },

  // Additive penalties out of 100 for the additives sub-score. Yuka-style risk levels.
  additivePenalty: { high: 40, moderate: 15, low: 5, none: 0, unknown: 3 },

  // Ingredient quality: start at 60 (neutral), then add weight x estimated share for each ingredient.
  // A product that is 100% whole grain gains +60; 100% sugar loses 80.
  qualityBase: 60,
  qualityWeights: {
    whole_grain: 60, legume: 60, tuber: 0, refined_grain: -30, flavour: 0, colour: 0, other: 0, nut_seed: 50, fruit_veg: 50, dairy: 15, culture: 0, spice: 0, cocoa: 0,
    water: 0, egg: 0, meat: 0, good_oil: 0, protein_isolate: -10, salt: -20, refined_oil: -15, palm: -40,
    veg_fat: -30, refined_starch: -40, refined_flour: -50, interesterified: -60, sugar: -80, hydrogenated: -150,
  },
  cultureBonus: 5,

  // Processing (NOVA groups). Group 4 loses 5 more points for each extra ultra-processed marker.
  processing: { nova1: 100, nova2: 80, nova3: 60, nova4: 40, nova4PerMarker: 5, nova4Floor: 10, unknown: 50 },

  // Caps: the score can never go above these.
  caps: {
    highRiskAdditive: 49, // Yuka: one "at risk" additive caps the product at 49/100
    transFat: 39, // trans fat above 0.5 g per 100 g, or partially hydrogenated oil
    fssaiTwoOrMore: 59, // high in two or more of sugar, fat and salt (FSSAI's phase-I rule)
    aboveNutrition: 20, // EWG: nutrition anchors the score. We let the other parts lift it by at most 20.
  },

  // Small nutrition adjustments Nutri-Score doesn't make.
  transFat: { threshold: 0.2, base: 10, perGram: 10, max: 30, capAbove: 0.5 },
  carbFibre: { minCarbs: 30, goodRatio: 10, badRatio: 25, bonus: 5, penalty: 5 },
  // Added sugar as a share of energy (ICMR-NIN 2024 sets about 5% for solid foods and 10% for drinks).
  // Nutri-Score stops counting sugar at 51 g, so very sugary foods get these extra penalties.
  addedSugarTiers: [[50, 15], [25, 10], [10, 5]],

  // FSSAI's proposed front-of-pack thresholds (Aug 2026 affidavit, from ICMR-NIN's 2024 guidelines),
  // per 100 g of solid food or per 100 ml of drink. Not final: the Supreme Court asked FSSAI (26 Nov 2026)
  // to base them on total sugar and saturated fat instead.
  fssai: {
    solid: { addedSugar: 3, addedFat: 4.2, saltMg: 625, energyKcal: 250 },
    liquid: { addedSugar: 2, addedFat: 1.5, saltMg: 175, energyKcal: 70 },
  },

  // Verdict bands.
  bands: [
    { min: 80, key: "excellent", label: "Excellent" },
    { min: 65, key: "good", label: "Good" },
    { min: 50, key: "okay", label: "Okay" },
    { min: 30, key: "poor", label: "Poor" },
    { min: 0, key: "avoid", label: "Avoid" },
  ],
};
