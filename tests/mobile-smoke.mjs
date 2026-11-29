import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const baseUrl = process.env.BASE_URL ?? 'http://localhost:5199/?countdown=1&lowfx=1&debug';
const chromeCandidates = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const executablePath = chromeCandidates.find((candidate) => existsSync(candidate));
assert.ok(executablePath, '未找到本机 Chrome/Edge，请通过 CHROME_PATH 指定浏览器可执行文件。');

const outputDirectory = fileURLToPath(new URL('../../outputs/', import.meta.url));
await mkdir(outputDirectory, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars'],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const page = await context.newPage();
const client = await context.newCDPSession(page);
const consoleErrors = [];
const failedResponses = [];
const pageErrors = [];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('response', (response) => {
  if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`);
});
page.on('pageerror', (error) => pageErrors.push(error.message));

const touchStart = async (x, y) => {
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y, radiusX: 3, radiusY: 3, force: 1, id: 1 }],
  });
};
const touchMove = async (x, y) => {
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x, y, radiusX: 3, radiusY: 3, force: 1, id: 1 }],
  });
};
const touchEnd = async () => {
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};

try {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.locator('#game-canvas').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#fatal-error').isHidden(), true, '手机视口应成功初始化 3D 引擎');
  assert.equal(await page.locator('#orientation-gate').isVisible(), true, '手机竖屏应显示横屏提示');
  assert.equal(await page.evaluate(() => document.body.classList.contains('orientation-blocked')), true);
  await page.screenshot({ path: path.join(outputDirectory, 'mech-arena-mobile-portrait-gate.png'), timeout: 60000 });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.locator('#orientation-gate').waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.body.classList.contains('orientation-blocked')), false, '横屏后应解除旋转限制');
  assert.equal(await page.locator('#start-screen').evaluate((node) => node.classList.contains('screen-layer--visible')), true);
  assert.equal(await page.locator('.mobile-play-note').isVisible(), false, '横屏配置页应使用紧凑布局');
  assert.ok(Number(await page.evaluate(() => document.body.dataset.renderScale)) >= 1.25, '移动端应采用清晰渲染分辨率');
  assert.equal(await page.locator('#touch-controls').isHidden(), true, '配置页不应显示战斗触控键');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, '手机配置页不应横向溢出');
  assert.match(await page.locator('#active-player-role').textContent(), /摇杆/);
  await page.screenshot({ path: path.join(outputDirectory, 'mech-arena-mobile-landscape-setup.png'), timeout: 60000 });

  await page.locator('[data-difficulty="rookie"]').tap();
  const startButton = await page.locator('#start-button').boundingBox();
  assert.ok(startButton);
  assert.equal(await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('#start-button')), {
    x: startButton.x + startButton.width / 2,
    y: startButton.y + startButton.height / 2,
  }), true, '启动按钮不应被站点标识遮挡');
  await page.getByRole('button', { name: '启动人机对战' }).tap();
  await page.waitForFunction(() => document.querySelector('#announcement')?.textContent === 'FIGHT', null, { timeout: 120000 });
  assert.equal(await page.locator('#touch-controls').isVisible(), true, '战斗开始后应显示触控操作');
  assert.equal(await page.evaluate(() => document.body.classList.contains('combat-active')), true);
  for (const action of ['light', 'heavy', 'guard', 'dodge']) {
    const box = await page.locator(`[data-touch-action="${action}"]`).boundingBox();
    assert.ok(box);
    assert.ok(box.width >= 64 && box.height >= 64, `${action} 触控键应足够大`);
    const hittable = await page.evaluate(({ x, y, action }) => {
      return document.elementFromPoint(x, y)?.closest('[data-touch-action]')?.getAttribute('data-touch-action') === action;
    }, { x: box.x + box.width / 2, y: box.y + box.height / 2, action });
    assert.equal(hittable, true, `${action} 触控键不应被其他元素遮挡`);
  }

  const startPosition = await page.evaluate(() => ({ ...window.__mech.simulation.fighters[0].position }));
  const stick = await page.locator('#touch-stick').boundingBox();
  assert.ok(stick);
  assert.ok(stick.width >= 130 && stick.height >= 130, '虚拟摇杆应足够大');
  const stickCenter = { x: stick.x + stick.width / 2, y: stick.y + stick.height / 2 };
  await touchStart(stickCenter.x, stickCenter.y);
  await touchMove(stickCenter.x + 34, stickCenter.y);
  await page.waitForTimeout(700);
  await touchEnd();
  const movedPosition = await page.evaluate(() => ({ ...window.__mech.simulation.fighters[0].position }));
  assert.ok(Math.hypot(movedPosition.x - startPosition.x, movedPosition.z - startPosition.z) > 0.2, '虚拟摇杆应驱动机甲移动');

  await page.waitForFunction(() => {
    const fighter = window.__mech.simulation.fighters[0];
    return ['idle', 'run', 'guard'].includes(fighter.state) && fighter.lightCooldown <= 0;
  }, null, { timeout: 5000 });
  const lightButton = await page.locator('[data-touch-action="light"]').boundingBox();
  assert.ok(lightButton);
  await touchStart(lightButton.x + lightButton.width / 2, lightButton.y + lightButton.height / 2);
  assert.equal(await page.locator('[data-touch-action="light"]').evaluate((node) => node.classList.contains('is-active')), true, '触控轻击应进入按下状态');
  await page.waitForFunction(() => {
    const fighter = window.__mech.simulation.fighters[0];
    return fighter.state === 'light' || fighter.lightCooldown > 0;
  }, null, { timeout: 3000 });
  await touchEnd();
  await page.waitForFunction(() => {
    const fighter = window.__mech.simulation.fighters[0];
    return ['idle', 'run'].includes(fighter.state) && fighter.lightCooldown <= 0;
  }, null, { timeout: 10000 });

  const guardButton = await page.locator('[data-touch-action="guard"]').boundingBox();
  assert.ok(guardButton);
  await touchStart(guardButton.x + guardButton.width / 2, guardButton.y + guardButton.height / 2);
  await page.waitForFunction(() => window.__mech.simulation.fighters[0].state === 'guard', null, { timeout: 3000 });
  await touchEnd();
  await page.waitForFunction(() => window.__mech.simulation.fighters[0].state !== 'guard', null, { timeout: 3000 });

  const dodgeButton = await page.locator('[data-touch-action="dodge"]').boundingBox();
  assert.ok(dodgeButton);
  await page.waitForFunction(() => {
    const fighter = window.__mech.simulation.fighters[0];
    return (fighter.state === 'idle' || fighter.state === 'run') && fighter.dodgeCooldown <= 0;
  }, null, { timeout: 5000 });
  await touchStart(dodgeButton.x + dodgeButton.width / 2, dodgeButton.y + dodgeButton.height / 2);
  assert.equal(await page.locator('[data-touch-action="dodge"]').evaluate((node) => node.classList.contains('is-active')), true, '触控闪避应进入按下状态');
  await page.waitForTimeout(250);
  await touchEnd();
  let dodgeAccepted = await page.evaluate(() => {
    const fighter = window.__mech.simulation.fighters[0];
    return fighter.energy < 90 || fighter.dodgeCooldown > 0 || fighter.state === 'dodge';
  });
  for (let attempt = 0; attempt < 2 && !dodgeAccepted; attempt += 1) {
    await page.waitForFunction(() => {
      const fighter = window.__mech.simulation.fighters[0];
      return (fighter.state === 'idle' || fighter.state === 'run') && fighter.dodgeCooldown <= 0;
    }, null, { timeout: 5000 });
    await touchStart(dodgeButton.x + dodgeButton.width / 2, dodgeButton.y + dodgeButton.height / 2);
    await page.waitForTimeout(250);
    await touchEnd();
    dodgeAccepted = await page.evaluate(() => {
      const fighter = window.__mech.simulation.fighters[0];
      return fighter.energy < 90 || fighter.dodgeCooldown > 0 || fighter.state === 'dodge';
    });
  }
  assert.equal(dodgeAccepted, true, '触控闪避应消耗能量或进入冷却');
  await page.screenshot({ path: path.join(outputDirectory, 'mech-arena-mobile-landscape-gameplay.png'), timeout: 60000 });

  await page.locator('#pause-button').tap();
  assert.equal(await page.locator('#pause-screen').evaluate((node) => node.classList.contains('screen-layer--visible')), true);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#touch-controls')).opacity === '0', null, { timeout: 3000 });
  await page.getByRole('button', { name: '继续对战' }).tap();
  assert.equal(await page.locator('#pause-screen').evaluate((node) => node.classList.contains('screen-layer--visible')), false);

  await page.locator('#pause-button').tap();
  await page.getByRole('button', { name: '返回战斗配置' }).tap();
  assert.equal(await page.locator('#start-screen').evaluate((node) => node.classList.contains('screen-layer--visible')), true);
  assert.equal(await page.locator('#touch-controls').isHidden(), true);

  assert.deepEqual(pageErrors, [], `页面脚本错误: ${pageErrors.join('; ')}`);
  assert.deepEqual(failedResponses, [], `资源请求失败: ${failedResponses.join('; ')}`);
  assert.deepEqual(consoleErrors, [], `控制台错误: ${consoleErrors.join('; ')}`);

  console.log(JSON.stringify({
    status: 'passed',
    checks: ['竖屏旋转提示', '横屏解除限制', '清晰渲染分辨率', '手机配置页', '无横向溢出', '人机开局', '虚拟摇杆移动', '触控轻击', '按住防御', '触控闪避', '暂停/继续', '返回配置'],
    screenshots: ['mech-arena-mobile-portrait-gate.png', 'mech-arena-mobile-landscape-setup.png', 'mech-arena-mobile-landscape-gameplay.png'],
  }, null, 2));
} finally {
  await browser.close();
}
