import assert from 'node:assert/strict';
const {chromium} = await import(process.env.VKF_PLAYWRIGHT_MODULE ?? 'playwright');
const base = process.env.VKF_SITE_URL ?? 'http://127.0.0.1:8857';
const browser = await chromium.launch({args:['--enable-unsafe-webgpu','--use-angle=vulkan','--enable-features=Vulkan']});
try {
  const page = await browser.newPage({viewport:{width:1163,height:860}});
  await page.goto(base + '/0.8.0/examples.html', {waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => document.querySelectorAll('.program textarea').length === 134);
  assert.equal(await page.locator('.readme-example-play').count(), 134);
  assert.equal(await page.locator('.program canvas').count(), 0);
  const output = program => program.frameLocator('iframe');
  const stop = program => program.getByRole('button', {name:'Stop',exact:true});
  async function run(program) {
    await program.locator('.readme-example-play').click();
    await program.locator('img[hidden]').waitFor({state:'attached'});
    await program.locator('figure:not([aria-busy]) figcaption').waitFor({timeout:45000});
    assert.equal(await program.locator('figcaption').innerText(), 'Output');
    assert.ok(await stop(program).isVisible());
  }
  for (const [id, count] of Object.entries({markers:15, lines:4, faces:4})) {
    const example = page.locator("#styles-" + id);
    await run(example);
    const samples = output(example).locator("[data-vf-mesh-legend] canvas:not(.vf-native-label-canvas)");
    assert.equal(await samples.count(), count);
    assert.equal(await samples.evaluateAll(cs => new Set(cs.map(c => c.toDataURL())).size), count);
    await stop(example).click();
  }
  const animation = page.locator('#interactive-beat');
  await animation.locator('.readme-example-play').click();
  await stop(animation).click();
  assert.equal(await animation.locator('iframe').count(),0);
  assert.ok(await animation.locator('img').isVisible());
  await run(animation);
  await animation.locator('figure').hover();
  const top = await page.evaluate(() => scrollY);
  await page.keyboard.press('Space');
  await output(animation).getByRole('button', {name:'Play animation'}).waitFor();
  assert.equal(await page.evaluate(() => scrollY), top);
  await page.keyboard.press('Space');
  const first = page.locator('.program').first();
  await first.locator('textarea').fill('x: 41\n:: x+1');
  await output(animation).getByRole('button', {name:'Pause animation'}).waitFor();
  assert.equal(await first.locator('.numbers').innerText(), '1\n2');
  await run(first);
  assert.equal(await animation.locator('iframe').count(), 0);
  assert.equal(await animation.locator('img[hidden]').count(), 0);
  assert.equal((await output(first).locator('pre').innerText()).trim(), '42');

  const spatial = page.locator('#combined-spatial-color-and-screen-gizmos');
  await run(spatial);
  await (await (await spatial.locator('iframe').elementHandle()).contentFrame()).waitForFunction(() => {
    const body = document.querySelector('.vf-frame__body');
    return body?.clientHeight > 0 && Math.abs(body.__vfColorbarRect?.length - body.clientHeight) < 1;
  });
  const ripple = page.locator('#stress-17');
  await run(ripple);
  const frame = output(ripple).locator('.vf-frame').first();
  await frame.evaluate(el => el.scrollIntoView({block:'center', behavior:'instant'}));
  const scale = () => frame.evaluate(el =>
    VfDisplay.getGeomFramePresentedView(el.dataset.vfFrameId).snapshot.camera.ortho_scale);
  const initial = await scale();
  assert.ok(initial > 0 && initial < 6);
  const box = await frame.boundingBox();
  const x = box.x + box.width * .68, y = box.y + box.height * .48;
  await page.mouse.move(x, y);
  await page.keyboard.down('Control');
  await page.mouse.down();
  await page.mouse.move(x - 60, y + 165, {steps:10});
  assert.equal(await scale(), initial);
  await page.mouse.up();
  await page.keyboard.up('Control');
  await (await (await ripple.locator('iframe').elementHandle()).contentFrame()).waitForFunction(before => {
    const el = document.querySelector('.vf-frame');
    return Math.abs(VfDisplay.getGeomFramePresentedView(el.dataset.vfFrameId).snapshot.camera.ortho_scale - before) > .01;
  }, initial);
  const trap = page.locator('#physics-paired-trap');
  await run(trap);
  await output(trap).getByRole('button',{name:'Pause animation'}).waitFor();
  await stop(trap).click();
  assert.equal(await page.locator('.program iframe').count(),0);
  // Workspace cells cannot opt the parent into shared memory by reloading.
  const host = await browser.newPage({viewport:{width:1163,height:900}});
  const {createServer} = await import('node:http');
  const server = createServer((_,response) => {
    response.setHeader('Content-Type','text/html');
    response.end('<body></body>');
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  try {
    await host.goto('http://127.0.0.1:'+server.address().port);
  } finally { server.close(); }
  await host.setContent('<iframe width="760" height="760" src="'+base+'/0.8.0/examples.html"></iframe>', {waitUntil:'domcontentloaded'});
  const embedded = host.frameLocator('iframe').locator('#stress-17');
  const title = embedded.locator('.readme-example-bar h3');
  await title.waitFor();
  assert.match(await title.innerText(), /Ripple surface/);
  const state = await embedded.evaluate(program => {
    program.querySelector('.readme-example-play').click();
    return [program.querySelector('img').hidden,program.querySelector('figcaption').textContent,window.crossOriginIsolated];
  });
  assert.deepEqual(state,[true,'Compiling…',false]);
  await embedded.locator('figure:not([aria-busy]) figcaption').waitFor({timeout:60000});
  assert.equal(await embedded.locator('figcaption').innerText(),'Output');
  const wheel = host.frameLocator('iframe').locator('#physics-pool');
  // The wheel must compile from its source in any editor.
  const other = host.frameLocator('iframe').locator('.program').first();
  await other.locator('textarea').fill(await wheel.locator('textarea').inputValue());
  await run(other);
  const surface = output(other).locator('canvas').first();
  await surface.waitFor();
  await other.locator('figure').hover();
  await host.keyboard.press('Space');
  await output(other).getByRole('button',{name:'Play animation'}).waitFor();
  await embedded.locator('textarea').fill('x: (');
  await embedded.locator('.readme-example-play').click();
  await embedded.locator('figcaption').filter({hasText:'Run failed'}).waitFor();
  assert.equal(await embedded.locator('img').isVisible(),false);
  assert.equal(await other.locator('iframe').count(),0);
} finally {
  await browser.close();
}
