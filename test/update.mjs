// Every build (installed file, phone app with hot updates, hosted web) says so when a newer version is published.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 60000 });
const wait = ms => new Promise(r => setTimeout(r, ms)), SITE = 'https://gojomotion.github.io/Gojo-motion/', html = fs.readFileSync('dist/GojoMotion.html');
const agents = { windows: 'Windows NT 10.0', android: 'Linux; Android 14', iphone: 'iPhone; CPU iPhone OS 18_0', web: 'iPhone; CPU iPhone OS 18_0' };
for (const [kind, ua] of Object.entries(agents)) for (const published of ['99.1.0', '0.1.0']) {
  const context = await browser.createBrowserContext(), page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setUserAgent(`Mozilla/5.0 (${ua}) AppleWebKit/537.36`);
  await page.setViewport({ width: 390, height: 844 });
  await page.setRequestInterception(true);
  page.on('request', r => r.url().startsWith(SITE + 'version.json') ? r.respond({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ version: published }) })
    : r.url() === SITE + 'app/' ? r.respond({ contentType: 'text/html', body: html }) : r.continue());
  await page.evaluateOnNewDocument(kind => { localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0');
    if (kind === 'iphone') window.GOJO_HOT = true; if (kind === 'android') window.GojoHot = {}; }, kind);
  await page.goto(kind === 'web' ? SITE + 'app/' : 'file://' + path.resolve('dist/GojoMotion.html')); await wait(1500);
  const seen = await page.evaluate(() => ({ popup: [...document.querySelectorAll('dialog[open]')].map(d => d.innerText).join(' '), line: document.querySelector('#home .outdated')?.innerText ?? '' }));
  if (published === '0.1.0') assert(!seen.line && !/new version/i.test(seen.popup), kind + ' is quiet when current');
  else {
    assert(/new version available/i.test(seen.popup) && /B99\.1/.test(seen.popup), kind + ' popup ' + seen.popup);
    assert(seen.line.includes(kind === 'web' ? 'Reload' : 'Download'), seen.line);
    if (kind !== 'web') assert(seen.line.includes({ windows: 'Setup.exe', android: '.apk', iphone: '.ipa' }[kind]), seen.line);
    await page.screenshot({ path: `test/out/update-${kind}.png` });
    await page.evaluate(() => [...document.querySelectorAll('dialog button')].find(b => b.textContent === 'Download later').click()); await wait(2500);
    await page.reload(); await page.waitForSelector('#home .outdated', { timeout: 8000 }).catch(() => {}); await wait(300);
    const after = await page.evaluate(() => [[...document.querySelectorAll('dialog[open]')].map(d => d.innerText).join(), !!document.querySelector('#home .outdated'), localStorage.getItem('gojo-motion-update-later')]); assert(!after[0] && after[1], 'line stays after Download later ' + kind + JSON.stringify([after, errors]));
  }
  assert.deepStrictEqual(errors, []); console.log(kind, published, 'ok'); await context.close();
}
await browser.close();
