// Draws a shareable result card (1080 x 1350 PNG) for WhatsApp and the like.

const COLORS = { excellent: "#15803D", good: "#65A30D", okay: "#CA8A04", poor: "#EA580C", avoid: "#DC2626" };

function wrapText(ctx, text, x, y, maxW, lineH, maxLines) {
  const words = String(text).split(/\s+/);
  let line = "";
  let lines = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + " " + words[i] : words[i];
    if (ctx.measureText(test).width > maxW && line) {
      lines++;
      if (lines >= maxLines) {
        ctx.fillText(line.replace(/\s*\S*$/, "") + "…", x, y);
        return y + lineH;
      }
      ctx.fillText(line, x, y);
      y += lineH;
      line = words[i];
    } else line = test;
  }
  if (line) {
    ctx.fillText(line, x, y);
    y += lineH;
  }
  return y;
}

export async function shareCard(p, a) {
  try {
    await document.fonts.ready;
  } catch (e) {
    /* ignore */
  }
  const W = 1080;
  const H = 1350;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  const col = COLORS[a.verdictKey] || "#0F766E";
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#ECFDF5");
  g.addColorStop(1, "#E0F2FE");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  roundRect(ctx, 60, 60, W - 120, H - 120, 56);
  ctx.fill();

  ctx.fillStyle = "#0F766E";
  ctx.font = "700 40px 'Space Grotesk', sans-serif";
  ctx.fillText("Barcode", 110, 150);
  ctx.fillStyle = "#475569";
  ctx.font = "500 30px Inter, sans-serif";
  ctx.fillText("Packaged food score", 300, 150);

  ctx.fillStyle = "#0F172A";
  ctx.font = "700 56px 'Space Grotesk', sans-serif";
  let y = wrapText(ctx, p.name || "Unnamed product", 110, 250, W - 220, 66, 2);
  ctx.fillStyle = "#475569";
  ctx.font = "500 32px Inter, sans-serif";
  if (p.brand) y = wrapText(ctx, p.brand, 110, y + 6, W - 220, 40, 1);

  // Ring
  const cx = W / 2;
  const cy = y + 200;
  const r = 150;
  ctx.lineWidth = 34;
  ctx.strokeStyle = "rgba(15,23,42,0.08)";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = col;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * a.score) / 100);
  ctx.stroke();
  ctx.fillStyle = "#0F172A";
  ctx.textAlign = "center";
  ctx.font = "700 120px 'Space Grotesk', sans-serif";
  ctx.fillText(String(a.score), cx, cy + 40);
  ctx.font = "500 30px Inter, sans-serif";
  ctx.fillStyle = "#475569";
  ctx.fillText("out of 100", cx, cy + 90);
  ctx.fillStyle = col;
  ctx.font = "700 64px 'Space Grotesk', sans-serif";
  ctx.fillText(a.verdict, cx, cy + r + 100);
  ctx.textAlign = "left";

  y = cy + r + 170;
  ctx.font = "600 34px Inter, sans-serif";
  for (const rs of a.top.bad.slice(0, 3)) {
    ctx.fillStyle = "#DC2626";
    ctx.beginPath();
    ctx.arc(125, y - 11, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0F172A";
    y = wrapText(ctx, rs.text, 150, y, W - 270, 42, 1) + 10;
  }
  if (a.warnings.length) {
    ctx.fillStyle = "#B91C1C";
    ctx.font = "700 32px Inter, sans-serif";
    ctx.fillText("FSSAI: " + a.warnings.map((w) => w.label).join(" · "), 110, y + 20);
    y += 60;
  }
  ctx.fillStyle = "#64748B";
  ctx.font = "500 26px Inter, sans-serif";
  ctx.fillText(`Per ${a.per} · Nutri-Score ${a.parts.nutrition.grade} · NOVA ${a.parts.processing.nova ?? "?"} · not medical advice`, 110, H - 110);
  return c.toDataURL("image/png");
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
