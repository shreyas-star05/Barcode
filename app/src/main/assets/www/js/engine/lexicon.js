// What ingredients are, in Indian label language. Checked in order: the first match wins,
// so specific phrases ("whole wheat flour") come before general ones ("flour").

const W = (s) => new RegExp(`(?:^|[^a-z])(?:${s})(?:$|[^a-z])`);

/** Ingredient quality groups. See CONFIG.qualityWeights for what each one is worth. */
export const CATEGORY_RULES = [
  ["flavour", W("flavou?r(?:ing|ings|s)?|flavou?ring substances?|essence|aroma")],
  ["colour", W("colou?rs?|colou?ring")],
  ["nut_seed", W("peanut butter|almond butter|cashew butter|nut butter|groundnut butter")],
  ["cocoa", W("cocoa butter|cocoa mass|cocoa solids|cocoa powder|cocoa liquor")],
  ["dairy", W("butter ?milk|milk solids|milk powder|skimmed milk|toned milk")],
  ["hydrogenated", W("partially hydrogenated|hydrogenated|vanaspati|bakery shortening|shortening|margarine|dalda")],
  ["interesterified", W("interesterified|inter esterified")],
  ["sugar", W("palm sugar|palm jaggery|coconut sugar|date palm jaggery")],
  ["palm", W("palm ?olein|palmolein|palm kernel(?: oil| fat)?|palm (?:oil|fat|stearin)|palm")],
  ["veg_fat", W("cocoa butter equivalents?|cbe|vegetable fats?|non dairy creamer|whitener|creamer")],
  ["protein_isolate", W(
    "protein isolates?|protein concentrates?|isolated (?:soy|soya|pea|milk) protein|(?:soy|soya) protein|pea protein|" +
    "whey protein|milk proteins?|caseinates?|casein|hydroly[sz]ed (?:[a-z]+ )?proteins?|textured vegetable protein|" +
    "tvp|soya chunks|collagen|wheat gluten|vital wheat gluten|gluten")],
  ["good_oil", W(
    "cold pressed [a-z ]*oil|kachi ghani|kachchi ghani|extra virgin|virgin olive|olive oil|mustard oil|sarson oil|" +
    "groundnut oil|peanut oil|sesame oil|gingelly oil|til oil|coconut oil|almond oil|ghee|butter oil|butter")],
  ["refined_oil", W(
    "refined [a-z ]*oils?|edible vegetable oils?|vegetable oils?|sunflower oil|soy(?:a|bean)? oil|rice bran oil|" +
    "cottonseed oil|corn oil|canola oil|rapeseed oil|safflower oil|oils?")],
  ["sugar", W(
    "sugars?|sucrose|glucose|dextrose|fructose|maltose|lactose|invert|syrups?|jaggery|gur|khand|honey|molasses|treacle|" +
    "maltodextrin|malt extract|malt|caramel|fruit juice concentrate|juice concentrate|concentrated [a-z ]*juice|" +
    "agave|date paste|candy|condensed milk|icing|sweetener syrup|mishri|misri|bura")],
  ["whole_grain", W(
    "whole ?wheat|wholewheat|whole ?grains?|wholemeal|atta|chakki|dalia|daliya|broken wheat|oats?|oatmeal|oat bran|" +
    "wheat bran|bran|ragi|nachni|finger millet|jowar|sorghum|bajra|pearl millet|foxtail millet|foxtail|kangni|kodo|" +
    "kutki|little millet|barnyard millet|barnyard|sanwa|samak|proso|varagu|millets?|brown rice|red rice|black rice|" +
    "hand ?pounded rice|quinoa|barley|jau|buckwheat|kuttu|amaranth|rajgira|whole maize|makka atta|makki atta|" +
    "multigrain atta|whole moong|whole grain flour")],
  ["refined_flour", W(
    "maida|refined wheat flour|refined flour|all purpose flour|white flour|plain flour|wheat flour")],
  ["refined_grain", W(
    "semolina|sooji|suji|rava|rawa|rice flour|rice flakes|poha|puffed rice|murmura|kurmura|rice|corn grits|" +
    "corn flakes|cornflakes|maize grits|vermicelli|noodles|pasta|bread crumbs|breadcrumbs")],
  ["refined_starch", W(
    "starch|corn ?starch|maize starch|cornflour|corn flour|tapioca|sago|sabudana|arrowroot|potato starch|" +
    "modified starch|dextrin")],
  ["cocoa", W("cocoa|cacao|chocolate|coffee|chicory|tea")],
  ["salt", W("salt|iodi[sz]ed salt|rock salt|sendha namak|black salt|kala namak|sea salt|edible common salt|sodium chloride")],
  ["legume", W(
    "chana|chick ?peas?|bengal gram|besan|gram flour|gram dal|moong|mung|green gram|masoor|lentils?|urad|black gram|" +
    "rajma|kidney beans?|soy ?beans?|soya ?beans?|soy flour|soya flour|green peas|peas|matar|cowpeas?|lobia|" +
    "horse gram|kulthi|toor|arhar|tur dal|pigeon peas?|moth|matki|sattu|roasted gram|dal|daal|dhal|pulses?|legumes?|" +
    "edamame|tofu|beans?")],
  ["nut_seed", W(
    "almonds?|badam|cashews?|cashew nuts?|kaju|walnuts?|akhrot|pistachios?|pista|peanuts?|groundnuts?|moongphali|" +
    "hazelnuts?|macadamia|pecans?|brazil nuts?|pine nuts?|chilgoza|nuts|flax ?seeds?|alsi|linseeds?|chia|" +
    "pumpkin seeds?|sunflower seeds?|sesame|til|watermelon seeds?|melon seeds?|magaz|makhana|fox ?nuts?|" +
    "lotus seeds?|seeds|nut butter|peanut butter|almond butter")],
  ["tuber", W("potato(?:es)?|sweet potato(?:es)?|yam|arbi|colocasia|cassava")],
  ["fruit_veg", W(
    "fruits?|vegetables?|veggies|mango|aam|banana|apple|orange|strawberr(?:y|ies)|pineapple|guava|papaya|grapes?|" +
    "raisins?|kishmish|dates|khajur|figs?|anjeer|apricots?|berr(?:y|ies)|cranberr(?:y|ies)|blueberr(?:y|ies)|" +
    "pomegranate|anar|lemon|lime|amla|gooseberry|litchi|lychee|jamun|kokum|tamarind|imli|coconut|watermelon|" +
    "muskmelon|kiwi|peach|pear|plum|cherr(?:y|ies)|tomato(?:es)?|onions?|garlic|carrots?|spinach|" +
    "palak|beetroot|cabbage|cauliflower|capsicum|bell pepper|okra|bhindi|pumpkin|bottle gourd|lauki|cucumber|" +
    "sweet corn|corn kernels|mushrooms?|broccoli|methi leaves|fenugreek leaves|coriander leaves|drumstick|moringa|" +
    "jackfruit|beans|radish|mooli|turnip|pulp|puree|juice")],
  ["culture", W(
    "probiotics?|lactobacillus|bifidobacterium|bifidus|live cultures?|active cultures?|starter cultures?|cultures?|" +
    "streptococcus thermophilus")],
  ["dairy", W(
    "milk|toned milk|skimmed milk|skim milk|milk powder|milk solids|curd|dahi|yogh?urt|paneer|cottage cheese|cheese|" +
    "cream|buttermilk|chaas|khoa|khoya|mawa|lassi|whey|chhena|chenna")],
  ["spice", W(
    "spices?|masala|condiments?|chill(?:i|y|ies)|chili|pepper|turmeric|haldi|cumin|jeera|coriander|dhania|cardamom|" +
    "elaichi|clove|cinnamon|nutmeg|mace|fenugreek|methi|ajwain|carom|asafoetida|hing|fennel|saunf|aniseed|" +
    "mustard seeds?|mustard|rai|curry leaves|mint|pudina|basil|tulsi|oregano|thyme|rosemary|herbs?|amchur|" +
    "mango powder|ginger|sonth|saffron|kesar|vanilla|bay leaf|tej patta|star anise|kalonji|nigella|poppy seeds?|khus khus")],
  ["water", W("water|aqua")],
  ["egg", W("eggs?|egg powder|egg white|egg yolk|albumen")],
  ["meat", W(
    "chicken|mutton|lamb|goat|meat|beef|pork|ham|bacon|fish|tuna|salmon|sardines?|anchov(?:y|ies)|prawns?|shrimps?|" +
    "crab|lobster|squid|gelatine?|lard|tallow|animal fat")],
  // Last resort: an unnamed flour is usually refined.
  ["refined_flour", W("flours?")],
];

