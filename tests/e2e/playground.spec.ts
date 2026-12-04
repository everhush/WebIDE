import { test, expect } from '@playwright/test';
test('@smoke no custom dashboard or simulated editor',async({page})=>{await page.goto('/');if(!process.env.CODE_OSS_ARCHIVE){await expect(page.getByRole('status')).toContainText('Code - OSS assets are not staged');await expect(page.locator('textarea')).toHaveCount(0);}else{await expect(page.locator('.monaco-workbench')).toBeVisible({timeout:60000});}await expect(page.getByRole('button',{name:'Boot Linux'})).toHaveCount(0);});
test('@real native Code-OSS workbench, Linux terminal and file round-trip',async({page},testInfo)=>{
  test.skip(!process.env.CODE_OSS_ARCHIVE,'Full workbench acceptance requires Code-OSS; runtime-only acceptance is separate.');
  const started=Date.now();await page.goto('/');
  await expect(page.locator('.monaco-workbench')).toBeVisible({timeout:90000});
  await expect(page.locator('.monaco-workbench .statusbar')).toContainText('Linux ready',{timeout:600000});
  await expect(page.locator('.monaco-editor .view-lines').first()).toContainText('Hello from Linux!',{timeout:90000});
  await testInfo.attach('readiness',{body:JSON.stringify({elapsedMs:Date.now()-started}),contentType:'application/json'});
  await page.screenshot({path:testInfo.outputPath('workbench.png')});
  await page.locator('.monaco-editor .view-lines').first().click();await page.keyboard.press('Control+a');await page.keyboard.insertText("print('webide-roundtrip')");await page.keyboard.press('Control+s');
  await expect(page.locator('.terminal-instance').first()).toBeVisible();
  await page.locator('.terminal-instance').first().click();
  await page.keyboard.type('python3 main.py');await page.keyboard.press('Enter');
  await expect.poll(async()=>await page.locator('.terminal-instance').first().innerText(),{timeout:90000}).toContain('webide-roundtrip');
  await page.screenshot({path:testInfo.outputPath('terminal-execution.png')});
});
