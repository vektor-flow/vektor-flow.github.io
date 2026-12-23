import assert from 'node:assert/strict';
const {chromium} = await import(process.env.VKF_PLAYWRIGHT_MODULE ?? 'playwright');
const base = process.env.VKF_SITE_URL ?? 'http://127.0.0.1:8857';
const browser = await chromium.launch({args:['--enable-unsafe-webgpu','--use-angle=vulkan','--enable-features=Vulkan']});
try {
  const page = await browser.newPage({viewport:{width:807,height:820}});
  const requests = [];
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  await page.goto(base + '/0.8.0/syntax.html', {waitUntil:'domcontentloaded'});
  const example = page.locator('[data-vkf-example-id="syntax-extra-values-and-types-0"]');
  const button = example.locator('.readme-example-play');
  const output = example.locator('.readme-example-output');
  const viewport = example.locator('.readme-example-viewport');
  async function run(source) {
    if (source) await example.locator('textarea').fill(source);
    const start = Date.now();
    const status = await button.evaluate(b => {
      b.click();
      return b.closest('.readme-example').querySelector('.readme-example-output').textContent;
    });
    assert.match(status, /^(Loading browser compiler|Compiling)…$/);
    await example.locator('.readme-example-play:enabled').waitFor({timeout:45000});
    console.log(source || 'original', Date.now()-start, 'ms', (await output.textContent()).slice(0,100));
  }
  await example.locator('.readme-example-play:enabled').waitFor();
  await run();
  assert.equal((await output.textContent()).trim(), '42');
  assert.equal(await viewport.isVisible(), false);
  assert.ok(!requests.some(path => path.endsWith('vf-display.js')));
  await run(':: 5 + 6');
  assert.equal((await output.textContent()).trim(), '11');
  await run('x: (');
  assert.equal(await output.getAttribute('data-output-kind'), 'error');
  await run('v: .ui.viewport\nv.add(x:[0,1]_u, y:[0,1]_u)\nv.push()\nv.show()');
  assert.ok(await viewport.isVisible());
  assert.ok(await viewport.locator('canvas').count());
  await run(':: 7');
  assert.equal((await output.textContent()).trim(), '7');
  assert.equal(await viewport.isVisible(), false);
  await page.goto(base + '/0.8.0/stdlib.html', {waitUntil:'domcontentloaded'});
  const first = page.locator('.readme-example').first();
  await first.locator('.readme-example-play:enabled').waitFor({state:'attached'});
  await first.locator('textarea').fill(':: 8 * 8');
  await first.locator('.readme-example-play').click();
  await first.locator('.readme-example-output').filter({hasText:'64'}).waitFor();
  assert.ok(!requests.some(path => path.startsWith('/preview/0.7.5/playground/')));
} finally { await browser.close(); }
