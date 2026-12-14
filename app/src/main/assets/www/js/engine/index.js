// Barcode's scoring engine. Plain JavaScript modules, so the same code runs in the app and in tests.

export { analyze, inferKind, normalizeNutrition } from "./score.js";
export { parseIngredients, additiveInfo, categoryOf } from "./ingredients.js";
export { nutriScore } from "./nutriscore.js";
export { nova } from "./nova.js";
export { fssaiWarnings, checkClaims, detectClaims } from "./india.js";
export { personalFlags, GOALS, DIETS } from "./personal.js";
export { sanityChecks, confidence } from "./checks.js";
export { fromOff, offUsable, OFF_FIELDS, OFF_SEARCH_FIELDS, ingredientsFromIds } from "./off.js";
export { readNutrition, readIngredients, readClaims, readServing, readNutritionFromText, flattenOcr } from "./labelreader.js";
export { CONFIG, ENGINE_VERSION } from "./config.js";
export { ALLERGENS } from "./lexicon.js";
export { ADDITIVES } from "./data/additives.js";
