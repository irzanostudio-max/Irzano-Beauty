import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Hand-reviewed stills only. Source-specific crops omit names, portraits and customer handles.
// Keep each original message, including its attribution to the sourcing partner where visible.
const source = new URL('../../04_Story_Highlights/04_Social_Proof_Reviews/HL_Sizden_gelenler/media/', import.meta.url);
const target = new URL('../public/proof/', import.meta.url);
await mkdir(target, {recursive: true});
for (const [id, left, top, width, height] of [
  ['003', 101, 248, 443, 565],
  ['005', 64, 193, 512, 812],
  ['036', 21, 306, 572, 690],
]) {
  const input = sharp(fileURLToPath(new URL('slide_' + id + '.jpg', source)));
  const dimensions = await input.metadata();
  if (dimensions.width !== 640 || dimensions.height !== (id === '036' ? 1138 : 1137)) {
    throw new Error('Recheck source crop before publishing ' + id);
  }
  await input.extract({ left, top, width, height }).webp({ quality: 88 })
    .toFile(fileURLToPath(new URL(id + '.webp', target)));
}
