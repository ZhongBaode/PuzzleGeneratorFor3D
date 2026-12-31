import { test, expect, type Page } from '@playwright/test';
import { unzipSync, strFromU8 } from 'fflate';
import { readFile } from 'node:fs/promises';
test('tolerance test downloads without an image and validates custom ranges', async ({page}) => {
  await page.goto('./');
  await page.locator('#iw-tolerance-test').click();
  await expect(page.locator('#test-plate g')).toHaveCount(11);
  await page.locator('.tolerance-dialog').screenshot({path:'artifacts/tolerance-preview.png'});
  await page.locator('#test-nozzle').selectOption('0.2');
  await page.locator('#test-max').fill('0.90');
  await expect(page.locator('#test-download')).toBeDisabled();
  await page.locator('#test-max').fill('0.19');
  await page.locator('#test-step').fill('0.02');
  await expect(page.locator('#test-plate g')).toHaveCount(3);
  const pending = page.waitForEvent('download');
  await page.locator('#test-download').click();
  const download = await pending;
  expect(download.suggestedFilename()).toContain('0.15-0.19mm-step-0.02-nozzle-0.2mm.3mf');
  const files = unzipSync(await readFile((await download.path())!));
  const xml = strFromU8(files['3D/3dmodel.model']);
  expect(xml.match(/<item /g)).toHaveLength(6);
  expect(xml).toContain('0.17 mm socket');
  await page.keyboard.press('Escape');
  await expect(page.locator('#iw-file')).toBeVisible();
});
async function upload(page: Page) {
  await page.goto('./');
  
  const image = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width=160;c.height=90;const ctx=c.getContext('2d')!;
    ['#FFFFFF','#000000','#C12E1F','#0A2989'].forEach((color,i)=>{ctx.fillStyle=color;ctx.fillRect(i*40,0,40,90);});
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.locator('#iw-file').setInputFiles({name:'four-colors.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
  await expect(page.locator('#iw-status')).toHaveText('Image ready.');
}

test('uploaded image, composition, colors and workflow progress survive reload', async ({ page }) => {
  await upload(page);
  await page.locator('#iw-size').selectOption('128');
  await page.locator('#iw-zoom').fill('0.8');
  await page.locator('#iw-crop-x').fill('0.2');
  await expect(page.locator('#iw-autosave')).toHaveText('Saved on this device');
  await page.reload();
  await expect(page.locator('#iw-file-name')).toHaveText('four-colors.png');
  await expect(page.locator('#iw-size')).toHaveValue('128');
  await expect(page.locator('#iw-zoom')).toHaveValue('0.8');
  await expect(page.locator('#iw-crop-x')).toHaveValue('0.2');
  await page.locator('#iw-to-colors').click();
  await page.locator('#iw-color-0').fill('#abcdef');
  await page.locator('#iw-backing').selectOption('2');
  await expect(page.locator('#iw-autosave')).toHaveText('Saved on this device');
  await page.reload();
  await expect(page.locator('#iw-to-model')).toBeVisible();
  await expect(page.locator('#iw-color-0')).toHaveValue('#abcdef');
  await expect(page.locator('#iw-backing')).toHaveValue('2');
});

test('reload abandons a stalled job and ready SVG cuts apply without regeneration', async ({ page }) => {
  test.setTimeout(120000);
  await upload(page); await page.locator('#iw-size').selectOption('128');
  await page.locator('#iw-to-colors').click(); await page.locator('#iw-to-model').click(); await page.locator('#iw-to-cuts').click();
  await page.locator('#count').fill('9');
  await expect(page.locator('#iw-to-download')).toBeEnabled();
  // Simulate a worker that never responds. Reload must not restart its job.
  await page.evaluate(() => { Worker.prototype.postMessage = function () {}; });
  await page.locator('#iw-to-download').click();
  await expect(page.locator('#iw-cancel-generation')).toBeVisible();
  await expect(page.locator('#iw-autosave')).toHaveText('Saved on this device');
  await page.reload();
  await expect(page.locator('#status-text')).toContainText('Preview paused');
  await expect(page.locator('#count')).toHaveValue('9');
  await expect(page.locator('#iw-to-download')).toBeDisabled();
  await page.evaluate(() => { (window as any).geometryJobs = 0; const send = Worker.prototype.postMessage; Worker.prototype.postMessage = function (...args: any[]) { (window as any).geometryJobs++; return (send as any).apply(this, args); }; });
  await page.locator('#apply-ready-cut').click();
  await expect(page.locator('#ready-cut-note')).toContainText('No geometry regeneration needed');
  await expect(page.locator('#stat-count')).toHaveText('16');
  expect(await page.evaluate(() => (window as any).geometryJobs)).toBe(0);
  await page.locator('#iw-to-download').click();
  await expect(page.locator('#iw-download')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('#iw-autosave')).toHaveText('Saved on this device');
  await page.reload();
  await expect(page.locator('#iw-download')).toBeVisible();
  await expect(page.locator('.iw-controls')).toContainText('16 pieces');
});

test('main image workflow uses the full SVG editor and retains advanced cuts', async ({ page }) => {
  test.setTimeout(120000);
  await upload(page);
  await page.locator('#iw-size').selectOption('128');
  await page.locator('#iw-to-colors').click();
  await page.locator('#iw-to-model').click();
  await page.locator('#iw-to-cuts').click();
  await expect(page.locator('#iw-count')).toHaveCount(0);
  await expect(page.locator('#width')).toBeHidden();
  await expect(page.locator('.puzzle-source-image')).toBeVisible();
  await page.locator('#sizingMode').selectOption('size');
  await page.locator('#pieceSize').fill('32');
  await page.locator('#tabStyle').selectOption('jigsaw');
  await page.locator('#randomTabs').check();
  await page.locator('#tabMin').fill('1');
  await page.locator('#tabMax').fill('2');
  await page.locator('#seamCurvature').fill('1');
  await expect(page.locator('#status-text')).toHaveText('Geometry ready');
  await expect(page.locator('#stat-count')).toHaveText('8');
  await expect(page.locator('#curve-hint')).toContainText('1.00');
  await page.locator('#tabMin').fill('3');
  await expect(page.locator('#error')).toBeVisible();
  await expect(page.locator('#iw-to-download')).toBeDisabled();
  await page.locator('#tabMin').fill('1');
  await expect(page.locator('#iw-to-download')).toBeEnabled();
  await page.screenshot({ path: 'artifacts/integrated-image-cuts.png', fullPage: true });
  await page.locator('#iw-back').click();
  await page.locator('#iw-to-cuts').click();
  await expect(page.locator('#pieceSize')).toHaveValue('32');
  await expect(page.locator('#randomTabs')).toBeChecked();
  await expect(page.locator('#seamCurvature')).toHaveValue('1');
  await expect(page.locator('#iw-to-download')).toBeEnabled();
  await page.locator('#iw-to-download').click();
  await expect(page.locator('#iw-download')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('.iw-controls')).toContainText('8 pieces');
  await page.locator('#iw-close').click();
  await expect(page.locator('#width')).toBeVisible();
  await expect(page.locator('.puzzle-source-image')).toHaveCount(0);
});
test('image to verified multicolor 3MF with explicit confirmations and editable palette', async ({page}) => {
  test.setTimeout(90000);
  await upload(page);
  await expect(page.locator('#iw-nozzle-4')).toHaveAttribute('aria-pressed','true');
  await page.locator('#iw-size').selectOption('128');
  await page.locator('#iw-to-colors').click();
  await expect(page.locator('#iw-to-download')).toHaveCount(0);
  await expect(page.locator('input[type=color]')).toHaveCount(4);
  await page.locator('#iw-swatch-0').selectOption('#F4EE2A');
  await expect(page.locator('#iw-color-0')).toHaveValue('#f4ee2a');
  await page.locator('#iw-backing').selectOption('2');
  await page.locator('#iw-to-model').click();
  await expect(page.locator('#iw-to-cuts')).toBeVisible({timeout:30000});
  await expect(page.locator('.iw-controls')).toContainText('7 backing layers');
  await expect(page.locator('.iw-controls')).toContainText('AMS 3');
  await page.locator('#iw-back').click();
  await expect(page.locator('#iw-color-0')).toHaveValue('#f4ee2a');
  await page.locator('#iw-to-model').click(); await page.locator('#iw-to-cuts').click();
  await page.locator('#count').fill('4');
  await expect(page.locator('#iw-to-download')).toBeDisabled();
  await expect(page.locator('#status-text')).toHaveText('Geometry ready');
  await expect(page.locator('#iw-to-download')).toBeEnabled();
  await expect(page.locator('#stat-count')).toHaveText('4');
  await page.locator('#clearance').fill('0.25');
  await expect(page.locator('#iw-to-download')).toBeDisabled();
  await expect(page.locator('#status-text')).toHaveText('Geometry ready');
  await expect(page.locator('#iw-to-download')).toBeEnabled();
  await page.locator('#iw-to-download').click();
  await expect(page.locator('#iw-download')).toBeVisible({timeout:30000});
  await expect(page.locator('.iw-controls')).toContainText('2.25 mm');
  const event=page.waitForEvent('download');await page.locator('#iw-download').click();const download=await event;
  expect(download.suggestedFilename()).toMatch(/^image-puzzle-.*mm-.*pieces-.*tolerance-.*mm-\d+backing-\d+color-layer-.*mm-nozzle-.*mm-.*\.3mf$/);
  const files=unzipSync(await readFile((await download.path())!));
  const manifest=JSON.parse(strFromU8(files['Metadata/puzzle.json']));
  expect(manifest.backingSlot).toBe(3);expect(manifest.pieceIds).toHaveLength(4);expect(manifest.clearance).toBe(.25);
  const xml=strFromU8(files['3D/3dmodel.model']);
  const parsed=await page.evaluate(xml=>{const doc=new DOMParser().parseFromString(xml,'application/xml');return {errors:doc.querySelectorAll('parsererror').length,items:doc.querySelectorAll('item').length,bases:doc.querySelectorAll('base').length,meshes:doc.querySelectorAll('mesh').length};},xml);
  expect(parsed.errors).toBe(0);expect(parsed.items).toBe(4);expect(parsed.bases).toBe(4);expect(parsed.meshes).toBeGreaterThan(4);
  const objEvent=page.waitForEvent('download');await page.locator('#iw-download-obj').click();const objDownload=await objEvent;
  expect(objDownload.suggestedFilename()).toMatch(/^image-puzzle-.*tolerance-.*backing-.*color-.*-obj\.zip$/);
  const objFiles=unzipSync(await readFile((await objDownload.path())!));expect(Object.keys(objFiles)).toContain('image-puzzle-plate-1.mtl');
  await page.screenshot({path:'artifacts/image-puzzle-final.png',fullPage:true});
  await page.locator('#iw-close').click();await expect(page.locator('.image-workshop')).toHaveCount(0);
  await expect(page.locator('#download')).toBeEnabled();
});
test('manual palette beta, custom crop, fine nozzle and assembled output',async({page})=>{
  test.setTimeout(90000); await upload(page);
  await page.locator('#iw-size').selectOption('custom');
  await expect(page.locator('#iw-custom')).toContainText('lose fine image details');
  await page.locator('#iw-width').fill('96'); await page.locator('#iw-nozzle-2').click();
  await expect(page.locator('#iw-layer-summary')).toContainText('1.00 mm total');
  await page.locator('#iw-zoom').fill('1.5');await page.locator('#iw-crop-x').fill('0.2');
  await page.locator('#iw-to-colors').click();await page.locator('#iw-auto').uncheck();
  await page.locator('#iw-remap').click();await page.locator('#iw-to-model').click();await page.locator('#iw-to-cuts').click();
  await page.locator('#count').fill('4');await page.locator('#tabStyle').selectOption('jigsaw');await page.locator('#iw-explode').uncheck();
  await expect(page.locator('#status-text')).toHaveText('Geometry ready');await expect(page.locator('#iw-to-download')).toBeEnabled();
  await page.locator('#iw-to-download').click();await expect(page.locator('#iw-download')).toBeVisible({timeout:30000});
  await expect(page.locator('.iw-controls')).toContainText('explosion off');
  const event=page.waitForEvent('download');await page.locator('#iw-download').click();const download=await event;
  const files=unzipSync(await readFile((await download.path())!));const manifest=JSON.parse(strFromU8(files['Metadata/puzzle.json']));
  expect(manifest.nozzle).toBe(.2);expect(manifest.layerHeight).toBe(.1);expect(manifest.width).toBe(96);expect(manifest.height).toBe(54);expect(manifest.extraSpacing).toBe(0);
});
test('invalid images and custom sizes are recoverable, closing cancels the workflow',async({page})=>{
  await upload(page);await page.locator('#iw-size').selectOption('custom');await page.locator('#iw-width').fill('300');
  await page.locator('#iw-to-colors').click();await expect(page.locator('#iw-error')).toContainText('32 to 256');
  await page.locator('#iw-file').setInputFiles({name:'broken.png',mimeType:'image/png',buffer:Buffer.from('broken')});
  await expect(page.locator('#iw-error')).toBeVisible();
  await page.keyboard.press('Escape');await expect(page.locator('.image-workshop')).toHaveCount(0);
  await page.locator('#image-workshop').click();await expect(page.locator('#iw-to-colors')).toBeEnabled();
  await expect(page.locator('#iw-file-name')).toHaveText('four-colors.png');
});
test('mobile workshop fits the screen and Back cancels model generation',async({page})=>{
  await page.setViewportSize({width:390,height:844});await upload(page);
  expect(await page.locator('.image-workshop').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.locator('#iw-to-colors').click();
  await page.evaluate(()=>{
    document.querySelector<HTMLButtonElement>('#iw-to-model')!.click();
    document.querySelector<HTMLButtonElement>('#iw-back')!.click();
  });
  await expect(page.locator('#iw-to-colors')).toBeEnabled();
  await expect(page.locator('#iw-file-name')).toHaveText('four-colors.png');
  await page.locator('#iw-to-colors').click();await expect(page.locator('#iw-to-model')).toBeEnabled();
});

test('portrait composition supports smaller images, AMS padding and high detail through picture-layout export', async ({ page }) => {
  test.setTimeout(90000); await upload(page);
  await page.locator('#iw-aspect').selectOption('9:16'); await page.locator('#iw-size').selectOption('128');
  await expect(page.locator('#iw-dimensions')).toHaveText('72 × 128 mm');
  await page.locator('#iw-detail').selectOption('ultra'); await expect(page.locator('#iw-layer-info')).toContainText('360 × 640');
  await page.locator('#iw-detail').selectOption('high'); await expect(page.locator('#iw-layer-info')).toContainText('180 × 320');
  await page.locator('#iw-fit-image').click();
  expect(Number(await page.locator('#iw-zoom').inputValue())).toBeLessThan(1);
  await page.locator('#iw-fill').selectOption('2'); await page.locator('#iw-to-colors').click();
  const fill = await page.locator('#iw-color-2').inputValue();
  const preview = await page.locator('#iw-color-preview').evaluate((node: HTMLCanvasElement) => ({ width: node.width, height: node.height, pixel: [...node.getContext('2d')!.getImageData(0, 0, 1, 1).data] }));
  expect(preview.width).toBe(180); expect(preview.height).toBe(320);
  expect(preview.pixel.slice(0, 3)).toEqual([1, 3, 5].map(i => parseInt(fill.slice(i, i + 2), 16)));
  await page.screenshot({ path: 'artifacts/image-portrait-padding.png', fullPage: true });
  await page.locator('#iw-to-model').click(); await page.locator('#iw-to-cuts').click();
  await page.locator('#count').fill('4'); await expect(page.locator('#status-text')).toHaveText('Geometry ready'); await expect(page.locator('#iw-to-download')).toBeEnabled();
  await page.locator('#iw-to-download').click(); await expect(page.locator('#iw-layout')).toBeVisible();
  await page.locator('#iw-layout').selectOption('picture'); await expect(page.locator('#iw-status')).toHaveText('Model verified. Ready to download.');
  await expect(page.locator('#iw-layout')).toHaveValue('picture'); await expect(page.locator('#iw-error')).toBeHidden();
  const event = page.waitForEvent('download'); await page.locator('#iw-download').click(); const download = await event;
  const manifest = JSON.parse(strFromU8(unzipSync(await readFile((await download.path())!))['Metadata/puzzle.json']));
  expect(manifest.width).toBe(72); expect(manifest.height).toBe(128); expect(manifest.layout).toBe('picture'); expect(manifest.minimumPieceGap).toBe(2.2);
  expect(manifest.sourceGrid).toEqual({ width: 180, height: 320 });
  await page.screenshot({ path: 'artifacts/image-picture-layout.png', fullPage: true });
  await page.locator('#iw-layout').selectOption('packed'); await expect(page.locator('#iw-status')).toHaveText('Model verified. Ready to download.');
  await expect(page.locator('#iw-layout')).toHaveValue('packed');
});

test('SVG curves, holes, transforms and paint order convert directly to closed multicolor 3MF', async ({ page }) => {
  test.setTimeout(90000); await page.goto('./'); 
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 20 160 90"><rect x="10" y="20" width="160" height="90" fill="#ffffff"/><g transform="translate(15 25)"><circle cx="35" cy="35" r="27" fill="#000000"/><path fill="#C12E1F" fill-rule="evenodd" d="M70 5H140V65H70Z M85 20V50H125V20Z"/><path fill="#0A2989" d="M0 65C20 20 40 110 60 65L60 80H0Z"/></g></svg>`;
  await page.locator('#iw-file').setInputFiles({ name: 'vector.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  await expect(page.locator('#iw-status')).toHaveText('Image ready.'); await expect(page.locator('#iw-processing')).toHaveValue('vector');
  await expect(page.locator('#iw-detail')).toBeHidden(); await page.locator('#iw-size').selectOption('128');
  await page.locator('#iw-zoom').fill('0.8'); await page.locator('#iw-to-colors').click();
  await expect(page.locator('svg#iw-color-preview')).toBeVisible(); await expect(page.locator('svg#iw-color-preview path')).toHaveCount(4);
  await page.locator('#iw-to-model').click(); await expect(page.locator('#iw-to-cuts')).toBeVisible({ timeout: 30000 });
  await page.locator('#iw-to-cuts').click(); await page.locator('#count').fill('4'); await expect(page.locator('#status-text')).toHaveText('Geometry ready');
  await expect(page.locator('#iw-to-download')).toBeEnabled(); await page.locator('#iw-to-download').click();
  await page.locator('#iw-layout').selectOption('picture'); await expect(page.locator('#iw-status')).toHaveText('Model verified. Ready to download.');
  const event = page.waitForEvent('download'); await page.locator('#iw-download').click(); const download = await event;
  const files = unzipSync(await readFile((await download.path())!)), manifest = JSON.parse(strFromU8(files['Metadata/puzzle.json']));
  expect(manifest.source).toBe('vector'); expect(manifest.sourceGrid).toBeUndefined(); expect(manifest.layout).toBe('picture'); expect(manifest.pieceIds).toHaveLength(4);
  expect(strFromU8(files['3D/3dmodel.model'])).toContain('<mesh>');
  await page.screenshot({ path: 'artifacts/image-svg-picture.png', fullPage: true });
});

test('SVG raster alternative explains unsupported vector features and rejects linked content', async ({ page }) => {
  await page.goto('./'); 
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><defs><linearGradient id="g"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs><rect width="160" height="90" fill="url(#g)"/></svg>`;
  await page.locator('#iw-file').setInputFiles({ name: 'gradient.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  await expect(page.locator('#iw-status')).toHaveText('Image ready.'); await expect(page.locator('#iw-processing')).toHaveValue('raster');
  await expect(page.locator('#iw-vector-info')).toContainText('raster mode');
  await page.locator('#iw-to-colors').click(); await expect(page.locator('canvas#iw-color-preview')).toBeVisible(); await page.locator('#iw-back').click();
  const linked = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><image href="https://example.com/file.png" width="100" height="100"/></svg>`;
  await page.locator('#iw-file').setInputFiles({ name: 'linked.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(linked) });
  await expect(page.locator('#iw-error')).toContainText('self-contained SVG');
});

test('full-size picture overview spans plates while ZIP exports keep each spatial group on its plate', async ({ page }) => {
  test.setTimeout(90000); await upload(page);
  await page.locator('#iw-to-colors').click(); await page.locator('#iw-to-model').click(); await page.locator('#iw-to-cuts').click();
  await page.locator('#count').fill('4'); await expect(page.locator('#status-text')).toHaveText('Geometry ready'); await expect(page.locator('#iw-to-download')).toBeEnabled();
  await page.locator('#iw-to-download').click(); await page.locator('#iw-layout').selectOption('picture');
  await expect(page.locator('#iw-status')).toHaveText('Model verified. Ready to download.');
  await expect(page.locator('#iw-plate')).toHaveValue('-1'); await expect(page.locator('#iw-viewer canvas')).toBeVisible();
  await page.screenshot({ path: 'artifacts/image-picture-overview.png', fullPage: true });
  await page.locator('#iw-plate').selectOption('0'); await expect(page.locator('#iw-viewer canvas')).toBeVisible();
  const event = page.waitForEvent('download'); await page.locator('#iw-download').click(); const download = await event;
  expect(download.suggestedFilename()).toMatch(/^image-puzzle-.*tolerance-.*backing-.*color-.*-plates\.zip$/);
  const files = unzipSync(await readFile((await download.path())!)), plates = Object.keys(files).filter(name => name.endsWith('.3mf'));
  expect(plates.length).toBeGreaterThan(1); const ids: number[] = [];
  for (const plate of plates) {
    const contents = unzipSync(files[plate]), manifest = JSON.parse(strFromU8(contents['Metadata/puzzle.json']));
    expect(manifest.layout).toBe('picture'); ids.push(...manifest.pieceIds);
    for (const vertex of strFromU8(contents['3D/3dmodel.model']).matchAll(/<vertex x="([^"]+)" y="([^"]+)"/g)) {
      for (const value of vertex.slice(1).map(Number)) { expect(value).toBeGreaterThanOrEqual(-.00001); expect(value).toBeLessThanOrEqual(256.00001); }
    }
  }
  expect(ids.sort()).toEqual([1, 2, 3, 4]);
});


test('dragging and scrolling the preview changes the saved crop',async({page})=>{
  await upload(page);
  await page.locator('#iw-zoom').fill('2');
  const canvas=page.locator('#iw-crop-preview'),box=(await canvas.boundingBox())!;
  const before=await canvas.evaluate((c:HTMLCanvasElement)=>c.toDataURL());
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();await page.mouse.move(box.x+box.width/2+35,box.y+box.height/2+15,{steps:4});await page.mouse.up();
  const x=await page.locator('#iw-crop-x').inputValue();
  expect(Number(x)).not.toBe(.5);
  expect(await canvas.evaluate((c:HTMLCanvasElement)=>c.toDataURL())).not.toBe(before);
  await page.mouse.wheel(0,-100);
  const zoom=await page.locator('#iw-zoom').inputValue();expect(Number(zoom)).toBeGreaterThan(2);
  await expect(page.locator('#iw-autosave')).toHaveText('Saved on this device');
  await page.reload();
  await expect(page.locator('#iw-crop-x')).toHaveValue(x);
  await expect(page.locator('#iw-zoom')).toHaveValue(zoom);
});


test('select crop area applies the selected frame and persists it',async({page})=>{
  await upload(page);
  const canvas=page.locator('#iw-crop-preview'),box=(await canvas.boundingBox())!;
  const before=await canvas.evaluate((c:HTMLCanvasElement)=>c.toDataURL());
  await page.locator('#iw-select-crop').click();
  await page.mouse.move(box.x+box.width*.25,box.y+box.height*.25);await page.mouse.down();
  await page.mouse.move(box.x+box.width*.75,box.y+box.height*.75,{steps:4});
  await expect(page.locator('.iw-crop-selection')).toBeVisible();await page.mouse.up();
  expect(Number(await page.locator('#iw-zoom').inputValue())).toBeGreaterThan(1.9);
  expect(await canvas.evaluate((c:HTMLCanvasElement)=>c.toDataURL())).not.toBe(before);
  await expect(page.locator('#iw-autosave')).toHaveText('Saved on this device');
  const zoom=await page.locator('#iw-zoom').inputValue();await page.reload();
  await expect(page.locator('#iw-zoom')).toHaveValue(zoom);
});
