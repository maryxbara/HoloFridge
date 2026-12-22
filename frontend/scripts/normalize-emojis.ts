/**
 * normalize-emojis.ts
 * 
 * Reads all PNG files from /src/assets/Holo Emojis/,
 * normalizes them to 1024x1024 with centered subject,
 * outputs to /src/assets/holo_emoji_normalized/
 * 
 * Also produces:
 *   - normalization_metrics.json  (bbox + centering data for manifest builder)
 *   - report.csv                  (QA spreadsheet)
 *   - qa_sheet.png                (grid preview)
 *   - needs_regen/                (FAIL images)
 */

import sharp from 'sharp';
import * as fs from 'fs';
import * as path from 'path';

// ─── constants ────────────────────────────────────────────────────────
const CANVAS = 1024;
const TARGET_LONGEST_SIDE = 860;
const EDGE_SAFETY_PX = 2;
const ALPHA_NOISE_THRESHOLD = 5; // alpha < 5 → transparent
const CENTER_OFFSET_WARN_PCT = 0.02; // 2 %
const MIN_SUBJECT_PX = 64; // smaller → TOO_SMALL
const QA_THUMB = 128; // thumbnail size in QA sheet
const QA_COLS = 16;

const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src', 'assets', 'Holo Emojis');
const OUT_DIR = path.join(ROOT, 'src', 'assets', 'holo_emoji_normalized');
const NEEDS_REGEN_DIR = path.join(OUT_DIR, 'needs_regen');

// ─── types ────────────────────────────────────────────────────────────
interface BBox { x: number; y: number; w: number; h: number; }

interface NormMetric {
  id: string;
  filename: string;
  sourceFilename: string;
  bbox: BBox;
  centerDx: number;
  centerDy: number;
  paddingLeft: number;
  paddingRight: number;
  paddingTop: number;
  paddingBottom: number;
  flags: string[];
}

// ─── helpers ──────────────────────────────────────────────────────────

/** Remove alpha noise: pixels with alpha < threshold become fully transparent */
async function denoiseAlpha(buf: Buffer, w: number, h: number): Promise<Buffer> {
  const out = Buffer.from(buf);
  for (let i = 3; i < out.length; i += 4) {
    if (out[i] < ALPHA_NOISE_THRESHOLD) {
      out[i] = 0;
      out[i - 1] = 0;
      out[i - 2] = 0;
      out[i - 3] = 0;
    }
  }
  return out;
}

