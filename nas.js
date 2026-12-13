/* Nastaliq text drawn as shapes, so every browser (iPhone included) shows the same correct letters.
   HarfBuzz joins the letters exactly as Chrome does; the result is put in the page as SVG. */
import { Blob, Face, Font, Buffer, Direction, shape } from "./hb/index.js";

async function fontBytes() {
  if ("DecompressionStream" in window) {
    try {
      const r = await fetch("nas-hb.ttf.gz");
      if (r.ok) return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    } catch (e) {}
  }
  return new Uint8Array(await (await fetch("nas-hb.ttf")).arrayBuffer());
}

const data = await fontBytes();
const face = new Face(new Blob(data), 0);
const font = new Font(face);
const upem = face.upem;
const ext = font.hExtents();
const ASC = ext ? ext.ascender : upem * 1.2, DESC = ext ? ext.descender : -upem * 0.6;
const pathCache = new Map();
const glyphPath = g => { if (!pathCache.has(g)) pathCache.set(g, font.glyphToPath(g)); return pathCache.get(g); };

function shapeLine(text) {
  const buf = new Buffer();
  buf.addText(text);
  buf.setDirection(Direction.RTL); buf.setScript("Arab"); buf.setLanguage("fa");
  shape(font, buf);
  const infos = buf.getGlyphInfos(), pos = buf.getGlyphPositions();
  let x = 0, parts = [];
  for (let i = 0; i < infos.length; i++) {
    const d = glyphPath(infos[i].codepoint);
    if (d) parts.push(`<path transform="translate(${x + pos[i].xOffset} ${pos[i].yOffset})" d="${d}"/>`);
    x += pos[i].xAdvance;
  }
  return { width: x, body: parts.join("") };
}

// one line as an inline SVG that takes the same box the text line would take
function lineSvg(line, el) {
  const cs = getComputedStyle(el);
  const fs = parseFloat(cs.fontSize);
  let lh = parseFloat(cs.lineHeight); if (!lh) lh = fs * 1.6;
  const k = fs / upem;
  const half = (lh - (ASC - DESC) * k) / 2;        // half-leading, as the browser does
  const base = half + ASC * k;                       // baseline from the top of the line box, px
  const w = Math.max(line.width * k, 1);
  return `<svg class="nsvg" width="${w.toFixed(1)}" height="${lh.toFixed(1)}" viewBox="0 0 ${w.toFixed(1)} ${lh.toFixed(1)}" aria-hidden="true" style="overflow:visible;display:block;margin:0 auto"><g fill="currentColor" transform="translate(0 ${base.toFixed(2)}) scale(${k} ${-k})">${line.body}</g></svg>`;
}

// split into lines that fit the element's width, word by word
function greedy(words, limit, k) {
  const lines = []; let cur = "";
  for (const w of words) {
    const cand = cur ? cur + " " + w : w;
    if (cur && shapeLine(cand).width * k > limit) { lines.push(cur); cur = w; } else cur = cand;
  }
  if (cur) lines.push(cur);
  return lines;
}
function wrap(text, maxPx, k) {
  const total = shapeLine(text).width * k;
  if (total <= maxPx) return [text];
  const words = text.split(" "), n = Math.ceil(total / maxPx);
  for (let f = 1.04; f < 1.6; f += .04) {                 // the most even lines that still need only n lines
    const lines = greedy(words, Math.min(maxPx, total / n * f), k);
    if (lines.length <= n) return lines;
  }
  return greedy(words, maxPx, k);
}

function render(el) {
  if (!el.dataset.nasText) {
    // keep the original text (lines split at <br>)
    el.dataset.nasText = el.innerHTML.split(/<br\s*\/?>/i).map(s => { const t = document.createElement("i"); t.innerHTML = s; return t.textContent.replace(/\s+/g, " ").trim(); }).join("\n");
  }
  const text = el.dataset.nasText;
  if (!text) { el.innerHTML = ""; return; }
  el.setAttribute("aria-label", text.replace(/\n/g, " "));
  const fs = parseFloat(getComputedStyle(el).fontSize), k = fs / upem;
  const st = getComputedStyle(el);
  const maxPx = (el.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight)) || 9999;
  const lines = text.split("\n").flatMap(t => el.hasAttribute("data-wrap") ? wrap(t, maxPx, k) : [t]);
  el.innerHTML = lines.map(t => lineSvg(shapeLine(t), el)).join("");
}

const els = () => document.querySelectorAll("[data-nas]");
function renderAll() { for (const el of els()) render(el); document.documentElement.classList.add("nas-ready"); }

window.nasSet = (el, text) => { el.dataset.nasText = text; if (text) render(el); else el.innerHTML = ""; };
renderAll();
let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(renderAll, 200); });
