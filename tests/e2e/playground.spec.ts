import { test, expect } from '@playwright/test';
test.beforeEach(({page})=>{page.on('pageerror',e=>console.error('Browser error:',e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log('Browser '+m.type()+':',m.text());});page.on('requestfailed',r=>console.log('Request failed:',r.url(),r.failure()?.errorText));});
test('@smoke no custom dashboard or simulated editor',async({page})=>{await page.goto('/');if(!process.env.CODE_OSS_ARCHIVE){await expect(page.getByRole('status')).toContainText('Code - OSS assets are not staged');await expect(page.locator('textarea')).toHaveCount(0);}else{await expect(page.locator('.monaco-workbench')).toBeVisible({timeout:60000});}await expect(page.getByRole('button',{name:'Boot Linux'})).toHaveCount(0);});
test('@real native Code-OSS workbench, Linux terminal and file round-trip',async({page},testInfo)=>{
  test.skip(!process.env.CODE_OSS_ARCHIVE,'Full workbench acceptance requires Code-OSS; runtime-only acceptance is separate.');
  const started=Date.now();await page.goto('/');
  await expect(page.locator('.monaco-workbench')).toBeVisible({timeout:90000});
  await expect(page.locator('.monaco-workbench .statusbar')).toContainText('Linux ready',{timeout:600000});
  await page.getByText('main.py',{exact:true}).first().dblclick({timeout:90000});
  await expect(page.locator('.monaco-editor .view-lines').first()).toContainText('Hello from Linux!',{timeout:90000});
  await testInfo.attach('readiness',{body:JSON.stringify({elapsedMs:Date.now()-started}),contentType:'application/json'});
  await page.screenshot({path:testInfo.outputPath('workbench.png')});
  await page.locator('.monaco-editor .view-lines').first().click();await page.keyboard.press('Control+a');await page.keyboard.insertText("print('webide-' + 'roundtrip')");await page.keyboard.press('Control+s');
  await page.keyboard.press('Control+Shift+p');await page.keyboard.type('Linux: Open Terminal');await page.keyboard.press('Enter');
  const terminal=page.locator('.xterm:visible').first();await expect(terminal).toBeVisible({timeout:90000});
  await terminal.click();
  await page.keyboard.type('python3 main.py');await page.keyboard.press('Enter');
  await expect.poll(async()=>await terminal.innerText(),{timeout:90000}).toContain('webide-roundtrip');
  await page.screenshot({path:testInfo.outputPath('terminal-execution.png')});
  await page.keyboard.type('python3 -m http.server 3000 --bind 127.0.0.1');await page.keyboard.press('Enter');
  await expect.poll(async()=>await terminal.innerText(),{timeout:90000}).toContain('Serving HTTP');
  await page.keyboard.press('Control+Shift+p');await page.keyboard.type('Linux: Open Port');await page.keyboard.press('Enter');
  const input=page.locator('.quick-input-widget input').filter({visible:true});await expect(input).toBeVisible();await input.fill('3000');
  const opened=page.context().waitForEvent('page',{timeout:60000});await input.press('Enter');
  // Public external origins require consent, but loopback is already trusted by Code-OSS.
  // Handle either path without disabling the security prompt or weakening the preview assertion.
  const confirm=page.getByRole('button',{name:'Open',exact:true});
  const outcome=await Promise.race([opened.then(()=> 'opened' as const),confirm.waitFor({state:'visible',timeout:60000}).then(()=> 'confirm' as const)]);
  if(outcome==='confirm')await confirm.click();
  const preview=await opened;await expect(preview.getByRole('heading',{name:'Hello from the Linux guest'})).toBeVisible({timeout:60000});
  await preview.screenshot({path:testInfo.outputPath('guest-http-preview.png')});
});

test('@real runtime SDK acceptance without editor assets',async({page},testInfo)=>{
  test.skip(Boolean(process.env.CODE_OSS_ARCHIVE),'Native workbench acceptance covers this case when editor assets exist.');
  await page.goto('/runtime-test.html');
  expect(await page.evaluate(()=>crossOriginIsolated)).toBe(true);
  const result=await page.evaluate(async()=>{
    const {linuxCommands}=await import(/* @vite-ignore */ '/linux.js');
    const call=(id:string,...args:unknown[])=>linuxCommands.find((c:{id:string})=>c.id==='webide.host.'+id)!.handler(...args);
    await call('start');
    const before=await call('status');
    const original=await call('read','main.py');
    await call('write','main.py',"print('webide-roundtrip')\n");
    await call('terminalInput','python3 main.py\n');
    let output='';
    for(let i=0;i<300&&!/(?:^|\r*\n)webide-roundtrip\r*(?:\n|$)/.test(output);i++){await new Promise(r=>setTimeout(r,200));output+=await call('terminalDrain');}
    await call('reset');
    const restored=await call('read','main.py');
    return {before,original,output,restored};
  });
  await testInfo.attach('readiness',{body:JSON.stringify(result),contentType:'application/json'});
  expect(result.before.status).toBe('Linux ready');
  expect(result.output).toMatch(/(?:^|\r*\n)webide-roundtrip\r*(?:\n|$)/);
  expect(result.restored).toBe(result.original);
});
