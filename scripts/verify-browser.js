#!/usr/bin/env node
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const DEMO_PORT = Number(process.env.PORT || 41731);
const BASE = 'http://127.0.0.1:' + DEMO_PORT;

function decodePng(buf) {
  if (buf[0] !== 137) throw new Error('not png');
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 6;
  const idat = [];
  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.slice(offset + 4, offset + 8).toString('ascii');
    const data = buf.slice(offset + 8, offset + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    offset += 12 + len;
  }
  const inflated = zlib.inflateSync(Buffer.concat(idat));
  const bpp = colorType === 2 ? 3 : 4;
  const stride = width * bpp;
  const rgba = Buffer.alloc(width * height * 4);
  let src = 0;
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 1) {
    const filter = inflated[src];
    src += 1;
    const row = inflated.slice(src, src + stride);
    src += stride;
    const out = Buffer.alloc(stride);
    for (let i = 0; i < stride; i += 1) {
      const left = i >= bpp ? out[i - bpp] : 0;
      const up = prev[i];
      const upLeft = i >= bpp ? prev[i - bpp] : 0;
      let val = row[i];
      if (filter === 1) val = (val + left) & 255;
      else if (filter === 2) val = (val + up) & 255;
      else if (filter === 3) val = (val + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        const pr = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
        val = (val + pr) & 255;
      }
      out[i] = val;
    }
    out.copy(rgba, y * stride);
    prev = out;
  }
  return { width, height, rgba, bpp };
}

function pixel(png, x, y) {
  const bpp = png.bpp || 4;
  const i = (Math.max(0, Math.min(png.height - 1, y)) * png.width + Math.max(0, Math.min(png.width - 1, x))) * bpp;
  return [png.rgba[i], png.rgba[i + 1], png.rgba[i + 2]];
}

async function sample(page, selector) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error('missing box ' + selector);
  const buf = await page.screenshot({ type: 'png' });
  const png = decodePng(buf);
  const x = Math.round(box.x + Math.min(24, box.width / 4));
  const y = Math.round(box.y + Math.min(24, box.height / 4));
  return { rgb: pixel(png, x, y), box };
}

function waitForServer(url, timeoutMs) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      http
        .get(url, (res) => {
          res.resume();
          resolve();
        })
        .on('error', () => {
          if (Date.now() - start > timeoutMs) reject(new Error('demo server timeout'));
          else setTimeout(tick, 100);
        });
    };
    tick();
  });
}

async function getExtensionId(context) {
  let sw = context.serviceWorkers()[0];
  if (!sw) {
    const warmup = context.pages()[0] || (await context.newPage());
    await warmup.goto('about:blank');
    sw = context.serviceWorkers()[0];
  }
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 20000 });
  return new URL(sw.url()).host;
}

const SCRIPT_FILES = [
  'lib/ns.js',
  'lib/domains.js',
  'lib/geometry.js',
  'lib/select-rules.js',
  'lib/state.js',
  'lib/theme.js',
  'lib/detect.js',
  'lib/overlay.js',
  'data/rules-data.js',
  'content.js',
];

async function installChromeShim(page) {
  await page.evaluate(() => {
    if (window.__cbSend) return;
    const storageListeners = [];
    const messageListeners = [];
    const store = { density: 10 };
    window.chrome = {
      storage: {
        local: {
          get(keys, cb) {
            const out = {};
            const list =
              keys == null
                ? Object.keys(store)
                : Array.isArray(keys)
                  ? keys
                  : typeof keys === 'string'
                    ? [keys]
                    : Object.keys(keys);
            for (const key of list) {
              if (Object.prototype.hasOwnProperty.call(store, key)) out[key] = store[key];
            }
            cb(out);
          },
          set(values, cb) {
            const changes = {};
            for (const [key, value] of Object.entries(values || {})) {
              changes[key] = { oldValue: store[key], newValue: value };
              store[key] = value;
            }
            storageListeners.forEach((fn) => fn(changes, 'local'));
            if (cb) cb();
          },
        },
        onChanged: {
          addListener(fn) {
            storageListeners.push(fn);
          },
        },
      },
      runtime: {
        onMessage: {
          addListener(fn) {
            messageListeners.push(fn);
          },
        },
        lastError: null,
      },
    };
    window.__cbSend = (message) =>
      new Promise((resolve) => {
        let settled = false;
        const sendResponse = (value) => {
          if (settled) return;
          settled = true;
          resolve(value);
        };
        let async = false;
        for (const fn of messageListeners) {
          if (fn(message, {}, sendResponse) === true) async = true;
        }
        if (!async && !settled) resolve(null);
      });
  });
}

