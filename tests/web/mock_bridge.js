// A pretend Android side for browser tests: scanner, Open Food Facts, label photos, sharing.
(function () {
  const q = new URLSearchParams(location.search);
  const send = (type, data) => setTimeout(() => window.Barcode && window.Barcode.onNative(type, JSON.stringify(data)), 30);
  const OFF = {
    "8901234567893": { status: 1, product: { code: "8901234567893", product_name: "Classic Salted Potato Chips", brands: "Crunchy Co", quantity: "52 g",
      nutriments: { "energy-kcal_100g": 544, fat_100g: 34, "saturated-fat_100g": 15, "trans-fat_100g": 0.1, carbohydrates_100g: 52, sugars_100g: 1, proteins_100g: 6.6, fiber_100g: 3, salt_100g: 1.6 },
      ingredients_text_en: "Potato, Edible Vegetable Oil (Palmolein, Rice Bran Oil), Iodised Salt.", categories_tags: ["en:snacks", "en:chips-and-fries", "en:potato-crisps"], categories_hierarchy: ["en:snacks", "en:potato-crisps"], labels_tags: ["en:vegetarian"], completeness: 0.8 } },
    "8906000000006": { status: 1, product: { code: "8906000000006", product_name: "Mystery snack", brands: "NoData", nutriments: {}, ingredients_text: "" } },
  };
  const SEARCH = { products: [
    { code: "8907000000005", product_name: "Baked Ragi Chips", brands: "Healthy Bite", nutriments: { "energy-kcal_100g": 430, fat_100g: 14, "saturated-fat_100g": 3, carbohydrates_100g: 65, sugars_100g: 3, proteins_100g: 9, fiber_100g: 8, salt_100g: 1.2 }, ingredients_text_en: "Ragi Flour (55%), Rice Bran Oil, Salt, Spices.", categories_hierarchy: ["en:snacks", "en:potato-crisps"] },
    { code: "8907000000012", product_name: "Makhana Roasted Peri Peri", brands: "Lotus Pop", nutriments: { "energy-kcal_100g": 410, fat_100g: 12, "saturated-fat_100g": 2, carbohydrates_100g: 62, sugars_100g: 2, proteins_100g: 11, fiber_100g: 9, salt_100g: 1.0 }, ingredients_text_en: "Fox Nuts (Makhana) (85%), Rice Bran Oil, Salt, Spices.", categories_hierarchy: ["en:snacks", "en:potato-crisps"] },
  ] };
  function L(text, x0, x1, y) {
    const ws = text.split(" ");
    return { text, box: [x0, y, x1, y + 22], words: ws.map((w, i) => ({ text: w, box: [x0 + ((x1 - x0) * i) / ws.length, y, x0 + ((x1 - x0) * (i + 1)) / ws.length, y + 22] })) };
  }
  function nutritionOcr() {
    const rows = [["Energy (kcal)", "486"], ["Protein (g)", "6.1"], ["Carbohydrate (g)", "68.4"], ["Total Sugars (g)", "30.2"], ["Added Sugars (g)", "28.0"], ["Total Fat (g)", "21.0"], ["Saturated Fat (g)", "10.2"], ["Trans Fat (g)", "0.1"], ["Sodium (mg)", "310"]];
    const blocks = [{ text: "", lines: [L("Nutritional Information", 20, 300, 10), L("Per 100 g", 380, 470, 10)] }];
    rows.forEach(([a, b], i) => {
      blocks.push({ lines: [L(a, 20, 300, 50 + i * 40)] });
      blocks.push({ lines: [L(b, 400, 450, 52 + i * 40)] });
    });
    return { text: rows.map((r) => r.join(" ")).join("\n") + "\nIngredients: Refined Wheat Flour (Maida), Sugar, Palm Oil, Cocoa Solids (5%), Invert Syrup, Emulsifier (471), Raising Agent (500(ii)), Salt, Artificial Flavouring Substances (Vanilla). Contains wheat, milk.\nHIGH IN FIBRE • NO ADDED PRESERVATIVES", blocks };
  }
  window.BarcodeNative = {
    ready() {
      return JSON.stringify({ inApp: true, version: "test", night: q.get("theme") === "dark", insetTop: 24, insetBottom: 16, claudeApp: true,
        demo: q.has("demo"), reset: q.has("reset"), screen: q.get("screen") || undefined, code: q.get("code") || undefined, open: q.get("open") || undefined, scrollTo: q.get("scroll") || undefined, action: q.get("action") || undefined, lite: q.has("lite") });
    },
    scanBarcode(id) { send("scan", { reqId: id, ok: true, code: q.get("scan") || "8901234567893", format: "EAN_13" }); },
    fetchText(id, url) {
      console.log("FETCH " + url);
      const m = url.match(/product\/(\d+)\.json/);
      if (m) {
        const j = OFF[m[1]] || { status: 0 };
        send("http", { reqId: id, ok: true, status: 200, body: JSON.stringify(j) });
      } else if (/\/search\?/.test(url)) send("http", { reqId: id, ok: true, status: 200, body: JSON.stringify(SEARCH) });
      else send("http", { reqId: id, ok: false, status: 0, error: "offline" });
    },
    captureText(id, source, engines) {
      const ocr = nutritionOcr();
      const results = [{ engine: "mlkit", ok: true, ms: 412, ocr }];
      if (engines === "both" || engines === "mirage") results.push({ engine: "mirage", ok: true, ms: 96, json: { text: ocr.blocks.flatMap((b) => b.lines).map((l) => ({ text: l.text, bbox: l.box })) } });
      if (engines === "mirage") results.shift();
      send("capture", { reqId: id, ok: true, w: 900, h: 500, preview: null, results });
    },
    mirageStatus() { return JSON.stringify({ supported: true, installed: q.has("mirage"), sizeMB: 22 }); },
    mirageDownload(id) { send("mirage", { reqId: id, ok: true }); },
    mirageRemove() { return true; },
    shareText(text, target) { console.log("SHARE_TEXT " + target + " " + text.length); return "claude"; },
    shareImage(dataUrl, text) { console.log("SHARE_IMAGE " + dataUrl.length); return "ok"; },
    openUrl(u) { console.log("OPEN " + u); return true; },
    haptic() {},
    log(m) { console.log("NATIVE_LOG " + m); },
  };
})();