/** Groups used for Nutri-Score's "fruit, vegetables and legumes" estimate (potatoes and starches excluded). */
export const FVL_CATEGORIES = new Set(["fruit_veg", "legume"]);
export const NOT_FVL = W("potato(?:es)?|juice|coconut|pulp powder");

// ---- NOVA (processing) markers, from Open Food Facts' NOVA rules plus Indian label words ----
export const NOVA4_INGREDIENTS = W(
  "flavou?r(?:ing|ings|s)?|flavouring substances?|essence|casein|caseinates?|gluten|lactose|whey|" +
  "hydrogenated|vanaspati|shortening|margarine|interesterified|hydroly[sz]ed|maltodextrin|invert|high fructose|" +
  "glucose syrup|liquid glucose|glucose|dextrose|milk proteins?|whey proteins?|wheat protein|protein isolates?|" +
  "protein concentrates?|isolated [a-z]+ protein|soy protein|soya protein|textured vegetable protein|lecithin|" +
  "modified starch|cocoa butter equivalents?|non dairy creamer|creamer|sweeteners?|colou?rs?|emulsifiers?|" +
  "stabili[sz]ers?|thickeners?|gelling agents?|glazing agents?|humectants?|firming agents?|sequestrants?|" +
  "anti ?foaming agents?|bulking agents?|carbonating agents?|flavou?r enhancers?|polydextrose|" +
  // Industrial sugars, fibres and protein extracts (NOVA's "substances of no or rare culinary use")
  "fructose|fruit juice concentrates?|oligofructose|inulin|resistant dextrin|citrus fib(?:re|er)s?|" +
  "(?:pea|peanut|groundnut|rice|almond|potato|egg white) proteins?");
