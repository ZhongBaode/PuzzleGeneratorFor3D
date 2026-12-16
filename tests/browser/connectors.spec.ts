import { test, expect } from '@playwright/test';

test('50/50 reset and profile gallery controls persist without changing dimensions',async({page})=>{
  test.setTimeout(120000);
  await page.goto('./?mode=svg');
  await page.locator('#enable-mixed').click();
  await expect(page.locator('#status-text')).toHaveText('Geometry ready',{timeout:60000});
  await expect(page.locator('#weightH2')).toHaveValue('50');await expect(page.locator('#weightCompatible')).toHaveValue('50');
  await page.locator('#weightH2').fill('40');await page.locator('#reset-mix').click();
  await expect(page.locator('#weightH2')).toHaveValue('50');await expect(page.locator('#width')).toHaveValue('200');
  await page.locator('#variationBeta').check();
  await expect(page.locator('#fit-check-summary')).toContainText('Passed',{timeout:90000});
  await expect(page.locator('.connector-gallery figure')).toHaveCount(15);
  await expect(page.locator('#profile-summary')).toContainText('15/15 styles used');
  await page.locator('#knobComma').uncheck();
  await expect(page.locator('[data-knob-gallery="comma"]')).toBeHidden();
  await expect(page.locator('#weightComma')).toBeHidden();
  await expect(page.locator('#knobComma')).toBeVisible();
  await expect(page.locator('#fit-check-summary')).toContainText('Passed',{timeout:90000});
  await expect(page.locator('#iw-to-download')).toHaveCount(0);
  await page.reload();await expect(page.locator('#knobComma')).not.toBeChecked();
  await expect(page.locator('#weightH2')).toHaveValue('50');
  await expect(page.locator('#fit-check-summary')).toContainText('Passed',{timeout:90000});
  await page.locator('#variationBeta').uncheck();
  await expect(page.locator('#variation-controls')).toBeHidden();
  await expect(page.locator('#status-text')).toHaveText('Geometry ready',{timeout:60000});
  await expect(page.locator('#download')).toBeEnabled();
});

test('connector thumbnails, explicit flats, and recoverable empty selections',async({page})=>{
  test.setTimeout(90000);
  await page.goto('./?mode=svg');await page.locator('#geometry').selectOption('h2');await page.locator('#variationBeta').check();
  await expect(page.locator('#fit-check-summary')).toContainText('Passed',{timeout:60000});
  await page.locator('#variation-controls').scrollIntoViewIfNeeded();
  await page.screenshot({path:'artifacts/sketch-connectors.png',fullPage:true});
  await page.locator('#knobComma').uncheck();await page.locator('#knobLong').uncheck();await page.locator('#knobRound').uncheck();
  await expect(page.locator('#error')).toContainText('at least one connector family');
  await expect(page.locator('#download')).toBeDisabled();
  await page.locator('#knobRound').check();await expect(page.locator('#fit-check-summary')).toContainText('Passed',{timeout:60000});
  await expect(page.locator('#download')).toBeEnabled();
});