async function injectExtension(page) {
  for (const file of SCRIPT_FILES) {
    await page.addScriptTag({ path: path.join(DIST, file) });
  }
}

async function sendPage(page, message) {
  return page.evaluate((payload) => window.__cbSend(payload), message);
}

async function setEnabled(page, enabled, density) {
  await installChromeShim(page);
  if (density != null) {
    await page.evaluate((value) => {
      chrome.storage.local.set({ density: value });
    }, density);
  }
  let status = await sendPage(page, { type: 'cb:getStatus' });
  if (!status) {
    await injectExtension(page);
    status = await sendPage(page, { type: 'cb:getStatus' });
  }
  if (!status) throw new Error('ページへ拡張スクリプトを注入できませんでした');
  if (density != null) {
    await sendPage(page, { type: 'cb:setDensity', density: density });
  }
  const response = await sendPage(page, { type: 'cb:setEnabled', enabled: Boolean(enabled) });
  if (!response) throw new Error('ページの有効状態を切り替えられませんでした');
  await page.waitForTimeout(250);
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

// 新しい描画方針の合格条件:
// 広告以外のコンテンツ要素の内側に data-contents-blocker-veil を置き、
// その幕は要素と一緒にスクロールする。広告要素の内側には幕を置かない。
// 旧方式の data-contents-blocker-host / data-cb-hole は合格条件にしない。
const VEIL = '[data-contents-blocker-veil]';

async function veilCount(page) {
  return page.locator(VEIL).count();
}

async function waitForVeil(page) {
  await page.waitForSelector(VEIL, { timeout: 5000, state: 'attached' });
}

async function waitForNoVeil(page) {
  await page.waitForFunction(() => !document.querySelector('[data-contents-blocker-veil]'), null, { timeout: 5000 });
}

async function assertContentVeiled(page, selector) {
  const result = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return { ok: false, reason: 'missing ' + sel };
    const veil = el.querySelector(':scope > [data-contents-blocker-veil]');
    if (!veil) return { ok: false, reason: sel + ' に直下の幕がありません' };
    const box = el.getBoundingClientRect();
    const cover = veil.getBoundingClientRect();
    const aligned =
      Math.abs(box.left - cover.left) <= 1 &&
      Math.abs(box.top - cover.top) <= 1 &&
      Math.abs(box.width - cover.width) <= 1 &&
      Math.abs(box.height - cover.height) <= 1;
    return { ok: aligned, reason: aligned ? '' : sel + ' の幕が要素とずれています' };
  }, selector);
  assert(result.ok, result.reason);
}

async function assertAdUnveiled(page, selector) {
  const covered = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return true;
    return Boolean(el.querySelector('[data-contents-blocker-veil]'));
  }, selector);
  assert(!covered, selector + ' の広告に幕がかかっています');
}

