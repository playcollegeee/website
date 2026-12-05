// 白板存成圖片（2026-12-06，白板第 3 批）：在瀏覽器用 Canvas 把分區框、箭頭、便利貼、塗鴉畫成 PNG，不加套件。
// 只在瀏覽器使用（用到 document）。畫的順序和畫面一樣：分區框 → 箭頭 → 便利貼與塗鴉（依 z 疊）。
import { BOARD_COLORS, edgePoint, inkHex, inkPath, type BoardItem } from "@/lib/board";

const PAD = 60; // 圖片四周留白
const MAX_SIDE = 6000; // 太大時縮小，避免手機瀏覽器畫不出來
const bgOf = (c: string) => BOARD_COLORS.find((x) => x.value === c)?.bg ?? BOARD_COLORS[0].bg;
const lineOf = (c: string) => BOARD_COLORS.find((x) => x.value === c)?.line ?? BOARD_COLORS[0].line;

// 中英文混排的換行：一個字一個字量寬度，英文單字盡量不拆開
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    const tokens = para.match(/[A-Za-z0-9@#&_.:/?=%+-]+|\s+|./gu) ?? [""];
    for (const t of tokens) {
      if (ctx.measureText(line + t).width <= maxW || !line) {
        if (ctx.measureText(t).width > maxW) {
          // 很長的英文（網址）：逐字拆
          for (const ch of t) {
            if (ctx.measureText(line + ch).width > maxW && line) { lines.push(line); line = ""; }
            line += ch;
          }
        } else line += t;
      } else {
        lines.push(line.trimEnd());
        line = t.trimStart();
      }
    }
    lines.push(line);
  }
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function boardToPng(all: BoardItem[], title: string): Promise<Blob> {
  const items = all.filter((i) => !(i as { deleted?: boolean }).deleted);
  const boxes = items.filter((i) => i.kind !== "arrow");
  if (!boxes.length) throw new Error("白板上還沒有東西");
  const minX = Math.min(...boxes.map((i) => i.x)) - PAD, minY = Math.min(...boxes.map((i) => i.y)) - PAD - 50;
  const maxX = Math.max(...boxes.map((i) => i.x + i.w)) + PAD, maxY = Math.max(...boxes.map((i) => i.y + i.h)) + PAD;
  const w = maxX - minX, h = maxY - minY;
  const scale = Math.min(2, MAX_SIDE / Math.max(w, h)); // 一般用 2 倍畫，字比較清楚
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("瀏覽器不支援畫圖");
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  await document.fonts?.ready;
  ctx.scale(scale, scale);
  ctx.translate(-minX, -minY);

  // 底色與標題
  ctx.fillStyle = "#FDFBF2";
  ctx.fillRect(minX, minY, w, h);
  ctx.fillStyle = "#555";
  ctx.font = `700 22px ${font}`;
  ctx.textBaseline = "top";
  ctx.fillText(`${title}・${new Date().toLocaleDateString("zh-TW")}`, minX + PAD / 2, minY + 18);

  const byZ = (a: BoardItem, b: BoardItem) => a.z - b.z || a.rev - b.rev;
  // 分區框
  for (const s of items.filter((i) => i.kind === "section").sort(byZ)) {
    roundRect(ctx, s.x, s.y, s.w, s.h, 18);
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.fill();
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#B9B09C";
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#333";
    ctx.font = `700 20px ${font}`;
    ctx.fillText(wrap(ctx, s.text || "（未命名分區）", s.w - 28)[0], s.x + 14, s.y + 14);
  }
  // 箭頭
  const byId = new Map(items.map((i) => [i.id, i]));
  ctx.strokeStyle = "#7A7364";
  ctx.fillStyle = "#7A7364";
  ctx.lineWidth = 2.5;
  for (const a of items.filter((i) => i.kind === "arrow")) {
    const A = byId.get(a.from_id ?? ""), B = byId.get(a.to_id ?? "");
    if (!A || !B) continue;
    const p1 = edgePoint(A, B.x + B.w / 2, B.y + B.h / 2), p2 = edgePoint(B, A.x + A.w / 2, A.y + A.h / 2);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    ctx.beginPath();
    ctx.moveTo(p2.x, p2.y);
    ctx.lineTo(p2.x - 14 * Math.cos(ang - 0.4), p2.y - 14 * Math.sin(ang - 0.4));
    ctx.lineTo(p2.x - 14 * Math.cos(ang + 0.4), p2.y - 14 * Math.sin(ang + 0.4));
    ctx.closePath();
    ctx.fill();
  }
  // 便利貼與塗鴉（依疊放順序）
  for (const it of items.filter((i) => i.kind === "note" || i.kind === "ink").sort(byZ)) {
    if (it.kind === "ink") {
      const p = it.points;
      if (!p?.p?.length) continue;
      ctx.save();
      ctx.translate(it.x, it.y);
      ctx.strokeStyle = inkHex(it.color);
      ctx.lineWidth = p.w;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke(new Path2D(inkPath(p.p)));
      ctx.restore();
      continue;
    }
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.12)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    roundRect(ctx, it.x, it.y, it.w, it.h, 10);
    ctx.fillStyle = bgOf(it.color);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = lineOf(it.color);
    ctx.fillRect(it.x, it.y, it.w, 5);
    ctx.fillStyle = "#222";
    ctx.font = `16px ${font}`;
    const lines = wrap(ctx, it.text || "", it.w - 24);
    const maxLines = Math.max(1, Math.floor((it.h - 24) / 22));
    lines.slice(0, maxLines).forEach((ln, i) => {
      const last = i === maxLines - 1 && lines.length > maxLines;
      ctx.fillText(last ? `${ln.slice(0, -1)}…` : ln, it.x + 12, it.y + 14 + i * 22);
    });
  }

  return new Promise((ok, bad) => canvas.toBlob((b) => (b ? ok(b) : bad(new Error("存成圖片失敗"))), "image/png"));
}
