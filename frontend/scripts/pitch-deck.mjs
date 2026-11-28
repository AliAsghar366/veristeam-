// Builds the pitch deck from documentation/pitch-deck (deck.json, deck.css, slides/*.html):
//   index.html                    all slides in one page, opens straight from the repo in a browser
//   VeriStream_Pitch_Deck.pdf     one 16:9 page per slide
//   SPEAKER_NOTES.md              the notes written for each slide
//   .build/<nn>-<id>.png          slide pictures, used by scripts/build_pitch_deck_pptx.py for the PowerPoint file
// Run from frontend/:  node scripts/pitch-deck.mjs      (needs network once for the Google Fonts the deck uses)
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../documentation/pitch-deck");
const deck = JSON.parse(fs.readFileSync(path.join(DIR, "deck.json"), "utf8"));
const slides = deck.order.map((id) => ({ id, html: fs.readFileSync(path.join(DIR, "slides", `${id}.html`), "utf8").trim() }));

// Slides are authored on a fixed 1920x1080 canvas. <x-shape> is the deck format's block arrow: drawn here with a clip-path.
const FRAME = `
* { margin: 0 }
html { background: #02040C }
body { font: 32px/1.2 sans-serif; margin: 0 }
body > section { width: 1920px !important; height: 1080px !important; overflow: hidden !important; box-sizing: border-box !important; position: relative; isolation: isolate; break-after: page }
aside { display: none !important }
p, li, h1, h2, h3 { overflow-wrap: break-word; text-wrap: pretty }
x-shape { display: block; flex: none }
x-shape[kind="arrow-right"] { clip-path: polygon(0 28%, 58% 28%, 58% 0, 100% 50%, 58% 100%, 58% 72%, 0 72%) }
@page { size: 1920px 1080px; margin: 0 }
@media print { .in { animation: none !important } }
@media screen { body > section { margin-bottom: 24px } }`;
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1920">
<title>${deck.title}</title>
${deck.fonts.map((href) => `<link rel="stylesheet" href="${href}">`).join("\n")}
<style>${FRAME}</style>
<link rel="stylesheet" href="deck.css">
</head>
<body>
${slides.map((s) => s.html).join("\n\n")}
<script>/* fit the 1920px canvas to the window when viewed in a browser */ const fit = () => { document.body.style.zoom = Math.min(1, innerWidth / 1920); }; addEventListener("resize", fit); fit();</script>
</body>
</html>
`;
fs.writeFileSync(path.join(DIR, "index.html"), html);

const text = (s) => s.replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const meta = slides.map((s, i) => ({
  n: i + 1, id: s.id,
  title: text((s.html.match(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/) ?? [, s.id])[1]),
  notes: text((s.html.match(/<aside>([\s\S]*?)<\/aside>/) ?? [, ""])[1]),
}));
fs.writeFileSync(path.join(DIR, "SPEAKER_NOTES.md"), `# ${deck.title}: speaker notes\n\n${meta.map((m) => `## ${m.n}. ${m.title}\n\n${m.notes}\n`).join("\n")}`);

const OUT = path.join(DIR, ".build");
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT);
fs.writeFileSync(path.join(OUT, "slides.json"), JSON.stringify(meta, null, 2));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, javaScriptEnabled: false });
const page = await ctx.newPage();
await page.goto(pathToFileURL(path.join(DIR, "index.html")).href, { waitUntil: "networkidle" });
const broken = await page.locator("img").evaluateAll((imgs) => imgs.filter((i) => !i.naturalWidth).map((i) => i.getAttribute("src")));
if (broken.length) throw new Error(`images not found: ${broken.join(", ")}`);
for (const m of meta) {
  const s = page.locator(`section#${m.id}`);
  await s.scrollIntoViewIfNeeded();
  await s.screenshot({ path: path.join(OUT, `${String(m.n).padStart(2, "0")}-${m.id}.png`), animations: "disabled" });
}
await page.emulateMedia({ media: "print" });
await page.pdf({ path: path.join(DIR, "VeriStream_Pitch_Deck.pdf"), preferCSSPageSize: true, printBackground: true });
await browser.close();
console.log(`${meta.length} slides -> index.html, VeriStream_Pitch_Deck.pdf (${(fs.statSync(path.join(DIR, "VeriStream_Pitch_Deck.pdf")).size / 1e6).toFixed(1)} MB), SPEAKER_NOTES.md, .build/*.png`);