/** Compute tight bounding box of non-transparent pixels */
function tightBBox(raw: Buffer, w: number, h: number): BBox | null {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const alpha = raw[(y * w + x) * 4 + 3];
      if (alpha > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null; // fully transparent
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** Check if image has large non-transparent background area */
function hasBigBackground(raw: Buffer, w: number, h: number, bbox: BBox): boolean {
  // Check corners (10x10 regions) – if any corner is mostly opaque, flag as BG_PRESENT
  const cornerSize = 10;
  const corners = [
    { sx: 0, sy: 0 },
    { sx: w - cornerSize, sy: 0 },
    { sx: 0, sy: h - cornerSize },
    { sx: w - cornerSize, sy: h - cornerSize },
  ];
  let opaqueCornerCount = 0;
  for (const { sx, sy } of corners) {
    let opaque = 0;
    for (let dy = 0; dy < cornerSize; dy++) {
      for (let dx = 0; dx < cornerSize; dx++) {
        const x = sx + dx;
        const y = sy + dy;
        if (x >= 0 && x < w && y >= 0 && y < h) {
          const alpha = raw[((y) * w + x) * 4 + 3];
          if (alpha > 200) opaque++;
        }
      }
    }
    if (opaque > cornerSize * cornerSize * 0.8) opaqueCornerCount++;
  }
  return opaqueCornerCount >= 3;
}

// ─── main ─────────────────────────────────────────────────────────────
async function main() {
  console.log('=== Emoji Normalization Pipeline ===\n');

  // Prepare output dirs
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(NEEDS_REGEN_DIR, { recursive: true });

  // Gather source files
  const allFiles = fs.readdirSync(SRC_DIR)
    .filter(f => /\.png$/i.test(f))
    .sort((a, b) => a.localeCompare(b));

  console.log(`Found ${allFiles.length} PNG files in source folder.\n`);

  const metrics: NormMetric[] = [];
  const failedFiles: string[] = [];
  const thumbnails: { buf: Buffer; flags: string[]; id: string }[] = [];

  for (let idx = 0; idx < allFiles.length; idx++) {
    const srcFilename = allFiles[idx];
    const seqNum = String(idx + 1).padStart(4, '0');
    const id = `emoji_${seqNum}`;
    const outFilename = `${id}.png`;
    const srcPath = path.join(SRC_DIR, srcFilename);

    process.stdout.write(`[${seqNum}/${allFiles.length}] ${srcFilename} → ${outFilename} ... `);

    const flags: string[] = [];

    try {
      // Read image
      const img = sharp(srcPath);
      const meta = await img.metadata();

      if (!meta.width || !meta.height) {
        flags.push('INVALID_IMAGE');
        flags.push('FAIL');
        console.log('FAIL (invalid image)');
        failedFiles.push(outFilename);
        metrics.push({
          id, filename: outFilename, sourceFilename: srcFilename,
          bbox: { x: 0, y: 0, w: 0, h: 0 },
          centerDx: 0, centerDy: 0,
          paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 0,
          flags,
        });
        continue;
      }

      // Ensure alpha channel
      let { data: rawBuf, info } = await img
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const hasAlpha = meta.channels === 4 || meta.hasAlpha;
      if (!hasAlpha && !meta.hasAlpha) {
        flags.push('NO_ALPHA');
      }

      // Denoise alpha
      const denoised = await denoiseAlpha(rawBuf, info.width, info.height);

      // Check for background
      const bbox = tightBBox(denoised, info.width, info.height);

      if (!bbox) {
        flags.push('EMPTY_IMAGE');
        flags.push('FAIL');
        console.log('FAIL (empty / fully transparent)');
        failedFiles.push(outFilename);
        metrics.push({
          id, filename: outFilename, sourceFilename: srcFilename,
          bbox: { x: 0, y: 0, w: 0, h: 0 },
          centerDx: 0, centerDy: 0,
          paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 0,
          flags,
        });
        continue;
      }

      if (hasBigBackground(denoised, info.width, info.height, bbox)) {
        flags.push('BG_PRESENT');
      }

      // Check source size
      if (bbox.w < MIN_SUBJECT_PX || bbox.h < MIN_SUBJECT_PX) {
        flags.push('TOO_SMALL');
      }

      // Crop to tight bbox from denoised raw buffer
      const cropped = await sharp(denoised, {
        raw: { width: info.width, height: info.height, channels: 4 }
      })
        .extract({ left: bbox.x, top: bbox.y, width: bbox.w, height: bbox.h })
        .png()
        .toBuffer();

      // Scale: longest side → TARGET_LONGEST_SIDE
      const longestSide = Math.max(bbox.w, bbox.h);
      let scale = TARGET_LONGEST_SIDE / longestSide;

      // Compute scaled dims
      let scaledW = Math.round(bbox.w * scale);
      let scaledH = Math.round(bbox.h * scale);

      // Ensure fits in canvas with edge safety
      const maxFit = CANVAS - EDGE_SAFETY_PX * 2;
      if (scaledW > maxFit || scaledH > maxFit) {
        const fitScale = maxFit / Math.max(scaledW, scaledH);
        scaledW = Math.round(scaledW * fitScale);
        scaledH = Math.round(scaledH * fitScale);
        flags.push('EDGE_TOUCH_FIXED');
      }

      // Resize cropped subject
      const resized = await sharp(cropped)
        .resize(scaledW, scaledH, { fit: 'inside', withoutEnlargement: false })
        .png()
        .toBuffer();

      const resizedMeta = await sharp(resized).metadata();
      const rw = resizedMeta.width!;
      const rh = resizedMeta.height!;

      // Center on canvas
      const offsetX = Math.round((CANVAS - rw) / 2);
      const offsetY = Math.round((CANVAS - rh) / 2);

      const canvas = await sharp({
        create: {
          width: CANVAS,
          height: CANVAS,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        },
      })
        .composite([{ input: resized, left: offsetX, top: offsetY }])
        .png()
        .toBuffer();

      // Final bbox on the output canvas
      const finalBBox: BBox = { x: offsetX, y: offsetY, w: rw, h: rh };

      // Check edge proximity
      const padL = offsetX;
      const padR = CANVAS - (offsetX + rw);
      const padT = offsetY;
      const padB = CANVAS - (offsetY + rh);

      if (padL < EDGE_SAFETY_PX || padR < EDGE_SAFETY_PX || padT < EDGE_SAFETY_PX || padB < EDGE_SAFETY_PX) {
        flags.push('EDGE_TOUCH');
        flags.push('FAIL');
      }

      // Center offset check
      const idealCX = CANVAS / 2;
      const idealCY = CANVAS / 2;
      const actualCX = offsetX + rw / 2;
      const actualCY = offsetY + rh / 2;
      const dx = (actualCX - idealCX) / CANVAS;
      const dy = (actualCY - idealCY) / CANVAS;

      if (Math.abs(dx) > CENTER_OFFSET_WARN_PCT || Math.abs(dy) > CENTER_OFFSET_WARN_PCT) {
        flags.push('CENTER_OFF');
      }

      // Blurry detection (check if source was very small)
      if (meta.width! < 128 || meta.height! < 128) {
        flags.push('BLURRY_SOURCE');
      }

      // If NO_ALPHA or BG_PRESENT → FAIL
      if (flags.includes('NO_ALPHA') || flags.includes('BG_PRESENT')) {
        if (!flags.includes('FAIL')) flags.push('FAIL');
      }

      if (flags.length === 0) flags.push('PASS');

      const isFail = flags.includes('FAIL');
      const outPath = isFail
        ? path.join(NEEDS_REGEN_DIR, outFilename)
        : path.join(OUT_DIR, outFilename);

      await sharp(canvas).png().toFile(outPath);

      if (isFail) failedFiles.push(outFilename);

      metrics.push({
        id, filename: outFilename, sourceFilename: srcFilename,
        bbox: finalBBox,
        centerDx: +(dx * 100).toFixed(3),
        centerDy: +(dy * 100).toFixed(3),
        paddingLeft: padL, paddingRight: padR, paddingTop: padT, paddingBottom: padB,
        flags,
      });

      // Generate thumbnail for QA sheet
      const thumb = await sharp(canvas).resize(QA_THUMB, QA_THUMB).png().toBuffer();
      thumbnails.push({ buf: thumb, flags, id });

      console.log(isFail ? `FAIL [${flags.join(', ')}]` : `OK [${flags.join(', ')}]`);

    } catch (err: any) {
      flags.push('ERROR');
      flags.push('FAIL');
      console.log(`ERROR: ${err.message}`);
      failedFiles.push(outFilename);
      metrics.push({
        id, filename: outFilename, sourceFilename: srcFilename,
        bbox: { x: 0, y: 0, w: 0, h: 0 },
        centerDx: 0, centerDy: 0,
        paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 0,
        flags,
      });
    }
  }

  // ─── Write normalization_metrics.json ────────────────────────────────
  const metricsPath = path.join(OUT_DIR, 'normalization_metrics.json');
  fs.writeFileSync(metricsPath, JSON.stringify(metrics, null, 2));
  console.log(`\nWrote ${metricsPath}`);

  // ─── Write report.csv ───────────────────────────────────────────────
  const csvHeader = 'filename,status,center_dx,center_dy,bbox_w,bbox_h,padding_left,padding_right,padding_top,padding_bottom,flags';
  const csvRows = metrics.map(m => {
    const status = m.flags.includes('FAIL') ? 'FAIL' : m.flags.includes('CENTER_OFF') || m.flags.includes('TOO_SMALL') || m.flags.includes('BLURRY_SOURCE') ? 'WARN' : 'PASS';
    return `${m.filename},${status},${m.centerDx},${m.centerDy},${m.bbox.w},${m.bbox.h},${m.paddingLeft},${m.paddingRight},${m.paddingTop},${m.paddingBottom},"${m.flags.join(';')}"`;
  });
  const csv = [csvHeader, ...csvRows].join('\n');
  fs.writeFileSync(path.join(OUT_DIR, 'report.csv'), csv);
  console.log('Wrote report.csv');

  // ─── Generate qa_sheet.png ──────────────────────────────────────────
  if (thumbnails.length > 0) {
    const rows = Math.ceil(thumbnails.length / QA_COLS);
    const sheetW = QA_COLS * QA_THUMB;
    const sheetH = rows * QA_THUMB;

    const composites = thumbnails.map((t, i) => ({
      input: t.buf,
      left: (i % QA_COLS) * QA_THUMB,
      top: Math.floor(i / QA_COLS) * QA_THUMB,
    }));

    await sharp({
      create: {
        width: sheetW,
        height: sheetH,
        channels: 4,
        background: { r: 240, g: 240, b: 240, alpha: 255 },
      },
    })
      .composite(composites)
      .png()
      .toFile(path.join(OUT_DIR, 'qa_sheet.png'));

    console.log('Wrote qa_sheet.png');
  }

  // ─── Summary ────────────────────────────────────────────────────────
  const passed = metrics.filter(m => !m.flags.includes('FAIL')).length;
  const warned = metrics.filter(m => !m.flags.includes('FAIL') && m.flags.some(f => f !== 'PASS')).length;
  const failed = failedFiles.length;

  console.log(`\n=== Summary ===`);
  console.log(`Total: ${metrics.length}`);
  console.log(`PASS:  ${passed - warned}`);
  console.log(`WARN:  ${warned}`);
  console.log(`FAIL:  ${failed} → moved to needs_regen/`);
  console.log(`\nNormalized PNGs in: ${OUT_DIR}`);
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
