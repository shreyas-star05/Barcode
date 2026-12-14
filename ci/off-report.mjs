// Scores real products sold in India from Open Food Facts with the app's engine, and checks
// the engine against Open Food Facts' own Nutri-Score and NOVA where they have them.
// Runs in CI (node ci/off-report.mjs); writes ci-out/off/report.md and report.json.

import { mkdirSync, writeFileSync } from "node:fs";
import { analyze, fromOff, offUsable, OFF_FIELDS } from "../app/src/main/assets/www/js/engine/index.js";

const OFF = "https://world.openfoodfacts.org";
const UA = "Barcode-CI/1.0 (github.com/shreyas-star05/barcode)";
const OUT = "ci-out/off";
mkdirSync(OUT, { recursive: true });

const QUERIES = [
  ["Most scanned in India", "", 2],
  ["Biscuits", "en:biscuits", 1],
  ["Instant noodles", "en:instant-noodles", 1],
  ["Chips and crisps", "en:chips-and-fries", 1],
  ["Soft drinks", "en:sodas", 1],
  ["Breakfast cereals", "en:breakfast-cereals", 1],
  ["Chocolates", "en:chocolates", 1],
  ["Dairy", "en:dairies", 1],
  ["Juices", "en:fruit-juices", 1],
  ["Spreads", "en:spreads", 1],
  ["Sauces", "en:sauces", 1],
  ["Snacks", "en:salty-snacks", 1],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function search(cat, page) {
  const q = new URLSearchParams({ countries_tags: "en:india", fields: OFF_FIELDS, page_size: "50", page: String(page), sort_by: "unique_scans_n" });
  if (cat) q.set("categories_tags", cat);
  const url = `${OFF}/api/v2/search?${q}`;
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA } });
      if (r.ok) return (await r.json()).products || [];
      console.log(`HTTP ${r.status} for ${cat || "all"} p${page}`);
    } catch (e) {
      console.log(`fetch failed for ${cat || "all"}: ${e.message}`);
    }
    await sleep(10000 * (i + 1));
  }
  return [];
}

const seen = new Map();
const groups = {};
for (const [label, cat, pages] of QUERIES) {
  for (let page = 1; page <= pages; page++) {
    const products = await search(cat, page);
    console.log(`${label} page ${page}: ${products.length} products`);
    for (const p of products) {
      if (!p.code) continue;
      if (!seen.has(p.code)) seen.set(p.code, { raw: p, groups: new Set() });
      seen.get(p.code).groups.add(label);
      (groups[label] = groups[label] || new Set()).add(p.code);
    }
    await sleep(7000); // Open Food Facts allows 10 searches a minute
  }
}

const rows = [];
const errors = [];
for (const [code, { raw, groups: g }] of seen) {
  try {
    const prod = fromOff(raw);
    if (!offUsable(prod)) {
      rows.push({ code, name: prod.name, usable: false, groups: [...g] });
      continue;
    }
    const a = analyze(prod, null);
    rows.push({
      code,
      name: (prod.name || "").slice(0, 60),
      brand: (prod.brand || "").slice(0, 30),
      usable: true,
      groups: [...g],
      status: a.status,
      score: a.score,
      verdict: a.verdict,
      kind: a.kind,
      confidence: a.confidence?.level,
      ourGrade: a.parts?.nutrition?.grade,
      offGrade: (raw.nutriscore_grade || "").toUpperCase() || null,
      ourNova: a.parts?.processing?.nova || null,
      offNova: raw.nova_group || null,
      cap: a.capApplied ? a.capApplied.key : null,
      warnings: (a.warnings || []).map((w) => w.key),
      bad: (a.top?.bad || []).slice(0, 3).map((r) => r.text),
      good: (a.top?.good || []).slice(0, 2).map((r) => r.text),
      issues: (a.issues || []).map((i) => i.text),
      fixes: (a.issues || []).filter((i) => /Read as/.test(i.text)).map((i) => i.text),
      novaSource: a.parts?.processing?.source || null,
      ingredientsFrom: prod.ingredientsFrom,
      ingredients: (prod.ingredientsText || "").slice(0, 160),
    });
  } catch (e) {
    errors.push({ code, error: String(e && e.stack ? e.stack : e) });
  }
}

