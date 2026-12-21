import assert from 'node:assert/strict';
const {chromium} = await import(process.env.VKF_PLAYWRIGHT_MODULE ?? 'playwright');
const base = process.env.VKF_SITE_URL ?? 'http://127.0.0.1:8857';
const browser = await chromium.launch({args:['--enable-unsafe-webgpu','--use-angle=vulkan','--enable-features=Vulkan']});
try {
  const page = await browser.newPage({viewport:{width:1163,height:860}});
  await page.goto(base + '/0.8.0/examples.html', {waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => document.querySelectorAll('.program textarea').length === 153);
  assert.equal(await page.locator('.readme-example-play').count(), 153);
  assert.equal(await page.locator('.program canvas').count(), 0);
  async function run(program) {
    await program.locator('.readme-example-play').click();
    await program.locator('img[hidden]').waitFor({state:'attached',timeout:45000});
  }
  const animation = page.locator('#interactive-beat');
  await run(animation);
  await animation.locator('figure').hover();
  const top = await page.evaluate(() => scrollY);
  await page.keyboard.press('Space');
  await animation.getByRole('button', {name:'Play animation'}).waitFor();
  assert.equal(await page.evaluate(() => scrollY), top);
  await page.keyboard.press('Space');
  const first = page.locator('.program').first();
  await first.locator('textarea').fill('x: 41\n:: x+1');
  await animation.getByRole('button', {name:'Pause animation'}).waitFor();
  assert.equal(await first.locator('.numbers').innerText(), '1\n2');
  await run(first);
  assert.equal(await animation.locator('canvas').count(), 0);
  assert.equal(await animation.locator('img[hidden]').count(), 0);
  assert.equal((await first.locator('.readme-example-viewport').innerText()).trim(), '42');
} finally {
  await browser.close();
}
