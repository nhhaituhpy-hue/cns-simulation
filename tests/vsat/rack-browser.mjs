// Component-only headed QA; no route, account or network service required.
// DISPLAY=:1 node tests/vsat/rack-browser.mjs [screenshot-directory]
import { build } from 'esbuild';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const output = process.argv[2];
if (output) await mkdir(output, { recursive: true });
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    loader: 'tsx',
    contents: `
import {createRoot} from 'react-dom/client';
import {useReducer,useState} from 'react';
import {Rack} from './src/modules/operations/vsat/Rack';
import {initial,snapshot,transition} from './src/modules/operations/vsat/engine';
const root=createRoot(document.getElementById('rack'));
function Bench({panel,chain,lang}){
  const [state,send]=useReducer(transition,initial({chain}));
  const [mode,setMode]=useState(panel);
  const [selected,select]=useState('');
  return <Rack mode={mode} key={mode} selected={selected} lang={lang} state={state} send={send}
    view={snapshot(state)} select={select} open={(next,id)=>{select(id);setMode(next)}} disabled={false}/>;
}
window.mount=(panel,chain,lang)=>root.render(<Bench key={panel+chain+lang} {...{panel,chain,lang}}/>);
`,
  },
  jsx: 'automatic',
  bundle: true,
  write: false,
  loader: { '.module.css': 'local-css' },
  outdir: 'out',
});
const browser = await chromium.launch({
  headless: false,
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--disable-dev-shm-usage', '--disable-gpu'],
});
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.setContent(
    '<!doctype html><html><head><style>*{box-sizing:border-box}body{background:#091522;margin:0;padding:16px;font:14px Arial,sans-serif}</style></head><body><div id="rack"></div></body></html>',
  );
  for (const file of bundle.outputFiles) {
    if (file.path.endsWith('css')) await page.addStyleTag({ content: file.text });
    else await page.addScriptTag({ content: file.text });
  }
  const btn = (name) => page.getByRole('button', { name, exact: true });
  async function mount(panel, chain, lang) {
    await page.evaluate(
      async (args) => {
        window.mount(...args);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      },
      [panel, chain, lang],
    );
  }
  const overflows = [];
  let screens = 0;
  for (const [width, height] of [
    [1440, 1000],
    [390, 844],
    [320, 568],
    [942, 800],
    [660, 800],
  ]) {
    await page.setViewportSize({ width, height });
    for (const lang of ['vi', 'en'])
      for (const chain of ['scpc', 'tdma'])
        for (const panel of chain === 'scpc' ? ['rack', 'rear', 'mp', 'cdm'] : ['rack', 'rear']) {
          await mount(panel, chain, lang);
          const name = [panel, chain, width, lang].join('-');
          const overflow = await page.evaluate(() =>
            [...document.querySelectorAll('body,section,button,button>span,div')]
              .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2)
              .map((el) => [el.className, el.clientWidth, el.scrollWidth]),
          );
          if (overflow.length) overflows.push({ name, overflow });
          assert.ok((await page.locator('button').count()) > 1, name);
          if (output && lang === 'vi' && [1440, 390, 320].includes(width))
            await page.screenshot({ path: join(output, name + '.png'), fullPage: true });
          screens++;
        }
  }
  console.log({ screens, overflows: overflows.length, examples: JSON.stringify(overflows.slice(0, 6)) });
  await mount('cdm', 'scpc', 'en');
  await btn('CDM-570AL VFD').focus();
  for (const key of ['Enter', 'Enter', 'ArrowRight', 'ArrowRight', 'Enter']) await page.keyboard.press(key);
  await btn('On/Off').click({ timeout: 2000 });
  await btn('DOWN').click();
  await btn('ENTER').click();
  await page.getByRole('img', { name: 'Tx TRAFFIC: off' }).waitFor({ timeout: 2000 });
  await mount('rear', 'tdma', 'en');
  await btn('Disconnect RX1 · LNB → RX1').click({ timeout: 2000 });
  await page.getByText(/RX · UNLOCK/).waitFor({ timeout: 2000 });
  await mount('mp', 'scpc', 'vi');
  await page.getByLabel('Cấp quyền').selectOption('admin');
  await btn('2. Cấu hình').click({ timeout: 2000 });
  await btn('2. Hệ thống').click({ timeout: 2000 });
  await btn('3. Gán khe thời gian').click({ timeout: 2000 });
  await btn('1. Khe thời gian đầu').click({ timeout: 2000 });
  await btn('UP').click();
  await btn('ENTER').click();
  await page.getByRole('img', { name: /ALARM: đỏ/ }).waitFor({ timeout: 2000 });
  console.log('Carrier OFF, RX1 unplug, TS change ok; console/page errors:', errors);
  assert.equal(errors.length, 0);
  assert.equal(overflows.length, 0);
} finally {
  await browser.close();
}
