// Run from the site root with the generated preview directory and the candidate's
// playground/self-hosted directory. No web server or remote compiler is used.
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {resolve, sep} from 'node:path';
import {assertStress06} from './assert-stress-06.mjs';
const {chromium, webkit} = await import(process.env.VKF_PLAYWRIGHT_MODULE ?? 'playwright');
const [pages, compiler] = process.argv.slice(2);
const docs = readdirSync(pages).filter(f => f.endsWith('.html'));
assert.equal(docs.length, 8);
const base = 'https://vkf.test/0.9.0/';
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ?
    {executablePath:'/usr/bin/google-chrome', args:['--disable-gpu']} : {});
  try {
    const page = await browser.newPage({viewport:{width:370, height:760}, hasTouch:true, isMobile:true});
    page.setDefaultTimeout(5000);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://vkf.test') return route.abort();
      const path = url.pathname;
      let root = 'public', name = path.slice(1);
      if (path.startsWith('/0.9.0/')) {
        name = path.slice('/0.9.0/'.length);
        root = docs.includes(name) ? pages : 'public/0.8.0';
      } else if (path.startsWith('/self-hosted/')) {
        root = compiler;
        name = path.slice('/self-hosted/'.length);
      }
      const file = resolve(root, name);
      if (!file.startsWith(resolve(root) + sep) || !existsSync(file)) return route.abort();
      return route.fulfill({path:file, ...(name.endsWith('.mjs') ? {contentType:'text/javascript'} : {})});
    });
    const anchors = new Map();
    const linksToCheck = [];
    for (const doc of docs) {
      await page.goto(base + doc, {waitUntil:'domcontentloaded'});
      const article = await page.locator('main').innerText();
      if (doc === 'compiler.html') {
        assert.match(article, /compile its own source/);
        assert.match(article, /1,339 language tests/);
        assert.doesNotMatch(article, /future bootstrap|Bootstrapping plan/);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      if (doc === 'examples.html' || doc === 'performance.html' || doc === 'install.html')
        assert.ok(article.slice(0, 500).includes('0.8.0'), doc);
      anchors.set(doc, await page.locator('[id]').evaluateAll(nodes => nodes.map(n => n.id)));
      linksToCheck.push(...await page.locator('a[href]').evaluateAll(nodes => nodes.map(n => n.href)));
      const menu = page.locator('.site-menu summary');
      const nav = page.locator('.site-menu nav');
      assert.equal(await page.locator('.release-version').textContent(), '0.9.0 preview');
      assert.equal(await page.locator('.site-nav [aria-current], .site-footer [aria-current]').getAttribute('href'), doc);
      assert.equal(await page.locator('a[href*="experiments.html"]').count(), 0);
      assert.equal(await page.locator('main#content').count(), 1);
      assert.equal(await nav.isVisible(), false);
      await menu.tap();
      await nav.waitFor();
      const links = await nav.locator('a').evaluateAll(nodes => nodes.map(a => {
        const {left, right, height} = a.getBoundingClientRect();
        return [a.getAttribute('href'), left, right, height];
      }));
      assert.deepEqual(links.map(a => a[0]), ['index.html','syntax.html','stdlib.html','examples.html','studio/index.html','install.html']);
      for (const [href, left, right, height] of links) {
        assert.ok(existsSync('public/0.8.0/' + href) && left >= 0 && right <= 370 && height >= 44, doc + ' ' + href);
      }
      await menu.press('Escape');
      await nav.waitFor({state:'hidden'});
      await menu.press('Enter');
      await nav.waitFor();
      await page.locator('main').click({position:{x:5, y:5}});
      await nav.waitFor({state:'hidden'});
    }
    for (const href of new Set(linksToCheck)) {
      const url = new URL(href);
      if (url.origin !== 'https://vkf.test') continue;
      const name = url.pathname.slice('/0.9.0/'.length);
      if (url.pathname.startsWith('/0.9.0/') && anchors.has(name)) {
        if (url.hash) assert.ok(anchors.get(name).includes(decodeURIComponent(url.hash.slice(1))), href);
      } else {
        assert.ok(existsSync('public' + url.pathname.replace(/^\/0\.9\.0\//, '/0.8.0/')), href);
      }
    }
    await page.goto(base + 'index.html');
    const source = await page.locator('#quaternions pre code').textContent();
    const plot = readFileSync('public/0.8.0/examples/stress/06.vkf', 'utf8');
    const [stdout, events] = await page.evaluate(async ([source, plot]) => {
      const {runC3} = await import('/self-hosted/console.mjs');
      return [(await runC3(source)).output.stdout, (await runC3(plot, undefined, false)).output.viewportEvents];
    }, [source, plot]);
    assert.equal(stdout, (await page.locator('#quaternions samp').textContent()) + '\n');
    assertStress06(events);
    await page.setViewportSize({width:1280, height:800});
    await page.locator('.site-menu nav').waitFor();
    assert.equal(await page.locator('.site-menu summary').isVisible(), false);
    console.log(engine.name(), docs.length, 'menus, quaternion output and stress/06 passed');
  } finally {
    await browser.close();
  }
}