export const NOVA3_INGREDIENTS = W(
  "salt|sugar|jaggery|honey|vegetable oils?|edible vegetable oils?|refined [a-z ]*oils?|oils?|butter|ghee|" +
  "vegetable fats?|starch|preservatives?|anti ?caking agents?|baking powder|vinegar|raising agents?|leavening");
export const NOVA4_ADDITIVE_CLASSES = new Set([
  "colour", "emulsifier", "flavour-enhancer", "sweetener", "thickener", "gelling-agent", "glazing-agent",
  "humectant", "firming-agent", "sequestrant", "anti-foaming-agent", "bulking-agent", "carbonating-agent",
  "colour-stabiliser", "stabiliser", "flavour",
]);
export const NOVA3_ADDITIVES = new Set(["202", "220", "249", "250", "251", "252", "334", "500", "500i", "500ii",
  "503", "503i", "503ii"]);
/** Single ingredients that are culinary ingredients (NOVA 2) when sold on their own. */
export const NOVA2_SINGLE = W(
  "salt|sugar|jaggery|gur|honey|ghee|butter|oils?|vinegar|starch|cornflour|corn flour|sago|sabudana|vanaspati|" +
  "milk fat|butterfat|butter oil|cream");

// ---- Allergens: FSSAI's list (Labelling and Display Regulations, 2020) plus sesame and mustard ----
export const ALLERGENS = {
  gluten: { label: "Gluten", re: W(
    "wheat|maida|atta|sooji|suji|rava|semolina|barley|jau|rye|oats?|malt|spelt|triticale|gluten|dalia|daliya|seitan|" +
    "bread crumbs|breadcrumbs|vermicelli|noodles|pasta") },
  milk: { label: "Milk", re: W(
    "milk|curd|dahi|yogh?urt|paneer|cheese|cream|butter|ghee|whey|casein|caseinates?|lactose|khoa|khoya|mawa|" +
    "buttermilk|lassi|chhena|lactalbumin|milk solids") },
  egg: { label: "Egg", re: W("eggs?|albumen|egg powder|mayonnaise|lysozyme") },
  peanut: { label: "Peanut", re: W("peanuts?|groundnuts?|moongphali") },
  tree_nut: { label: "Tree nuts", re: W(
    "almonds?|badam|cashews?|kaju|walnuts?|akhrot|pistachios?|pista|hazelnuts?|pecans?|macadamia|brazil nuts?|" +
    "pine nuts?|chilgoza|tree nuts?|nuts?") },
  soy: { label: "Soy", re: W("soy|soya|soybeans?|soyabeans?|tofu|edamame") },
  sesame: { label: "Sesame", re: W("sesame|til|gingelly") },
  mustard: { label: "Mustard", re: W("mustard|sarson|rai") },
  fish: { label: "Fish", re: W("fish|tuna|salmon|sardines?|anchov(?:y|ies)|fish sauce") },
  crustacean: { label: "Shellfish", re: W("prawns?|shrimps?|crabs?|lobsters?|crustaceans?") },
  sulphite: { label: "Sulphites", re: W("sulphites?|sulfites?|sulphur dioxide|metabisulphite|metabisulfite") },
};
export const SULPHITE_CODES = new Set(["220", "221", "222", "223", "224", "225", "226", "227", "228"]);

