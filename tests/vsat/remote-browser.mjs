// Box desktop smoke: DISPLAY=:1 node tests/vsat/remote-browser.mjs
// Isolated component harness, no app route, auth, database, backend or persistent browser profile.
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';

const result = await build({
  stdin: {
    contents: `
      import {createRoot} from 'react-dom/client';
      import {useState,useReducer} from 'react';
      import {Remote} from './Remote';
      import {initial,snapshot,transition} from './engine';
      import s from './station.module.css';
      const [mode,chain,lang] = location.pathname.slice(1).split('/');
      function Host(){
        const [state,send]=useReducer(transition,initial({chain,connections:{e1:false}}));
        const [selected,select]=useState('antenna');
        return <section className={s.station}><fieldset className={s.body}>
          <Remote {...{mode,state,send,lang,selected,select,disabled:false,view:snapshot(state),open:(m,id)=>select(id)}}/>
        </fieldset></section>;
      }
      createRoot(document.getElementById('app')).render(<Host/>);`,
    loader: 'tsx',
    resolveDir: process.cwd() + '/src/modules/operations/vsat',
  },
  bundle: true,
  write: false,
  outdir: 'tests/vsat',
  jsx: 'automatic',
  loader: { '.module.css': 'local-css' },
});
const css = result.outputFiles.find((f) => f.path.endsWith('.css')).text;
const js = result.outputFiles.find((f) => f.path.endsWith('.js')).text;
const server = createServer((req, res) => {
  if (req.url === '/panel.js') return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(js);
  res
    .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    .end(
      `<!doctype html><meta name="viewport" content="width=device-width"><title>TST</title><style>*{box-sizing:border-box}body{margin:0}${css}</style><div id="app"></div><script src="/panel.js"></script>`,
    );
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({
    headless: false,
    executablePath: '/usr/bin/chromium',
    args: ['--disable-gpu', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(3000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  const btn = (name) => page.getByRole('button', { name, exact: true });
  let pages = 0;
  const check = async (label) => {
    const layout = await page.evaluate(() => ({
      excess: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      overflow: [...document.querySelectorAll('button,input,select,dd,dt')]
        .filter((e) => e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.innerText || e.value),
      right: [...document.querySelectorAll('button,input,select')].some(
        (e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1,
      ),
    }));
    assert.deepEqual(layout, { excess: 0, overflow: [], right: false }, `${label} ${JSON.stringify(layout)}`);
    pages++;
  };
  for (const [width, height] of [
    [1440, 1000],
    [390, 844],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    for (const [mode, chain, lang] of [
      ['cel', 'tdma', 'vi'],
      ['modem', 'scpc', 'en'],
      ['buc', 'scpc', 'vi'],
      ['nms', 'tdma', 'en'],
      ['nms', 'scpc', 'vi'],
    ]) {
      const key = `${mode}/${chain}/${lang}`;
      await page.goto(`http://127.0.0.1:${server.address().port}/${key}`);
      const control = btn(lang === 'vi' ? 'Điều khiển' : 'Control');
      await control.focus();
      await page.keyboard.press('Enter');
      await page.waitForSelector('nav');
      assert.equal(await control.getAttribute('aria-pressed'), 'true');
      const tabs = page.locator('nav').first().locator('button');
      for (const tab of await tabs.all()) {
        await tab.click();
        await check(`${width} ${key} ${await tab.innerText()}`);
      }
      if (mode === 'modem' || mode === 'buc') {
        const protocols = page.getByRole('group', {
          name: lang === 'vi' ? 'Giao thức quản lý' : 'Management protocol',
        });
        const protocol = (name) => protocols.getByRole('button', { name, exact: true }).click();
        await protocol('SNMP');
        await page.getByRole('region', { name: 'MIB Browser' }).waitFor();
        await check('SNMP');
        await protocol('Telnet');
        const input = page.getByLabel(lang === 'vi' ? 'Lệnh' : 'Command', { exact: true });
        await input.fill(mode === 'modem' ? '<1/TFQ?' : '<1/ATT?');
        await input.press('Enter');
        await page
          .getByRole('log')
          .filter({ hasText: mode === 'modem' ? /TFQ=1200/ : /ATT=00.00/ })
          .waitFor();
        await check('Telnet');
        await protocol('HTTP');
      }
      if (mode === 'nms' && lang === 'vi') {
        await page.getByLabel('Đấu chéo').selectOption('false');
        await btn('Áp dụng').click();
        await check('confirm');
        await btn('Xác nhận').click();
        await btn('Cảnh báo').click();
        await btn('Sai đấu chéo khe thời gian').waitFor();
      }
    }
    console.log({ width, height, pages, errors });
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.close();
}
