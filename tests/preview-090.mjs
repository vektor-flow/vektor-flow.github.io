import assert from 'node:assert/strict';
import {appendFileSync, existsSync, readFileSync, readdirSync} from 'node:fs';
import {resolve, sep} from 'node:path';
import {assertStress06} from './assert-stress-06.mjs';
const {chromium, webkit} = await import(process.env.VKF_PLAYWRIGHT_MODULE ?? 'playwright');
const root = resolve('public/preview/0.9.0');
const docs = readdirSync(root).filter(f => f.endsWith('.html'));
const base = 'https://vkf.test/preview/0.9.0/';
const sections = {'sound.html':'examples.html','bootstrap.html':'compiler.html', 'optimization.html':'compiler.html',
  'performance.html':'compiler.html', 'notation.html':'background.html', 'numbers.html':'background.html'};
const catalog = JSON.parse(readFileSync('scripts/library-090.json'));
assert.equal(Object.keys(catalog).length,38);
for (const name of ['units','units.si','physics.units.si','physics.preparation','physics.convex_preparation','physics.runtime']) {
  assert.ok(Object.hasOwn(catalog,name));
  delete catalog[name];
}
const physicsOutputs = {
  'lib-physics.html':'[[7, 0]]',
  'lib-physics.units.html':'1.5\n150',
  'lib-physics.optics.html':'2\n1',
  'lib-physics.flow.html':'301.25\n307.5',
  'lib-physics.gravity.html':'4',
  'lib-physics.electromagnetism.html':'[0, -1, 0]',
  'lib-physics.vibration.html':'2',
  'lib-physics.supported_contact.html':'2\n2',
  'lib-physics.rigid.html':'[0.75, 0, 0.375]\n[1.75, -0.5, 0.625]'
};
const lessonOutputs = {
  ...physicsOutputs,
  'lib-interpolation.html':'50',
  'lib-collections.html':'12',
  'lib-stat.html':'12.5',
  'lib-regex.html':'BK'
};
sections['core.html'] = 'stdlib.html';
for (const name of Object.keys(catalog)) sections['lib-'+name+'.html'] = 'stdlib.html';
sections['lib-latex.html'] = 'stdlib.html';
const main = ['syntax.html','stdlib.html','examples.html','studio.html','compiler.html','background.html'];
assert.deepEqual(docs.sort(), ['index.html', ...main, ...Object.keys(sections)].sort());
assert.equal(Object.keys(JSON.parse(readFileSync(root+'/programs.json'))).length, 231);
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ?
    {executablePath:'/usr/bin/google-chrome', args:['--disable-gpu']} : {});
  try {
    const page = await browser.newPage({viewport:{width:370,height:760},hasTouch:true,isMobile:true,serviceWorkers:'block'});
    page.setDefaultTimeout(10000);
    const denied = [], errors = [];
    let solverRequests = 0;
    page.on('pageerror', err => errors.push(err.message));
    await page.context().route('**/*', route => {
      const url = route.request().url();
      const file = resolve(root, new URL(url).pathname.slice('/preview/0.9.0/'.length));
      if (file.endsWith('/physics-replay-base.wasm')) solverRequests++;
      if (!url.startsWith(base) || !file.startsWith(root+sep) || !existsSync(file)) {
        denied.push(url);
        return route.abort();
      }
      return route.fulfill({path:file, ...(file.endsWith('.mjs') ? {contentType:'text/javascript'} : {})});
    });
    let programsRun = 0;
    for (const doc of docs) {
      solverRequests = 0;
      await page.goto(base+doc);
      const menu = page.locator('.site-menu summary');
      const nav = page.locator('.site-menu nav');
      assert.equal(await page.locator('.release-version').textContent(), '0.9.0 preview');
      assert.equal(await page.locator('header [aria-current]').getAttribute('href'), sections[doc] ?? doc);
      if (sections[doc]) assert.equal(await page.locator('main .parent').getAttribute('href'), sections[doc]);
      if (doc==='stdlib.html') {
        assert.equal(await page.locator('.library h2').first().textContent(),'Core');
        const ids = await page.locator('.library a').evaluateAll(nodes => nodes.map(a => a.getAttribute('href')));
        assert.deepEqual(ids.sort(), Object.keys(sections).filter(k => sections[k]==='stdlib.html').sort());
        assert.deepEqual(await page.locator('.library a[href^="lib-physics"]').evaluateAll(nodes =>
          nodes.map(a => a.getAttribute('href'))), Object.keys(physicsOutputs));
        assert.ok(await page.locator('.library a').evaluateAll(nodes => nodes.every(a => a.getBoundingClientRect().height >= 44)));
      }
      if (doc in lessonOutputs) assert.equal(await page.locator('#run').count(),1);
      if (doc==='lib-physics.rigid.html') {
        assert.doesNotMatch(await page.locator('main').innerText(),/Native host required/);
        assert.equal(await page.locator('#run').count(),1);
      }
      if (doc === 'lib-latex.html') {
        // Without a graphics card the code shows and the page says what is missing.
        await page.waitForFunction(() => document.querySelectorAll('.live-tex pre .function').length > 50);
        await page.waitForFunction(() => /WebGPU/.test(document.querySelector('.live-tex .note').textContent));
      } else if (doc.startsWith('lib-')) {
        const name = doc.slice(4,-5);
        assert.equal(await page.locator('.module code').textContent(), '.'+name);
        assert.deepEqual(await page.locator('.members code').allTextContents(),catalog[name]);
      }
      if (doc === 'compiler.html' || doc === 'background.html') {
        for (const [child, parent] of Object.entries(sections)) if (doc === parent)
          assert.equal(await page.locator(`main a[href="${child}"]`).count(),1);
        assert.equal(await page.locator('main h2').count(),1);
      }
      assert.equal(await page.locator('h1').count(),1);
      assert.ok(await page.locator('meta[name=description]').getAttribute('content'));
      assert.equal(await page.locator('[download]').count(), 0);
      assert.doesNotMatch(await page.content(), /download|0\.8\.0|0\.7\.5/i);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),doc);
      for (const href of await page.locator('a[href]').evaluateAll(nodes => nodes.map(n => n.href))) {
        assert.ok(href === base+'latex/NOTICE.txt' || href.startsWith(base) && docs.includes(new URL(href).pathname.split('/').pop()), href);
      }
      assert.equal(await nav.isVisible(), false);
      await menu.tap();
      await nav.waitFor();
      const links = await nav.locator('a').evaluateAll(nodes => nodes.map(a => {
        const {left,right,height} = a.getBoundingClientRect();
        return [a.getAttribute('href'),left,right,height];
      }));
      assert.deepEqual(links.map(a => a[0]), main);
      for (const [href,left,right,height] of links) assert.ok(left>=0 && right<=370 && height>=44,href);
      await menu.press('Escape');
      await nav.waitFor({state:'hidden'});
      await menu.press('Enter');
      await nav.waitFor();
      await page.touchscreen.tap(6, 425);
      await nav.waitFor({state:'hidden'}).catch(error => { throw Error(doc+' outside tap: '+error); });
      if (doc==='compiler.html') assert.match(await page.locator('main').innerText(),/compile its own source/);
      if (await page.locator('#run').count()) {
        programsRun++;
        await page.locator('#run').click();
        await page.waitForFunction(() => !['Ready','Running…'].includes(document.querySelector('#result').textContent));
        const text = (await page.locator('#result').textContent()).trim();
        if (doc==='sound.html') {
          assert.equal(text, '24000 samples at 24000 Hz');
          const player = page.locator('#play-sound');
          await player.tap();
          await page.getByRole('button',{name:'Stop sound'}).waitFor();
          await page.getByRole('button',{name:'Play',exact:true}).waitFor();
          await page.locator('#reset').click();
          assert.equal(await player.isVisible(),false);
        }
        assert.equal(solverRequests, doc==='lib-physics.rigid.html' ? 1 : 0, doc);
        if (doc in lessonOutputs) assert.equal(text, lessonOutputs[doc],doc);
        if (doc==='lib-physics.units.html') {
          await page.locator('#source').fill('u:.physics.units\n:: u.m+u.s');
          await page.locator('#run').click();
          await page.waitForFunction(() => /at byte/.test(document.querySelector('#result').textContent));
        }
        if (doc==='index.html') {
          assert.equal(text,'15');
          await page.locator('#source').fill((await page.locator('#source').inputValue()).replace('height(1)','height(2)'));
          await page.locator('#run').click();
          await page.waitForFunction(() => document.querySelector('#result').textContent.trim()==='20');
        }
        if (doc==='numbers.html') assert.equal(text, '4 + i + 2j + 3k');
        if (doc==='notation.html') assert.equal(text, '[15, 23, 20]\n[12, 18, 15]');
        if (doc==='syntax.html') assert.equal(text, '42');
        if (doc==='lib-linalg.html') assert.equal(text, '[2, 3]');
        if (doc==='core.html') assert.equal(text, '3\n📍\n東京\n京東\n東京');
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
    for (const [child, parent] of Object.entries(sections)) {
      if (parent==='stdlib.html' && !['core.html','lib-linalg.html',...Object.keys(lessonOutputs)].includes(child)) continue;
      await page.goto(base+parent);
      await page.locator(`main a[href="${child}"]`).tap();
      await page.waitForURL(base+child);
      await page.locator('.parent').tap();
      await page.waitForURL(base+parent);
    }
    await page.goto(base+'lib-physics.html');
    await page.locator('main a[href="lib-physics.rigid.html"]').tap();
    await page.waitForURL(base+'lib-physics.rigid.html');
    await page.goto(base+'examples.html');
    const events = await page.evaluate(() => new Promise((resolve,reject) => {
      const worker = new Worker('worker.mjs',{type:'module'});
      worker.onmessage = ({data}) => { worker.terminate(); data.error ? reject(Error(data.error)) : resolve(data.viewportEvents); };
      worker.onerror = reject;
      worker.postMessage(document.querySelector('#source').value);
    }));
    assertStress06(events);
    await page.locator('#program').selectOption({value:'stdlib.html#stdlib-example-31'});
    await page.locator('#run').click();
    await page.getByLabel('Response / Input',{exact:true}).waitFor();
    assert.deepEqual(await page.locator('canvas:visible').evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label'))),
      ['Input / Response','Response / Input']);
    const plots = await page.locator('canvas').evaluateAll(nodes => nodes.map(n => n.toDataURL()));
    assert.notEqual(plots[0],plots[1]);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('#reset').click();
    assert.equal(await page.locator('canvas').count(),1);
    assert.equal(await page.locator('canvas').isVisible(),false);
    await page.locator('#program').selectOption({value:'syntax.html#syntax-example-3'});
    await page.locator('#run').click();
    await page.getByText('Hello World',{exact:true}).waitFor();
    await page.locator('#source').fill(':: missing_name');
    await page.locator('#run').click();
    await page.waitForFunction(() => document.querySelector('#result').textContent.includes('unknown name'));
    await page.setViewportSize({width:860,height:800});
    await page.locator('.site-menu nav').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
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
    assert.equal(programsRun, 22);
    console.log(engine.name(), `${docs.length} pages, ${programsRun} default programs, line packets, edits and rejection passed`);
  } finally { await browser.close(); }
}
