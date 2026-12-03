// Writes the mascot in every belt colour: public/images/dog/<pose>-<belt>.webp.
//
// The mascot art is a raster image inside an SVG wrapper, so the belt cannot
// be restyled with CSS. The belt is the only saturated red in the art, which
// lets it be picked out by colour and repainted. Rendering, pixel access and
// WebP encoding all happen in headless Chromium through Playwright, which the
// e2e suite already installs.
//
// Run after changing the source art or the fills in ./belt-fills.mjs:
//   npm run generate:belt-dogs
import { chromium } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BELT_FILLS } from "./belt-fills.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "public", "images", "dog");

// The bowing art is also the logged-out brand logo, so it lives in public/.
// The meditating art is only ever an input here.
const SOURCES = {
  bow: "public/images/logo.svg",
  sit: "scripts/art/focus.svg",
};

const SIZE = 512;
const WEBP_QUALITY = 0.9;

// "Redness" of a pixel is R - max(G, B). The belt sits near 200, the tan fur
// near 20, and nothing else in the art comes close to either cut-off.
const BELT_SAMPLE_MIN = 150; // solid belt pixels, used to measure its red
const BELT_EDGE_MIN = 45; // includes anti-aliased belt edges, excludes fur
const MIN_BELT_PIXELS = 500; // fewer means the source art is not what we expect

// Runs inside the page. Returns one WebP data URL per belt.
async function renderVariants({ svgBase64, fills, size, quality, sampleMin, edgeMin }) {
  const image = new Image();
  image.src = `data:image/svg+xml;base64,${svgBase64}`;
  await image.decode();

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0, size, size);
  const original = context.getImageData(0, 0, size, size);

  const redness = (data, i) => data[i] - Math.max(data[i + 1], data[i + 2]);

  let beltPixels = 0;
  const sum = [0, 0, 0];
  for (let i = 0; i < original.data.length; i += 4) {
    if (original.data[i + 3] === 255 && redness(original.data, i) > sampleMin) {
      beltPixels++;
      for (let c = 0; c < 3; c++) sum[c] += original.data[i + c];
    }
  }
  if (beltPixels === 0) return { beltPixels, variants: {} };
  const beltRed = sum.map((total) => total / beltPixels);
  const beltRedness = beltRed[0] - Math.max(beltRed[1], beltRed[2]);

  // Let the browser turn any CSS colour into the sRGB bytes it would paint.
  const swatch = document.createElement("canvas").getContext("2d");
  swatch.canvas.width = swatch.canvas.height = 1;
  const toRgb = (cssColor) => {
    swatch.fillStyle = cssColor;
    swatch.fillRect(0, 0, 1, 1);
    return Array.from(swatch.getImageData(0, 0, 1, 1).data.slice(0, 3));
  };

  const variants = {};
  for (const [slug, fill] of Object.entries(fills)) {
    const pixels = new ImageData(new Uint8ClampedArray(original.data), size, size);
    if (fill) {
      const target = toRgb(fill);
      const data = pixels.data;
      for (let i = 0; i < data.length; i += 4) {
        const value = redness(data, i);
        if (value <= edgeMin) continue;
        // An edge pixel is part belt red, part outline or gi. Its redness says
        // how much of it is belt, so swapping only that share for the new
        // colour keeps the anti-aliasing and leaves no red fringe.
        const share = Math.min(1, value / beltRedness);
        for (let c = 0; c < 3; c++) data[i + c] += share * (target[c] - beltRed[c]);
      }
    }
    context.putImageData(pixels, 0, 0);
    variants[slug] = canvas.toDataURL("image/webp", quality);
  }
  return { beltPixels, variants };
}

// Render every pose before writing anything, so a bad source leaves the
// existing set untouched instead of half replaced.
const files = [];
const browser = await chromium.launch();
try {
  const page = await browser.newPage();

  for (const [pose, source] of Object.entries(SOURCES)) {
    const { beltPixels, variants } = await page.evaluate(renderVariants, {
      svgBase64: readFileSync(path.join(ROOT, source)).toString("base64"),
      fills: BELT_FILLS,
      size: SIZE,
      quality: WEBP_QUALITY,
      sampleMin: BELT_SAMPLE_MIN,
      edgeMin: BELT_EDGE_MIN,
    });
    if (beltPixels < MIN_BELT_PIXELS) {
      throw new Error(
        `${source}: found ${beltPixels} belt-red pixels, expected at least ${MIN_BELT_PIXELS}. ` +
          "The belt is located by its red; has the source art changed?"
      );
    }

    for (const [slug, dataUrl] of Object.entries(variants)) {
      if (!dataUrl.startsWith("data:image/webp;base64,")) {
        throw new Error(`${pose}-${slug}: the browser did not return WebP`);
      }
      const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
      files.push({ file: path.join(OUT_DIR, `${pose}-${slug}.webp`), bytes });
    }
  }
} finally {
  await browser.close();
}

mkdirSync(OUT_DIR, { recursive: true });
for (const { file, bytes } of files) {
  writeFileSync(file, bytes);
  console.log(`${path.relative(ROOT, file)}  ${(bytes.length / 1024).toFixed(1)} KB`);
}
