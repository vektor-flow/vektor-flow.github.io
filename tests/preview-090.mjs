import assert from 'node:assert/strict';
import {appendFileSync, existsSync, readFileSync, readdirSync} from 'node:fs';
import {resolve, sep} from 'node:path';
import {assertStress06} from './assert-stress-06.mjs';
const {chromium, webkit} = await import(process.env.VKF_PLAYWRIGHT_MODULE ?? 'playwright');
const root = resolve('public/preview/0.9.0');
const docs = readdirSync(root).filter(f => f.endsWith('.html'));
const base = 'https://vkf.test/preview/0.9.0/';
assert.equal(docs.length, 8);
assert.equal(Object.keys(JSON.parse(readFileSync(root+'/programs.json'))).length, 231);
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ?
    {executablePath:'/usr/bin/google-chrome', args:['--disable-gpu']} : {});
  try {
    const page = await browser.newPage({viewport:{width:370,height:760},hasTouch:true,isMobile:true,serviceWorkers:'block'});
    page.setDefaultTimeout(10000);
    const denied = [], errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.context().route('**/*', route => {
      const url = route.request().url();
      const file = resolve(root, new URL(url).pathname.slice('/preview/0.9.0/'.length));
      if (!url.startsWith(base) || !file.startsWith(root+sep) || !existsSync(file)) {
        denied.push(url);
        return route.abort();
      }
      return route.fulfill({path:file, ...(file.endsWith('.mjs') ? {contentType:'text/javascript'} : {})});
    });
    for (const doc of docs) {
      await page.goto(base+doc);
      const menu = page.locator('.site-menu summary');
      const nav = page.locator('.site-menu nav');
      assert.equal(await page.locator('.release-version').textContent(), '0.9.0 preview');
      assert.equal(await page.locator('nav [aria-current]').getAttribute('href'), doc);
      assert.equal(await page.locator('[download]').count(), 0);
      assert.doesNotMatch(await page.content(), /download|0\.8\.0|0\.7\.5/i);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),doc);
      for (const href of await page.locator('a[href]').evaluateAll(nodes => nodes.map(n => n.href))) {
        assert.ok(href.startsWith(base) && docs.includes(new URL(href).pathname.split('/').pop()), href);
      }
      assert.equal(await nav.isVisible(), false);
      await menu.tap();
      await nav.waitFor();
      const links = await nav.locator('a').evaluateAll(nodes => nodes.map(a => {
        const {left,right,height} = a.getBoundingClientRect();
        return [a.getAttribute('href'),left,right,height];
      }));
      assert.deepEqual(links.map(a => a[0]), ['index.html','syntax.html','stdlib.html','examples.html','studio.html']);
      for (const [href,left,right,height] of links) assert.ok(left>=0 && right<=370 && height>=44,href);
      await menu.press('Escape');
      await nav.waitFor({state:'hidden'});
      await menu.press('Enter');
      await nav.waitFor();
      await page.touchscreen.tap(6, 425);
      await nav.waitFor({state:'hidden'});
      if (doc==='compiler.html') assert.match(await page.locator('main').innerText(),/compile its own source/);
      if (await page.locator('#run').count()) {
        await page.locator('#run').click();
        await page.waitForFunction(() => !['Ready','Running…'].includes(document.querySelector('#result').textContent));
        const text = (await page.locator('#result').textContent()).trim();
        if (doc==='index.html') assert.equal(text, '4 + i + 2j + 3k');
        if (doc==='syntax.html') assert.equal(text, '42');
        if (doc==='stdlib.html') assert.equal(text, '[2, 3]');
        if (doc==='examples.html' || doc==='studio.html') {
          const ran = await page.locator('#program optgroup').first().locator('option').evaluateAll(nodes => nodes.map(n => n.value));
          const manifest = JSON.parse(readFileSync(root+'/preview-manifest.json'));
          assert.deepEqual(ran, manifest.ran_in_chromium.filter(id => id.startsWith('studio/') === (doc === 'studio.html')));
          assert.equal(await page.locator('#program').inputValue(), doc === 'studio.html' ? 'studio/curves.vkf' : 'examples/stress/06.vkf');
          assert.equal(text, 'Done');
          assert.ok(await page.locator('canvas').isVisible());
          assert.ok(await page.evaluate(() => document.querySelector('canvas').getContext('2d').getImageData(0,0,960,480).data.some((n,i)=>i%4===3 && n>0)));
        }
      }
    }
    await page.goto(base+'examples.html');
    const events = await page.evaluate(() => new Promise((resolve,reject) => {
      const worker = new Worker('worker.mjs',{type:'module'});
      worker.onmessage = ({data}) => { worker.terminate(); data.error ? reject(Error(data.error)) : resolve(data.viewportEvents); };
      worker.onerror = reject;
      worker.postMessage(document.querySelector('#source').value);
    }));
    assertStress06(events);
    await page.locator('#program').selectOption({value:'syntax.html#syntax-example-3'});
    await page.locator('#run').click();
    await page.getByText('Hello World',{exact:true}).waitFor();
    await page.locator('#source').fill(':: missing_name');
    await page.locator('#run').click();
    await page.waitForFunction(() => document.querySelector('#result').textContent.includes('unknown name'));
    await page.setViewportSize({width:1280,height:800});
    await page.locator('.site-menu nav').waitFor();
    assert.equal(await page.locator('.site-menu summary').isVisible(),false);
    if (engine === chromium && process.env.VKF_PREVIEW_REPORT) {
      const programs = JSON.parse(readFileSync(root+'/programs.json'));
      for (const doc of ['examples','studio']) {
        await page.goto(base+doc+'.html');
        const ids = Object.keys(programs).filter(id => id.startsWith('studio/') === (doc === 'studio'));
        await page.waitForFunction(n => document.querySelector('#program').length === n, ids.length);
        for (const id of ids) {
          await page.locator('#program').selectOption({value:id});
          assert.equal(await page.locator('#source').inputValue(), programs[id].replaceAll('\r\n','\n'), id);
          const result = await page.evaluate(() => new Promise(resolve => {
            const worker = new Worker('worker.mjs',{type:'module'});
            const finish = result => { clearTimeout(timer); worker.terminate(); resolve(result); };
            const timer = setTimeout(() => finish({error:'Timeout'}),15000);
            worker.onerror = event => finish({error:event.message});
            worker.onmessage = ({data}) => {
              const plots = data.viewportEvents?.filter(e => e.kind === 'add') ?? [];
              const unsupported = data.viewportEvents && (!plots.length ||
                plots.some(e => e.properties.__renderer_line_packet_v2?.[8] !== 2));
              finish({error:data.error || (unsupported ? 'Unsupported plot' : null),
                plots:plots.length, stdout:data.stdout?.slice(0,200)});
            };
            worker.postMessage(document.querySelector('#source').value);
          }));
          appendFileSync(process.env.VKF_PREVIEW_REPORT, JSON.stringify({id,...result})+'\n');
        }
      }
    }
    assert.deepEqual(denied,[]);
    assert.deepEqual(errors,[]);
    console.log(engine.name(), '8 pages, 5 default programs, line packets, edits and rejection passed');
  } finally { await browser.close(); }
}
