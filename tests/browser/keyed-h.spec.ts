import {test,expect} from '@playwright/test';

test('Keyed H keeps fit controls and uses its own profiles after reload', async ({page})=>{
  await page.goto('./?mode=svg');
  await expect(page.locator('#status-text')).toHaveText('Geometry ready');
  await page.locator('#geometry').selectOption('keyedH');
  await expect(page.locator('#keyed-info')).toBeVisible();
  await expect(page.locator('#family-summary')).toContainText('40 distinct profiles');
  await expect(page.locator('#tabSize')).toBeHidden();
  await expect(page.locator('#variationBeta')).toBeHidden();
  await page.locator('#clearance').fill('0.15');
  await expect(page.locator('#status-text')).toHaveText('Geometry ready');
  await page.reload();
  await expect(page.locator('#geometry')).toHaveValue('keyedH');
  await expect(page.locator('#clearance')).toHaveValue('0.15');
  await expect(page.locator('#family-summary')).toContainText('40 distinct profiles');
  await page.locator('#geometry').selectOption('h2');
  await expect(page.locator('#variationBeta')).toBeVisible();
  await expect(page.locator('#tabSize')).toBeVisible();
});

test('Smooth H shows single-knob options and keeps calibration on reload',async({page})=>{
  await page.goto('./?mode=svg');
  await page.locator('#geometry').selectOption('smoothH');
  await expect(page.locator('#smooth-info')).toBeVisible();
  await expect(page.locator('#keyed-info')).toBeHidden();
  await expect(page.locator('#family-summary')).toContainText('40 distinct profiles');
  await expect(page.locator('#tabSize')).toBeHidden();
  await page.locator('#clearance').fill('0.14');
  await expect(page.locator('#status-text')).toHaveText('Geometry ready');
  await page.reload();
  await expect(page.locator('#geometry')).toHaveValue('smoothH');
  await expect(page.locator('#clearance')).toHaveValue('0.14');
  await expect(page.locator('#family-summary')).toContainText('40 distinct profiles');
  await page.locator('#clearance').fill('0.25');
  await expect(page.locator('#warning')).toContainText('above 0.20 mm');
});
