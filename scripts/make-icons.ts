/**
 * Generates the app icons, with no image library.
 *
 * The project has no build step and no dependencies, and adding a canvas library to draw four
 * PNGs would be the largest dependency in the repo. A PNG is a signature, three chunks and a
 * zlib stream, which `node:zlib` already gives us — so the encoder below is about forty lines and
 * the drawing is rectangles.
 *
 * The mark: three stacked cards, offset up and to the right, in `textHeading` on `alertLoudSurface`
 * — the same yellow the app uses for a loud alert, which is the thing this app exists to deliver.
 * Deliberately geometric. A procedurally drawn Pikachu would look exactly as bad as it sounds, and
 * the trademark question answers itself.
 *
 *   npm run icons          # from the repo root
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'mobile', 'assets', 'images');

const YELLOW: RGBA = [0xff, 0xcb, 0x05, 0xff];
const INK: RGBA = [0x14, 0x16, 0x1c, 0xff];
const CLEAR: RGBA = [0, 0, 0, 0];

type RGBA = [number, number, number, number];

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/** RGBA8 PNG. One filter byte (0 = none) per scanline, then the raw pixels. */
function encodePng(size: number, pixels: Buffer): Buffer {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

class Canvas {
  readonly px: Buffer;
  readonly size: number;

  // Written out rather than using a parameter property: Node type-strips this file at startup and
  // strip-only mode rejects `constructor(readonly size: number)`, which emits an assignment rather
  // than erasing a type.
  constructor(size: number, fill: RGBA) {
    this.size = size;
    this.px = Buffer.alloc(size * size * 4);
    for (let i = 0; i < size * size; i++) this.px.set(fill, i * 4);
  }

  /**
   * Rounded rectangle, anti-aliased by sampling a 3x3 grid inside each pixel. Without it the
   * corners stair-step badly at the sizes a launcher actually renders.
   */
  roundRect(x: number, y: number, w: number, h: number, r: number, colour: RGBA): void {
    const inside = (px: number, py: number): boolean => {
      if (px < x || py < y || px > x + w || py > y + h) return false;
      const cx = Math.min(Math.max(px, x + r), x + w - r);
      const cy = Math.min(Math.max(py, y + r), y + h - r);
      return (px - cx) ** 2 + (py - cy) ** 2 <= r * r || (px >= x + r && px <= x + w - r) || (py >= y + r && py <= y + h - r);
    };
    const x0 = Math.max(0, Math.floor(x)), x1 = Math.min(this.size - 1, Math.ceil(x + w));
    const y0 = Math.max(0, Math.floor(y)), y1 = Math.min(this.size - 1, Math.ceil(y + h));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        let hits = 0;
        for (let sy = 0; sy < 3; sy++) {
          for (let sx = 0; sx < 3; sx++) {
            if (inside(px + (sx + 0.5) / 3, py + (sy + 0.5) / 3)) hits++;
          }
        }
        if (hits === 0) continue;
        const a = hits / 9;
        const i = (py * this.size + px) * 4;
        for (let c = 0; c < 4; c++) {
          this.px[i + c] = Math.round((this.px[i + c] ?? 0) * (1 - a) + (colour[c] ?? 0) * a);
        }
      }
    }
  }
}

/**
 * Three cards, back to front, each sitting on a thin field-coloured plate so the stack reads as
 * separate cards rather than one dark blob at 48px.
 */
function drawMark(c: Canvas, scale: number, gapColour: RGBA): void {
  const s = c.size;
  const cardW = s * 0.40 * scale;
  const cardH = s * 0.54 * scale;
  const step = s * 0.072 * scale;
  const radius = cardW * 0.14;
  const bleed = s * 0.018 * scale;

  // Back card drawn first; the offset runs up and to the right so the front card sits lower-left.
  for (let i = 2; i >= 0; i--) {
    const x = s / 2 - cardW / 2 + (i - 1) * step;
    const y = s / 2 - cardH / 2 - (i - 1) * step;
    c.roundRect(x - bleed, y - bleed, cardW + bleed * 2, cardH + bleed * 2, radius + bleed, gapColour);
    c.roundRect(x, y, cardW, cardH, radius, INK);
  }
}

function write(name: string, canvas: Canvas): void {
  writeFileSync(join(OUT, name), encodePng(canvas.size, canvas.px));
  process.stdout.write(`  ${name}  ${canvas.size}x${canvas.size}\n`);
}

// iOS and the Android fallback: full-bleed, no transparency (iOS rejects alpha in app icons).
const icon = new Canvas(1024, YELLOW);
drawMark(icon, 1, YELLOW);
write('icon.png', icon);

// Android adaptive foreground: transparent, and the mark shrunk into the safe zone — a launcher
// may mask this to a circle and crops roughly a third of the full square away.
const foreground = new Canvas(1024, CLEAR);
drawMark(foreground, 0.62, YELLOW);
write('android-icon-foreground.png', foreground);

// Monochrome (themed icons): same silhouette, single colour, transparent field.
const monochrome = new Canvas(1024, CLEAR);
drawMark(monochrome, 0.62, CLEAR);
write('android-icon-monochrome.png', monochrome);

// Splash: the mark alone on transparency. app.json renders it at 76px over the page colour.
const splash = new Canvas(512, CLEAR);
drawMark(splash, 0.92, CLEAR);
write('splash-icon.png', splash);
