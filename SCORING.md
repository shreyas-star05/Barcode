# How Barcode scores a food

Every product gets a score out of 100 from three parts. A few hard limits can cap it.
The same product always gets the same score; your profile (goals, allergies, diet) only adds flags.
All the numbers below live in one file: `app/src/main/assets/www/js/engine/config.js`.

| Score | Verdict |
|---|---|
| 80–100 | Excellent |
| 65–79 | Good |
| 50–64 | Okay |
| 30–49 | Poor |
| 0–29 | Avoid |

## The three parts

| Part | Weight | What it looks at |
|---|---|---|
| Nutrition | 50% | Nutri-Score 2023 points, plus trans fat, added sugar and the carb-to-fibre ratio |
| Ingredients | 30% | What the food is made of (half) and its additives (half) |
| Processing | 20% | NOVA group: how processed it is |

Why this split: Yuka puts nutrition at 60% and additives at 30%; EWG's Food Scores weigh nutrition
most, then ingredient concerns, then processing; Truthin also combines nutrition, ingredients and
processing. Barcode gives ingredients more room than Yuka because Indian packs often hide refined
flour, palm oil and sugar behind healthy-sounding names.

### Nutrition (50%)

1. **Nutri-Score 2023** (the algorithm used on packs in France and other EU countries), with its
   separate rules for foods, drinks, oils/ghee/nuts/seeds, cheese and red meat. Points against:
   energy, sugars, saturated fat, salt (and sweeteners in drinks). Points for: fibre, protein, and
   fruit, vegetables and legumes. Thresholds are taken from Open Food Facts' implementation.
2. The grade becomes 0–100: A 80–100, B 70–79, C 50–69, D 25–49, E 0–24 (drinks use their own curve;
   plain water is 100).
3. Extra adjustments Nutri-Score leaves out:
   - **Trans fat** over 0.2 g per 100 g: minus 10, plus 10 per gram, up to minus 30.
   - **Added sugar** as a share of calories (ICMR-NIN 2024 advises about 5% for foods, 10% for drinks):
     over 10% minus 5, over 25% minus 10, over 50% minus 15. Nutri-Score stops counting sugar at 51 g,
     so very sugary foods would otherwise look better than they are.
   - **Carbs to fibre** (Harvard's 10:1 rule, foods with 30 g+ carbs): 10:1 or better plus 5; worse than
     25:1 minus 5.

### Ingredients (30%)

**What it's made of (half).** Each ingredient's share is estimated from its place in the list
(FSSAI requires heaviest first; declared percentages are used as given). The sub-score starts at 60,
then each ingredient adds its weight times its share:

| Ingredient | Weight per 100% of the recipe |
|---|---|
| Whole grains, millets, legumes, pulses | +60 |
| Nuts and seeds | +50 |
| Fruit and vegetables | +50 |
| Milk, curd, paneer | +15 |
| Potato and other tubers | 0 |
| Protein isolates | −10 |
| Salt | −20 |
| Refined oils | −15 |
| Refined grains (white rice, semolina) | −30 |
| Vegetable fat, vanaspati-style blends | −30 |
| Palm oil | −40 |
| Refined starches (corn starch, maltodextrin) | −40 |
| Refined wheat flour (maida) | −50 |
| Interesterified fat | −60 |
| Sugars and syrups (sugar, jaggery, glucose, invert syrup, honey) | −80 |
| Hydrogenated fat | −150 |

Live cultures add 5. So 100% whole grain scores 100 here, and a biscuit that is mostly maida,
sugar and palm oil scores near 0.

**Additives (half).** Starts at 100, minus a penalty for each additive by risk level:
high 40, moderate 15, low 5, none 0, unknown 3. Risk levels come from EFSA opinions, IARC
classifications, FSSAI decisions and the Southampton study on food colours. Examples:

- High: nitrites and nitrates (249–252), BHA (320), aspartame (951, IARC 2B in 2023), titanium dioxide
  (171, banned in the EU in 2022), potassium bromate (924, banned by FSSAI in 2016), erythrosine (127).
- Moderate: the "Southampton six" colours (102, 104, 110, 122, 124, 129), caramel colours 150c/150d
  (4-MEI), benzoates, sulphites, added phosphates, glutamates (MSG), TBHQ, BHT, carrageenan,
  polysorbates, acesulfame K, sucralose, cyclamate.
- Low: most other flavour enhancers, artificial flavours, many emulsifiers.
- None: lecithin, citric acid, baking soda, vitamins, natural colours like curcumin.

The full list (732 additives) is generated from Open Food Facts' additive taxonomy plus these
curated risk levels: `ci/tools/build_additives.py`.

### Processing (20%)

NOVA groups, using Open Food Facts' rules (marker ingredients and additive classes):
group 1 (unprocessed) 100, group 2 (culinary ingredients like oil, ghee, sugar) 80, group 3
(processed) 60, group 4 (ultra-processed) 40, minus 5 for each extra ultra-processed marker, down
to 10. A 2024 BMJ umbrella review linked ultra-processed food to 32 health problems.

## Hard limits (caps)

The score can never be higher than:

| Rule | Cap |
|---|---|
| Contains a high-risk additive | 49 (Yuka's rule) |
| Trans fat over 0.5 g per 100 g, or hydrogenated fat without trans fat declared under 0.2 g | 39 |
| High in two or more of sugar, fat and salt by FSSAI's proposed limits | 59 |
| Nutrition anchors the score: the other parts can lift it by at most 20 points | nutrition + 20 |

## FSSAI warnings

FSSAI's proposed front-of-pack limits (August 2026, based on ICMR-NIN 2024), per 100 g of food /
100 ml of drink: added sugar 3 g / 2 g, added fat 4.2 g / 1.5 g, salt (as sodium) 625 mg / 175 mg.
They are shown as red "HIGH" hexagons. They are not final: on 26 November 2026 the Supreme Court
asked FSSAI to base them on total sugar, saturated fat and salt instead. When a pack doesn't
declare added sugar or added fat, they are estimated from the ingredient list.

## Claims check

Front-of-pack claims ("high protein", "no added sugar", "low fat", "no MSG", "multigrain"...)
are checked against FSSAI's Advertising and Claims Regulations 2018 and the product's own numbers
and ingredients. A claim can be marked as holding up, doubtful or false.

## Reasons and confidence

- Every score comes with the reasons that moved it most, each with its point impact, and a hint
  of what would raise it.
- Confidence (high, medium, low) drops when nutrients are missing, when the numbers don't add up
  (for example energy that doesn't match fat, carbs and protein, or sugars above carbs), or when a
  label photo's reading hasn't been checked. Low confidence shows the score as provisional.

## Your profile

Goals (weight loss, blood sugar, low salt, heart health, more protein, food for kids), allergies
(FSSAI's list plus sesame, mustard and sulphites) and diets (vegetarian, eggless, vegan, Jain)
add red, amber or green flags. They never change the score, so scores stay comparable.

This is not medical advice.
