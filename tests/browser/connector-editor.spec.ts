import {test,expect} from '@playwright/test';

async function start(page:any){await page.goto('./?mode=svg');await page.locator('[data-count="9"]').click();await page.locator('#geometry').selectOption('h2');await page.locator('#variationBeta').check();await expect(page.locator('#fit-check-summary')).toContainText('Passed',{timeout:60000});}

test('single connector preview changes size without starting generation and variant switches persist',async({page})=>{
  await start(page);const drawing=await page.locator('#drawing').innerHTML();
  await page.evaluate(()=>{(window as any).jobs=0;const send=Worker.prototype.postMessage;Worker.prototype.postMessage=function(...args:any[]){(window as any).jobs++;return (send as any).apply(this,args);};});
  await page.locator('#sample-profile').selectOption('round-smooth');await page.locator('#sample-depth').fill('5');
  await expect(page.locator('#connector-sample-drawing')).toContainText('depth 5.00 mm');
  expect(await page.locator('#drawing').innerHTML()).toBe(drawing);expect(await page.evaluate(()=>(window as any).jobs)).toBe(0);
  await page.locator('#apply-sample-size').click();await expect(page.locator('#tabSize')).toHaveValue('5');
  await expect(page.locator('#fit-check-summary')).toContainText('Passed',{timeout:60000});
  await page.locator('[data-variant="long-smooth"]').uncheck();
  await expect(page.locator('#fit-check-summary')).toContainText('Passed',{timeout:60000});
  await page.reload();await expect(page.locator('[data-variant="long-smooth"]')).not.toBeChecked();
  await expect(page.locator('#sample-profile')).toHaveValue('round-smooth');await expect(page.locator('#sample-depth')).toHaveValue('5');
});

test('custom connector editor previews, saves, reuses and deletes custom definitions',async({page})=>{
  test.setTimeout(120000);await start(page);const board=await page.locator('#drawing').innerHTML();
  await page.locator('#add-custom-profile').click();await page.locator('#custom-profile-name').fill('Subtle saved offset');
  const before=await page.locator('#custom-profile-preview').innerHTML();
  await page.locator('#custom-offset').fill('8');await page.locator('#custom-neckWidth').fill('90');
  expect(await page.locator('#custom-profile-preview').innerHTML()).not.toBe(before);expect(await page.locator('#drawing').innerHTML()).toBe(board);
  await page.screenshot({path:'artifacts/custom-connector-editor.png',fullPage:true});
  await page.locator('#save-custom-profile').click();await expect(page.locator('.connector-editor')).toHaveCount(0);
  await expect(page.locator('#fit-check-summary')).toContainText('Passed',{timeout:60000});
  await expect(page.locator('#custom-profile-library')).toContainText('Subtle saved offset');
  await expect(page.locator('#custom-variant-gallery figure')).toHaveCount(1);
  await page.reload();await expect(page.locator('#custom-profile-library')).toContainText('Subtle saved offset');
  await expect(page.locator('#custom-variant-gallery figure')).toHaveCount(1);
  await page.locator('#preset-select').selectOption('starter-regular');await page.locator('#load-preset').click();await page.locator('#variationBeta').check();
  await expect(page.locator('#custom-variant-gallery figure')).toHaveCount(0);
  await page.locator('#use-library-profile').click();await expect(page.locator('#custom-variant-gallery figure')).toHaveCount(1);
  await page.locator('#edit-library-profile').click();await expect(page.locator('#custom-offset')).toHaveValue('8');
  await page.locator('#delete-custom-profile').click();await expect(page.locator('.connector-editor')).toHaveCount(0);
  await expect(page.locator('#custom-variant-gallery figure')).toHaveCount(0);
});

test('random neck ranges and partial wave seams persist with real matching shared geometry',async({page})=>{
  test.setTimeout(120000);await start(page);
  await page.locator('#randomNecks').check();await expect(page.locator('#neck-controls')).toBeVisible();
  await page.locator('#neckWidthMin').fill('0.9');await page.locator('#neckWidthMax').fill('1.1');
  await expect(page.locator('#fit-check-summary')).toContainText('Passed',{timeout:60000});
  await expect(page.locator('#sample-random-neck')).toBeEnabled();const sample=await page.locator('#connector-sample-drawing').innerHTML();
  await page.locator('#sample-random-neck').click();expect(await page.locator('#connector-sample-drawing').innerHTML()).not.toBe(sample);
  await page.locator('#variationBeta').uncheck();await page.locator('#geometry').selectOption('rectangular');await page.locator('[data-count="36"]').click();await page.locator('#tabStyle').selectOption('none');
  await page.locator('#seamSubset').check();await expect(page.locator('#seamCurvature')).toBeHidden();
  await page.locator('#seamCoverage').fill('40');await page.locator('#seamMin').fill('0.4');await page.locator('#seamMax').fill('0.8');await page.locator('#seamShape').selectOption('mixed');await page.locator('#waveCycles').fill('1.25');
  await expect(page.locator('#status-text')).toHaveText('Geometry ready');await expect(page.locator('#curve-hint')).toContainText('wave seams');
  const diagram=await page.locator('#drawing').innerHTML();await page.screenshot({path:'artifacts/partial-wave-seams.png',fullPage:true});
  await page.reload();await expect(page.locator('#seamCoverage')).toHaveValue('40');await expect(page.locator('#seamShape')).toHaveValue('mixed');await expect(page.locator('#neckWidthMin')).toHaveValue('0.9');
  await expect(page.locator('#status-text')).toHaveText('Geometry ready');expect(await page.locator('#drawing').innerHTML()).toBe(diagram);
  await page.locator('#seamCoverage').fill('0');await expect(page.locator('#status-text')).toHaveText('Geometry ready');await expect(page.locator('#curve-hint')).toContainText('0/36 pieces affected');
});


test('free-form handles can be dragged, saved and reopened',async({page})=>{
  test.setTimeout(120000);await start(page);await page.locator('#add-custom-profile').click();
  await page.locator('#custom-profile-name').fill('Sketch connector');await page.locator('#custom-height').fill('120');
  await page.locator('#toggle-freeform').click();const handle=page.locator('#freeform-svg [data-point="3:to"]');
  const before=await handle.getAttribute('cy'),box=(await handle.boundingBox())!;
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2,box.y+box.height/2-4);await page.mouse.up();
  expect(await page.locator('#freeform-svg [data-point="3:to"]').getAttribute('cy')).not.toBe(before);
  await page.locator('#save-custom-profile').click();await expect(page.locator('.connector-editor')).toHaveCount(0);
  await page.locator('#edit-library-profile').click();await expect(page.locator('#custom-height')).toHaveValue('120');await page.locator('#toggle-freeform').click();
  const persisted=await page.locator('#freeform-svg [data-point="3:to"]').getAttribute('cy');expect(persisted).not.toBe(before);
  await expect(page.locator('#custom-height')).toBeDisabled();const next=(await page.locator('#freeform-svg [data-point="3:to"]').boundingBox())!;
  await page.mouse.move(next.x+next.width/2,next.y+next.height/2);await page.mouse.down();await page.mouse.move(next.x+next.width/2,next.y+next.height/2-3);await page.mouse.up();
  await page.locator('#profile-editor-close').click();await page.locator('#edit-library-profile').click();await page.locator('#toggle-freeform').click();
  expect(await page.locator('#freeform-svg [data-point="3:to"]').getAttribute('cy')).toBe(persisted);
});
