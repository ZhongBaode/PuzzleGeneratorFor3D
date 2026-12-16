import { test, expect, type Page } from '@playwright/test';
import { unzipSync, strFromU8 } from 'fflate';
import { readFile } from 'node:fs/promises';

async function upload(page: Page) {
  await page.goto('./');
  await page.locator('#iw-file').setInputFiles({ name: 'layers.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="128" height="72"><rect width="128" height="72" fill="white"/><circle cx="64" cy="36" r="24" fill="red"/></svg>') });
  await expect(page.locator('#iw-status')).toHaveText('Image ready.');
  await page.locator('#iw-size').selectOption('128');
}

test('custom backing/color layers persist, clip every piece, and export the actual stack in 3MF and OBJ', async ({ page }) => {
  test.setTimeout(90000); await upload(page);
  await page.locator('#iw-custom-layers').check();
  await page.locator('#iw-layer-height').fill('0.125');
  await expect(page.locator('#iw-layer-summary')).toContainText('0.125 mm per layer');
  await page.locator('#iw-layer-height').fill('0.12');
  await page.locator('#iw-backing-layers').fill('11'); await page.locator('#iw-color-layers').fill('5');
  await expect(page.locator('#iw-layer-summary')).toContainText('1.92 mm total');
  await expect(page.locator('#iw-autosave')).toHaveText('Saved on this device');
  await page.reload(); await expect(page.locator('#iw-custom-layers')).toBeChecked();
  await expect(page.locator('#iw-layer-height')).toHaveValue('0.12'); await expect(page.locator('#iw-backing-layers')).toHaveValue('11');
  await page.locator('#iw-to-colors').click(); await expect(page.locator('#iw-color-layers')).toHaveValue('5');
  await page.locator('#iw-color-layers').fill('0'); await expect(page.locator('#iw-to-model')).toBeDisabled();
  await expect(page.locator('#iw-layer-error')).toContainText('whole number from 1 to 100');
  // A background SVG job must leave the image form's validation state alone.
  await page.evaluate(() => { const seed = document.querySelector<HTMLInputElement>('#seed')!; seed.value = 'background-layer-check'; seed.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#status-text')).toHaveText('Geometry ready');
  await expect(page.locator('#iw-color-layers')).toHaveAttribute('aria-invalid', 'true');
  await page.locator('#iw-color-layers').fill('5'); await expect(page.locator('#iw-to-model')).toBeEnabled();
  await page.locator('#iw-layer-summary').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'artifacts/custom-image-layers.png', fullPage: true });
  await page.locator('#iw-to-model').click(); await expect(page.locator('#iw-to-cuts')).toBeVisible();
  await expect(page.locator('.iw-controls')).toContainText('11 backing layers');
  await expect(page.locator('.iw-controls')).toContainText('5 color layers');
  await expect(page.locator('.iw-controls')).toContainText('1.92 mm total');
  await page.locator('#iw-to-cuts').click(); await page.locator('#count').fill('4');
  await expect(page.locator('#iw-to-download')).toBeEnabled();
  await page.locator('#iw-to-download').click(); await expect(page.locator('#iw-download')).toBeVisible();
  await expect(page.locator('.iw-controls')).toContainText('1.92 mm thick');
  await expect(page.locator('#iw-autosave')).toHaveText('Saved on this device');
  await page.reload(); await expect(page.locator('#iw-download')).toBeVisible();
  await expect(page.locator('.iw-controls')).toContainText('11 backing layers + 5 color layers');
  const event = page.waitForEvent('download'); await page.locator('#iw-download').click(); const file = await event;
  const files = unzipSync(await readFile((await file.path())!)), meta = JSON.parse(strFromU8(files['Metadata/puzzle.json']));
  expect(meta).toMatchObject({ backingLayers: 11, imageLayers: 5, colorLayers: 5, layerHeight: .12, backingThickness: 1.32, colorThickness: .6, totalThickness: 1.92 });
  expect(meta.pieceIds).toHaveLength(4);
  const xml = strFromU8(files['3D/3dmodel.model']);
  expect(Math.max(...[...xml.matchAll(/ z="([^"]+)"/g)].map(v => +v[1]))).toBe(1.92);
  const settings = JSON.parse(strFromU8(files['Metadata/project_settings.config']));
  expect(settings.layer_height).toBe('0.12'); expect(settings.initial_layer_print_height).toBe('0.12');
  const objEvent = page.waitForEvent('download'); await page.locator('#iw-download-obj').click(); const objFile = await objEvent;
  const obj = unzipSync(await readFile((await objFile.path())!));
  expect(JSON.parse(strFromU8(obj['model-settings.json']))).toMatchObject({ backingLayers: 11, colorLayers: 5, totalThickness: 1.92 });
  expect(strFromU8(obj['PRINT-README.txt'])).toContain('Backing: 11 layers');
});

test('custom mode hides without losing values, nozzle limits block unsafe heights, and numeric resets work on mobile', async ({ page }) => {
  await upload(page); await expect(page.locator('#iw-layer-fields')).toBeHidden();
  await page.locator('#iw-custom-layers').check(); await page.locator('#iw-backing-layers').fill('13');
  await page.locator('#iw-layer-height').fill('0.24'); await page.locator('#iw-nozzle-2').click();
  await expect(page.locator('#iw-layer-error')).toContainText('0.16 mm');
  await expect(page.locator('#iw-to-colors')).toBeDisabled();
  await expect(page.locator('#iw-layer-height-slider')).toHaveAttribute('max', '0.16');
  await page.locator('#iw-custom-layers').uncheck(); await expect(page.locator('#iw-layer-fields')).toBeHidden();
  await expect(page.locator('#iw-custom-layers')).toBeVisible(); await expect(page.locator('#iw-to-colors')).toBeEnabled();
  await expect(page.locator('#iw-layer-summary')).toContainText('1.00 mm total');
  await expect(page.locator('#iw-autosave')).toHaveText('Saved on this device');
  await page.reload(); await expect(page.locator('#iw-custom-layers')).not.toBeChecked();
  await page.locator('#iw-custom-layers').check(); await expect(page.locator('#iw-backing-layers')).toHaveValue('13');
  await expect(page.locator('#iw-layer-height')).toHaveValue('0.24');
  await page.locator('[data-layer-reset="layerHeight"]').click(); await expect(page.locator('#iw-layer-height')).toHaveValue('0.1');
  await expect(page.locator('#iw-layer-error')).toBeHidden();
  await page.locator('[data-layer-reset="backingLayers"]').click(); await expect(page.locator('#iw-backing-layers')).toHaveValue('7');
  await page.locator('#iw-color-layers-slider').fill('8'); await expect(page.locator('#iw-color-layers')).toHaveValue('8');
  await page.locator('[data-layer-reset="colorLayers"]').click(); await expect(page.locator('#iw-color-layers')).toHaveValue('3');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#iw-layer-summary').scrollIntoViewIfNeeded();
  expect(await page.locator('.image-workshop').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: 'artifacts/custom-image-layers-mobile.png', fullPage: true });
});
