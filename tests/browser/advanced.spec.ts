import { test, expect } from '@playwright/test';

test('H and mixed controls respect guardrails, presets and actual ratios',async({page})=>{
  test.setTimeout(120000);
  await page.goto('./?mode=svg');
  await expect(page.locator('#status-text')).toHaveText('Geometry ready');
  await expect(page.locator('#geometry option[value=mixed]')).toHaveAttribute('disabled','');
  await page.locator('#geometry').selectOption('h4');
  await expect(page.locator('#status-text')).toHaveText('Geometry ready');
  await expect(page.locator('#tabStyle')).toBeHidden();
  await expect(page.locator('#family-summary')).toContainText('Four-knob H');
  await page.locator('#enable-mixed').click();
  await expect(page.locator('#stat-count')).toHaveText('210',{timeout:60000});
  await expect(page.locator('#status-text')).toHaveText('Geometry ready');
  await expect(page.locator('#family-summary')).toContainText('50.0%');
  await expect(page.locator('#mixed-controls')).toBeVisible();
  await page.locator('#mixVoronoi').uncheck();
  await expect(page.locator('#weightVoronoi')).toBeHidden();
  await expect(page.locator('#status-text')).toHaveText('Geometry ready');
  await page.locator('#preset-name').fill('H mixed test');await page.locator('#save-preset').click();
  await page.reload(); await expect(page.locator('#geometry')).toHaveValue('mixed');
  await expect(page.locator('#mixVoronoi')).not.toBeChecked();
  await expect(page.locator('#status-text')).toHaveText('Geometry ready');
  await page.screenshot({path:'artifacts/mixed-families.png',fullPage:true});
});

test('variation beta checks, persists, cancels and protects exports',async({page})=>{
  test.setTimeout(120000);
  await page.goto('./?mode=svg');
  await page.locator('#geometry').selectOption('h2');
  await expect(page.locator('#variationStrength')).toBeHidden();
  await page.locator('#variationBeta').check();
  await expect(page.locator('#fit-check-summary')).toContainText('Passed',{timeout:60000});
  await expect(page.locator('#download')).toBeEnabled();
  const preview=await page.locator('#drawing').innerHTML();
  await page.reload();
  await expect(page.locator('#variationBeta')).toBeChecked();
  await expect(page.locator('#fit-check-summary')).toContainText('Passed',{timeout:60000});
  expect(await page.locator('#drawing').innerHTML()).toBe(preview);
  await page.screenshot({path:'artifacts/h-pieces-beta.png',fullPage:true});
  await page.evaluate(()=>{Worker.prototype.postMessage=function(){};});
  await page.locator('#variationStrength').fill('50');
  await expect(page.locator('#cancel-pattern')).toBeVisible();
  await page.locator('#cancel-pattern').click();
  await expect(page.locator('#status-text')).toContainText('stopped');
  await expect(page.locator('#download')).toBeDisabled();
});

test('mixed beta applies to image model, separated view and download',async({page})=>{
  test.setTimeout(180000);
  await page.goto('./?mode=image');
  await page.locator('#iw-file').setInputFiles({name:'simple.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="144"><rect width="256" height="144" fill="white"/><circle cx="128" cy="72" r="45" fill="red"/></svg>')});
  await expect(page.locator('#iw-status')).toHaveText('Image ready.');
  await page.locator('#iw-to-colors').click();await page.locator('#iw-to-model').click();await page.locator('#iw-to-cuts').click();
  await page.locator('#enable-mixed').click();
  await expect(page.locator('#status-text')).toHaveText('Geometry ready',{timeout:60000});
  await page.locator('#variationBeta').check();
  await expect(page.locator('#fit-check-summary')).toContainText('Passed',{timeout:90000});
  await expect(page.locator('#iw-to-download')).toBeEnabled();
  await page.locator('#iw-to-download').click();
  await expect(page.locator('#iw-download')).toBeVisible({timeout:60000});
  await expect(page.locator('.iw-controls')).toContainText('210 pieces');
  const downloadEvent=page.waitForEvent('download');await page.locator('#iw-download').click();
  const download=await downloadEvent;expect(download.suggestedFilename()).toMatch(/\.3mf$|\.zip$/);
});