// ---- Diet ----
export const NON_VEG = W(
  "chicken|mutton|lamb|goat|meat|beef|pork|ham|bacon|fish|tuna|salmon|sardines?|anchov(?:y|ies)|prawns?|shrimps?|" +
  "crab|lobster|squid|gelatine?|lard|tallow|animal fat|animal rennet|isinglass|eggs?|egg powder|egg white|egg yolk|" +
  "albumen|carmine|cochineal");
export const NOT_VEGAN = W(
  "milk|curd|dahi|yogh?urt|paneer|cheese|cream|butter|ghee|whey|casein|caseinates?|lactose|khoa|khoya|mawa|" +
  "buttermilk|lassi|chhena|honey|beeswax|milk solids");
export const NOT_JAIN = W(
  "onions?|garlic|potato(?:es)?|carrots?|beetroot|radish|mooli|turnip|ginger|sweet potato|yam|arbi|colocasia|" +
  "mushrooms?|honey|leek|shallots?|spring onion|onion powder|garlic powder|dehydrated onion");

// ---- Front-of-pack claims ----
export const CLAIM_PATTERNS = [
  ["high_protein", /\b(high|rich in|loaded with|packed with|power of)\s+protein|protein[- ]rich|high[- ]protein|\d+\s*g\s+protein\b/i],
  ["source_protein", /\b(source of|good source of|with added|contains)\s+protein/i],
  ["high_fibre", /\b(high|rich in|loaded with|packed with)\s+fib(re|er)|fib(re|er)[- ]rich|high[- ]fib(re|er)/i],
  ["source_fibre", /\b(source of|good source of|with)\s+(dietary )?fib(re|er)/i],
  ["no_added_sugar", /\bno\s+added\s+sugars?\b|\bwithout added sugar|\bzero added sugar/i],
  ["sugar_free", /\bsugar[- ]?free\b|\bzero sugar\b|\b0\s*g?\s*sugar\b|\bno sugar\b/i],
  ["low_sugar", /\blow (in )?sugar\b|\bless sugar\b|\breduced sugar\b/i],
  ["low_fat", /\blow[- ]fat\b|\blow in fat\b|\blite\b|\blight\b/i],
  ["fat_free", /\bfat[- ]free\b|\bzero fat\b|\b0\s*%?\s*fat\b/i],
  ["trans_fat_free", /\b(zero|0\s*g?|no)\s*trans[- ]?fat|\btrans[- ]?fat[- ]free/i],
  ["low_sodium", /\blow (sodium|salt)\b|\bless salt\b|\breduced (sodium|salt)\b/i],
  ["no_preservatives", /\bno (added |artificial )?preservatives?\b|\bpreservative[- ]free\b|\bzero preservatives?\b/i],
  ["no_artificial_colours", /\bno (added |artificial |synthetic )?colou?rs?\b|\bno artificial colou?rs?\b/i],
  ["no_msg", /\bno (added )?msg\b|\bmsg[- ]free\b|\bno ajinomoto\b/i],
  ["multigrain", /\bmulti[- ]?grain\b/i],
  ["whole_grain", /\bwhole[- ]?(grain|wheat)\b|\bmade with whole\b/i],
  ["baked", /\bbaked,? not fried\b|\bnot fried\b|\bbaked\b/i],
  ["real_fruit", /\breal fruits?\b|\bmade with (real )?fruits?\b|\bfruit pieces\b/i],
  ["natural", /\b(100\s*%\s*)?natural\b|\ball natural\b/i],
  ["millet", /\bmillets?\b|\bragi\b|\bjowar\b|\bbajra\b/i],
  ["jaggery", /\bjaggery\b|\bgur\b/i],
  ["gluten_free", /\bgluten[- ]free\b/i],
  ["low_calorie", /\blow[- ]cal(orie)?s?\b|(?<!(?:kcal|calorie|calories|balanced|daily|healthy|your|the|a|varied|normal|total)\s)\bdiet\b(?!\s*(?:of|for|and|is|must|should|plan))|\bguilt[- ]free\b/i],
  ["healthy", /\bhealthy\b|\bhealthier\b|\bgoodness\b|\bnutritious\b/i],
  ["no_maida", /\bno maida\b|\bmaida[- ]free\b|\bzero maida\b/i],
  ["no_palm_oil", /\bno palm oil\b|\bpalm oil[- ]free\b/i],
];