const scored = rows.filter((r) => r.usable && r.status === "ok");
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "n/a");
const gradeRows = scored.filter((r) => r.offGrade && /^[A-E]$/.test(r.offGrade));
const gradeSame = gradeRows.filter((r) => r.ourGrade === r.offGrade);
const gradeOff1 = gradeRows.filter((r) => Math.abs(r.ourGrade.charCodeAt(0) - r.offGrade.charCodeAt(0)) <= 1);
const novaRows = scored.filter((r) => r.offNova && r.ourNova);
const novaSame = novaRows.filter((r) => r.ourNova === r.offNova);
const bands = {};
for (const r of scored) bands[r.verdict] = (bands[r.verdict] || 0) + 1;
const median = (xs) => {
  const s = xs.slice().sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};

const md = [];
md.push(`# Barcode engine on real products sold in India`);
md.push(``);
md.push(`Products fetched: ${seen.size}. Enough nutrition data to score: ${scored.length}. Errors: ${errors.length}.`);
md.push(``);
md.push(`- Nutri-Score grade same as Open Food Facts: ${gradeSame.length}/${gradeRows.length} (${pct(gradeSame.length, gradeRows.length)}); within one grade: ${pct(gradeOff1.length, gradeRows.length)}`);
md.push(`- NOVA group same as Open Food Facts: ${novaSame.length}/${novaRows.length} (${pct(novaSame.length, novaRows.length)})`);
md.push(`- Verdicts: ${Object.entries(bands).map(([k, v]) => `${k} ${v}`).join(", ")}`);
md.push(`- Data slips fixed (unit errors): ${scored.filter((r) => r.fixes.length).length}; ingredient lists read from Open Food Facts' English ids: ${scored.filter((r) => r.ingredientsFrom === "ids").length}; not in English: ${scored.filter((r) => !["en", "ids"].includes(r.ingredientsFrom) && r.ingredients).length}`);
md.push(``);
md.push(`## Median score by group`);
md.push(`| Group | Products | Median |`);
md.push(`|---|---|---|`);
for (const [label] of QUERIES) {
  const xs = scored.filter((r) => r.groups.includes(label)).map((r) => r.score);
  md.push(`| ${label} | ${xs.length} | ${median(xs) ?? "-"} |`);
}
const line = (r) => `| ${r.score} ${r.verdict} | ${r.name} | ${r.brand} | ${r.ourGrade}/${r.offGrade || "-"} | ${r.ourNova || "-"}/${r.offNova || "-"} | ${r.cap || ""} | ${r.bad.join("; ")} |`;
const head = [`| Score | Product | Brand | NS ours/OFF | NOVA ours/OFF | Cap | Main reasons |`, `|---|---|---|---|---|---|---|`];
const byScore = scored.slice().sort((a, b) => b.score - a.score);
md.push(``, `## Highest 20`, ...head, ...byScore.slice(0, 20).map(line));
md.push(``, `## Lowest 20`, ...head, ...byScore.slice(-20).reverse().map(line));
md.push(``, `## Nutri-Score grade differs from Open Food Facts (up to 40)`, ...head, ...gradeRows.filter((r) => r.ourGrade !== r.offGrade).slice(0, 40).map(line));
md.push(``, `## NOVA differs from Open Food Facts (up to 40)`, ...head, ...novaRows.filter((r) => r.ourNova !== r.offNova).slice(0, 40).map(line));
md.push(``, `### Their ingredient lists`, ...novaRows.filter((r) => r.ourNova !== r.offNova).slice(0, 40).map((r) => `- ${r.name} (${r.ingredientsFrom}): ${r.ingredients || "(none)"}`));
md.push(``, `## Data slips fixed`, ...scored.filter((r) => r.fixes.length).map((r) => `- ${r.name}: ${r.fixes.join(" ")}`));
md.push(``, `## All scored products`, ...head, ...byScore.map(line));
if (errors.length) md.push(``, `## Errors`, ...errors.map((e) => `- ${e.code}: ${e.error.split("\n").slice(0, 3).join(" / ")}`));

writeFileSync(`${OUT}/report.md`, md.join("\n") + "\n");
writeFileSync(`${OUT}/report.json`, JSON.stringify({ rows, errors }, null, 1));
console.log(md.slice(0, 10).join("\n"));
if (errors.length) {
  console.log(`${errors.length} products made the engine fail`);
  process.exitCode = 1;
}