async function main() {
  if (!fs.existsSync(path.join(DIST, 'manifest.json'))) {
    throw new Error('dist/manifest.json がありません。先に npm run build を実行してください。');
  }

  const server = spawn(process.execPath, [path.join(ROOT, 'scripts', 'demo-server.js')], {
    cwd: ROOT,
    stdio: 'ignore',
    env: Object.assign({}, process.env, { PORT: String(DEMO_PORT) }),
  });
  const results = [];
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-chrome-'));

  try {
    await waitForServer(BASE + '/', 5000);
    const chromePath = [
      process.env.CHROME_PATH,
      '/home/dev/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome',
    ].find((candidate) => candidate && fs.existsSync(candidate));
    const context = await chromium.launchPersistentContext(userData, {
      headless: true,
      executablePath: chromePath,
      ignoreDefaultArgs: ['--disable-extensions'],
      args: [
        '--disable-extensions-except=' + DIST,
        '--load-extension=' + DIST,
        '--no-sandbox',
        '--headless=new',
      ],
      viewport: { width: 1280, height: 800 },
    });
    const extensionId = await getExtensionId(context);
    const page = await context.newPage();
    const step = () => {};

    step('article-off');
    await page.goto(BASE + '/article.html');
    await page.waitForTimeout(300);
    assert((await veilCount(page)) === 0, '初期状態で幕が出ています');
    results.push('初期状態 OFF');

    const beforeAd = await page.locator('#article-ad').boundingBox();
    const beforeSide = await page.locator('#div-gpt-ad-sidebar').boundingBox();
    await page.evaluate(() => {
      window.scrollTo(0, 40);
      document.getElementById('body-text').dataset.keep = '1';
    });
    const scrollBefore = await page.evaluate(() => window.scrollY);

    step('article-on');
    await setEnabled(page, true, 10);
    await page.bringToFront();
    await waitForVeil(page);
    await assertContentVeiled(page, '#headline');
    await assertContentVeiled(page, '#body-text');
    await assertContentVeiled(page, '#article-photo');
    await assertAdUnveiled(page, '#article-ad');
    await assertAdUnveiled(page, '#div-gpt-ad-sidebar');
    const afterAd = await page.locator('#article-ad').boundingBox();
    const afterSide = await page.locator('#div-gpt-ad-sidebar').boundingBox();
    assert(Math.abs(afterAd.x - beforeAd.x) <= 1 && Math.abs(afterAd.y - beforeAd.y) <= 1, '記事内広告の位置が変わりました');
    assert(Math.abs(afterAd.width - beforeAd.width) <= 1 && Math.abs(afterAd.height - beforeAd.height) <= 1, '記事内広告のサイズが変わりました');
    assert(Math.abs(afterSide.width - beforeSide.width) <= 1, '右側広告のサイズが変わりました');
    const scrollAfter = await page.evaluate(() => window.scrollY);
    assert(scrollAfter === scrollBefore, 'スクロール位置が変わりました');
    results.push('記事内広告と右側広告');

    step('toggle-10');
    for (let i = 0; i < 10; i += 1) {
      await setEnabled(page, false, 10);
      await setEnabled(page, true, 10);
    }
    await setEnabled(page, false, 10);
    await page.bringToFront();
    await waitForNoVeil(page);
    assert((await veilCount(page)) === 0, 'OFF 後に幕が残っています');
    const leftover = await page.evaluate(() => document.querySelectorAll('[data-contents-blocker-veil], [data-contents-blocker-wrap], [data-cb-pos]').length);
    assert(leftover === 0, 'DOM に拡張ノードが残っています');
    results.push('ON/OFF 10回と復元');

    step('density');
    await page.goto(BASE + '/density.html');
    await setEnabled(page, true, 10);
    await page.bringToFront();
    await waitForVeil(page);
    await assertContentVeiled(page, '#content-black');
    await assertAdUnveiled(page, '#ad-black');
    const content10 = await sample(page, '#content-black');
    const ad10 = await sample(page, '#ad-black');
    assert(content10.rgb[0] > 210 && content10.rgb[0] < 245, '10% の本文黒が想定外: ' + content10.rgb.join(','));
    assert(ad10.rgb[0] < 20 && ad10.rgb[1] < 20 && ad10.rgb[2] < 20, '広告内の黒が薄くなっています: ' + ad10.rgb.join(','));
    await setEnabled(page, true, 0);
    await page.bringToFront();
    await page.waitForTimeout(400);
    const content0 = await sample(page, '#content-black');
    const ad0 = await sample(page, '#ad-black');
    assert(content0.rgb[0] > 245, '0% で本文が塗りつぶされていません: ' + content0.rgb.join(','));
    assert(ad0.rgb[0] < 20, '0% でも広告の黒が残っていません');
    results.push('濃さ 10% と 0%');

    step('dark');
    await page.goto(BASE + '/dark.html');
    await setEnabled(page, true, 10);
    await page.bringToFront();
    await waitForVeil(page);
    await assertContentVeiled(page, '#content-white');
    await assertAdUnveiled(page, '#dark-ad');
    const darkContent = await sample(page, '#content-white');
    const darkAd = await sample(page, '#dark-ad');
    assert(darkContent.rgb[0] < 50, '暗色ページの本文が黒幕になっていません: ' + darkContent.rgb.join(','));
    assert(darkAd.rgb[0] > 240, '暗色ページの広告が変化しています: ' + darkAd.rgb.join(','));
    results.push('暗色ページ');

    step('empty');
    await page.goto(BASE + '/empty.html');
    await setEnabled(page, true, 10);
    await page.bringToFront();
    await page.waitForTimeout(300);
    assert((await veilCount(page)) === 0, '広告なしページで幕が残っています');
    results.push('空ページ');

    step('delayed');
    await page.goto(BASE + '/delayed.html');
    await setEnabled(page, true, 10);
    await page.waitForTimeout(300);
    assert((await veilCount(page)) === 0, '遅延前に幕があります');
    await page.waitForTimeout(2200);
    await waitForVeil(page);
    await assertAdUnveiled(page, '#delayed-ad');
    await page.click('#remove-last');
    await waitForNoVeil(page);
    assert((await veilCount(page)) === 0, '広告削除後に幕が残っています');
    results.push('遅延広告と削除');

    step('about-ads');
    await page.goto(BASE + '/about-ads.html');
    await setEnabled(page, true, 10);
    await page.waitForTimeout(300);
    assert((await veilCount(page)) === 0, '広告についての記事を誤検出しています');
    results.push('誤検出回避');

    step('scroll');
    await page.goto(BASE + '/scroll.html');
    await setEnabled(page, true, 10);
    await page.bringToFront();
    await waitForVeil(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    await assertContentVeiled(page, '#scroll-middle');
    await assertAdUnveiled(page, '#normal-ad');
    await assertAdUnveiled(page, '#div-gpt-ad-fixed');
    const fixedBefore = await page.locator('#div-gpt-ad-fixed').boundingBox();
    await page.evaluate(() => window.scrollTo(0, 900));
    const alignedRightAfterScroll = await page.evaluate(() => {
      const el = document.getElementById('scroll-middle');
      const veil = el && el.querySelector(':scope > [data-contents-blocker-veil]');
      if (!el || !veil) return false;
      const box = el.getBoundingClientRect();
      const cover = veil.getBoundingClientRect();
      return Math.abs(box.top - cover.top) <= 1 && Math.abs(box.left - cover.left) <= 1;
    });
    assert(alignedRightAfterScroll, 'スクロール直後にコンテンツの幕がずれています');
    const fixedAfter = await page.locator('#div-gpt-ad-fixed').boundingBox();
    assert(Math.abs(fixedAfter.y - fixedBefore.y) <= 1, '固定広告が動きました');
    await assertAdUnveiled(page, '#div-gpt-ad-fixed');
    results.push('スクロール直後の幕の一致');

    step('controls');
    await page.goto(BASE + '/controls.html');
    await setEnabled(page, true, 0);
    await page.bringToFront();
    await waitForVeil(page);
    await assertAdUnveiled(page, '#closable-ad');
    const closeSample = await sample(page, '#close-outside');
    assert(closeSample.rgb[0] < 40, '枠外の閉じるボタンが幕で覆われています: ' + closeSample.rgb.join(','));
    await page.click('#close-outside');
    await page.waitForTimeout(300);
    assert((await page.locator('#closable-ad').count()) === 0, '閉じる操作が効いていません');
    results.push('閉じるボタン');

    step('geometry');
    await page.goto(BASE + '/geometry.html');
    await setEnabled(page, true, 10);
    await page.bringToFront();
    await page.waitForTimeout(500);
    const slide1 = await page.locator('#slide-ad').boundingBox();
    await page.waitForTimeout(500);
    const slide2 = await page.locator('#slide-ad').boundingBox();
    assert(Math.abs(slide2.x - slide1.x) > 5, '移動広告が動いていません');
    await page.locator('#div-gpt-ad-large').scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const largeSample = await sample(page, '#div-gpt-ad-large');
    assert(largeSample.rgb[2] > 80, '大型広告が薄くなっています: ' + largeSample.rgb.join(','));
    results.push('移動する広告と大型広告');

    step('form');
    await page.goto(BASE + '/form.html');
    await setEnabled(page, true, 10);
    await page.bringToFront();
    await page.fill('#name', '佐藤');
    await page.keyboard.press('Tab');
    const active = await page.evaluate(() => document.activeElement && document.activeElement.id);
    assert(active === 'note', 'Tab 操作が維持されていません: ' + active);
    results.push('入力と Tab');

    step('modal');
    await page.goto(BASE + '/modal.html');
    await setEnabled(page, true, 10);
    await page.bringToFront();
    await page.waitForTimeout(300);
    await page.click('#open-modal');
    await page.waitForTimeout(300);
    await waitForNoVeil(page);
    assert((await veilCount(page)) === 0, 'モーダル中に幕が残っています');
    await page.click('#close-modal');
    await waitForVeil(page);
    assert((await veilCount(page)) > 0, 'モーダル終了後に幕が戻りません');
    results.push('モーダル');

    step('spa');
    await page.goto(BASE + '/spa.html');
    await setEnabled(page, true, 10);
    await page.bringToFront();
    await waitForVeil(page);
    await assertAdUnveiled(page, '#spa-ad');
    await page.click('[data-spa-link="b"]');
    await waitForNoVeil(page);
    assert((await veilCount(page)) === 0, 'SPA ページ B で幕が残っています');
    results.push('SPA');

    step('yahoo-demo');
    await page.goto(BASE + '/yahoo.html');
    await setEnabled(page, true, 10);
    await page.bringToFront();
    await waitForVeil(page);
    await assertContentVeiled(page, '#yahoo-body');
    await assertAdUnveiled(page, '#yahoo-feed-ad a');
    await assertAdUnveiled(page, '#yads_local_ad_frame');
    results.push('Yahoo風広告');

    step('reload-off');
    await page.goto(BASE + '/article.html');
    await setEnabled(page, true, 10);
    await waitForVeil(page);
    await page.reload();
    await page.waitForTimeout(300);
    assert((await veilCount(page)) === 0, '再読み込み後も表示加工が残っています');
    results.push('再読み込み後は無効');

    step('other-tab');
    await page.goto(BASE + '/article.html');
    await setEnabled(page, true, 10);
    await waitForVeil(page);
    const other = await context.newPage();
    await other.goto(BASE + '/article.html');
    await other.waitForTimeout(300);
    assert((await veilCount(other)) === 0, '別タブに表示加工が波及しています');
    await other.close();
    results.push('別タブ非適用');

    const popup = await context.newPage();
    await popup.goto('chrome-extension://' + extensionId + '/popup.html');
    await popup.waitForTimeout(300);
    const note = await popup.locator('.note').textContent();
    assert(note.includes('薄い部分もクリックできます'), '注意書きがありません');
    assert(note.includes('広告の通信は遮断しません'), '非遮断の説明がありません');
    const toggleLabel = await popup.locator('.toggle-label').textContent();
    assert(toggleLabel.includes('コンテンツをブロック'), '切替ラベルが想定外です');
    await popup.close();
    results.push('ポップアップ表示');

    step('unsupported');
    const unsupported = await context.newPage();
    await unsupported.goto('chrome-extension://' + extensionId + '/popup.html');
    await unsupported.waitForFunction(() => {
      const text = document.getElementById('status') && document.getElementById('status').textContent;
      return text && text !== '状態を確認しています';
    }, null, { timeout: 5000 });
    const unsupportedStatus = await unsupported.locator('#status').textContent();
    assert(
      unsupportedStatus.includes('使えません'),
      '対象外ページの状態表示がありません: ' + unsupportedStatus
    );
    await unsupported.close();
    results.push('対象外ページの状態表示');

    await context.close();
    console.log('ブラウザ確認に成功しました');
    results.forEach((item) => console.log(' -', item));
  } finally {
    server.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('ブラウザ確認に失敗しました:', err.message);
  process.exit(1);
});
