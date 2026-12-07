import { mkdir, writeFile } from 'node:fs/promises';
import { cutLibrary } from '../src/cut-library';
import { generateWithClearance } from '../src/geometry';
import { exportSvg } from '../src/svg';
await mkdir('public/patterns', { recursive: true });
for (const edge of [128,160,192,224,256]) for (const portrait of [false,true]) for (const preset of cutLibrary) {
  const width = portrait ? edge * 9 / 16 : edge, height = portrait ? edge : edge * 9 / 16;
  let result;
  for (let attempt = 0; attempt < 30; attempt++) {
    try { result = generateWithClearance({ ...preset.settings, width, height, seed: attempt ? `${preset.settings.seed}-${attempt}` : preset.settings.seed }); break; }
    catch (error) { if (attempt === 29) throw error; }
  }
  result!.elapsed = 0;
  const path = `public/patterns/${preset.id}-${width}x${height}`;
  await writeFile(`${path}.json`, JSON.stringify(result));
  await writeFile(`${path}.svg`, exportSvg(result!));
}
