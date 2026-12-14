// Typical Indian packaged foods, with label values rounded from common packs (per 100 g or 100 ml).
// They test that the score ranks foods sensibly; they are not official values for any brand.

export const PRODUCTS = {
  oats: {
    name: "Rolled oats", unit: "g",
    n: { energyKcal: 389, protein: 13, carbs: 66, sugars: 1, fat: 7, satFat: 1.2, fibre: 10, sodiumMg: 2 },
    ingredientsText: "Ingredients: Rolled Oats (100%).",
  },
  curd: {
    name: "Dahi (curd)", unit: "g",
    n: { energyKcal: 60, protein: 3.2, carbs: 4.5, sugars: 4.5, fat: 3.1, satFat: 2.0, sodiumMg: 50 },
    ingredientsText: "Ingredients: Pasteurised Toned Milk, Lactic Culture.",
  },
  milk: {
    name: "Toned milk", unit: "ml", kind: "drink",
    n: { energyKcal: 58, protein: 3.1, carbs: 4.7, sugars: 4.7, fat: 3.0, satFat: 1.9, sodiumMg: 45 },
    ingredientsText: "Ingredients: Toned Milk.",
  },
  peanutButter: {
    name: "Peanut butter crunchy", unit: "g",
    n: { energyKcal: 600, protein: 25, carbs: 20, sugars: 6, addedSugars: 4, fat: 50, satFat: 10, fibre: 6, sodiumMg: 400 },
    ingredientsText: "Ingredients: Roasted Peanuts (90%), Sugar, Hydrogenated Vegetable Oil, Salt.",
  },
  peanutsPlain: {
    name: "Roasted peanuts", unit: "g",
    n: { energyKcal: 585, protein: 26, carbs: 16, sugars: 4, fat: 49, satFat: 7, transFat: 0, fibre: 8, sodiumMg: 5 },
    ingredientsText: "Ingredients: Peanuts.",
  },
  bhujia: {
    name: "Aloo bhujia", unit: "g",
    n: { energyKcal: 578, protein: 9.6, carbs: 39, sugars: 1.6, addedSugars: 0, fat: 42, satFat: 19, transFat: 0.1, fibre: 4, sodiumMg: 1100 },
    ingredientsText: "Ingredients: Gram Pulse Flour (Besan) (37%), Edible Vegetable Oil (Cotton Seed, Corn & Palmolein Oil), Potato (16%), Moth Bean Flour, Salt, Spices & Condiments, Black Salt, Citric Acid (330).",
  },
  noodles: {
    name: "Masala instant noodles", unit: "g",
    n: { energyKcal: 427, protein: 8.6, carbs: 63.5, sugars: 2.6, addedSugars: 1, fat: 15.3, satFat: 7.5, transFat: 0.1, fibre: 2.6, sodiumMg: 1230 },
    ingredientsText: "Ingredients: Noodles: Refined Wheat Flour (Maida) (60%), Edible Vegetable Oil (Palmolein), Salt, Thickeners (508, 412), Acidity Regulators (501(i), 500(i)), Humectant (451(i)). Tastemaker: Mixed Spices (28.2%) [Onion Powder, Coriander, Chilli Powder, Garlic Powder, Cumin, Turmeric], Hydrolysed Groundnut Protein, Sugar, Salt, Flavour Enhancer (635), Thickener (508), Starch, Colour (150d), Edible Vegetable Oil (Palmolein), Acidity Regulator (330), Mineral (Calcium Carbonate). CONTAINS WHEAT, NUT. MAY CONTAIN MILK, MUSTARD, OATS AND SOY.",
  },
  glucoBiscuit: {
    name: "Glucose biscuits", unit: "g",
    n: { energyKcal: 451, protein: 7, carbs: 77, sugars: 25, addedSugars: 24, fat: 13, satFat: 6.4, transFat: 0.1, fibre: 1, sodiumMg: 260 },
    ingredientsText: "Ingredients: Wheat Flour (68%), Sugar, Edible Vegetable Oil (Palm), Invert Sugar Syrup, Leavening Agents [503(ii), 500(ii)], Milk Solids, Salt, Emulsifiers [322, 471], Dough Conditioner (223). Contains added flavours (natural and nature identical flavouring substances). Allergen information: Contains Wheat, Milk, Soy.",
  },
  chips: {
    name: "Potato chips masala", unit: "g",
    n: { energyKcal: 544, protein: 6.6, carbs: 52, sugars: 3, addedSugars: 2, fat: 34, satFat: 15, transFat: 0.1, fibre: 3, sodiumMg: 650 },
    ingredientsText: "Ingredients: Potato, Edible Vegetable Oil (Palmolein, Rice Bran Oil), Seasoning (Sugar, Salt, Spices & Condiments, Milk Solids, Flavour Enhancers (627, 631), Permitted Synthetic Food Colours (110, 102)).",
  },
  cola: {
    name: "Cola", unit: "ml", kind: "drink",
    n: { energyKcal: 44, protein: 0, carbs: 10.9, sugars: 10.9, addedSugars: 10.9, fat: 0, satFat: 0, sodiumMg: 10 },
    ingredientsText: "INGREDIENTS: Carbonated Water, Sugar, Acidity Regulator (338), Colour (150d), Caffeine, Natural Flavouring Substances.",
  },
  dietCola: {
    name: "Diet cola", unit: "ml", kind: "drink",
    n: { energyKcal: 0.4, protein: 0, carbs: 0, sugars: 0, fat: 0, satFat: 0, sodiumMg: 15 },
    ingredientsText: "Ingredients: Carbonated Water, Acidity Regulators (338, 331(iii)), Sweetener (951), Colour (150d), Natural Flavouring Substances, Preservative (211), Caffeine.",
  },
  sugar: {
    name: "Sugar", unit: "g",
    n: { energyKcal: 400, protein: 0, carbs: 100, sugars: 100, fat: 0, satFat: 0, sodiumMg: 0 },
    ingredientsText: "Ingredients: Sugar.",
  },
  ghee: {
    name: "Cow ghee", unit: "g", kind: "fat",
    n: { energyKcal: 897, protein: 0, carbs: 0, sugars: 0, fat: 99.7, satFat: 62, sodiumMg: 0 },
    ingredientsText: "Ingredients: Milk Fat.",
  },
  sunflowerOil: {
    name: "Refined sunflower oil", unit: "ml", kind: "fat",
    n: { energyKcal: 900, protein: 0, carbs: 0, sugars: 0, fat: 100, satFat: 11, transFat: 0.5, sodiumMg: 0 },
    ingredientsText: "Ingredients: Refined Sunflower Oil, Antioxidant (319).",
  },
  maltDrink: {
    name: "Malt chocolate health drink powder", unit: "g",
    n: { energyKcal: 386, protein: 7, carbs: 86, sugars: 49, addedSugars: 37, fat: 1.8, satFat: 0.9, fibre: 2, sodiumMg: 230 },
    ingredientsText: "Ingredients: Cereal Extract (40%), Sugar, Cocoa Solids, Milk Solids, Liquid Glucose, Emulsifiers (471, 322), Raising Agent (500(ii)), Colour (150c), Minerals, Vitamins, Salt. Contains added flavours (nature identical flavouring substances).",
  },
  water: {
    name: "Packaged drinking water", unit: "ml", kind: "water",
    n: { energyKcal: 0, protein: 0, carbs: 0, sugars: 0, fat: 0, satFat: 0, sodiumMg: 2 },
    ingredientsText: "Ingredients: Water, Minerals.",
  },
  atta: {
    name: "Whole wheat atta", unit: "g",
    n: { energyKcal: 341, protein: 12, carbs: 69, sugars: 1, fat: 1.7, satFat: 0.3, fibre: 11, sodiumMg: 3 },
    ingredientsText: "Ingredients: Whole Wheat Flour (Atta) (100%).",
  },
  proteinBar: {
    name: "Protein bar choco", unit: "g",
    n: { energyKcal: 390, protein: 20, carbs: 45, sugars: 12, addedSugars: 8, fat: 14, satFat: 6, fibre: 8, sodiumMg: 180 },
    ingredientsText: "Ingredients: Protein Blend (Whey Protein Concentrate, Soy Protein Isolate) (25%), Dates (18%), Almonds (12%), Oats (10%), Dark Chocolate (Sugar, Cocoa Solids, Cocoa Butter, Emulsifier (322)), Liquid Glucose, Fructooligosaccharides, Sweetener (965), Added Flavour (Natural Flavouring Substances). Contains: Milk, Soy, Almonds, Oats. May contain peanuts.",
    claimsText: "High Protein 20g Protein No Added Sugar",
  },
};
