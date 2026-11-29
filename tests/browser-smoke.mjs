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
const page = await browser.newPage({ viewport: { width: 1180, height: 760 }, deviceScaleFactor: 1 });
const consoleErrors = [];
const failedResponses = [];
const pageErrors = [];
page.on('console', (message) => {
  if (message.type() === 'error') {
    const location = message.location();
    consoleErrors.push(`${message.text()}${location.url ? ` (${location.url}:${location.lineNumber})` : ''}`);
  }
});
page.on('requestfailed', (request) => {
  failedResponses.push(`${request.failure()?.errorText ?? 'request failed'} ${request.url()}`);
});
page.on('response', (response) => {
  if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`);
});
page.on('pageerror', (error) => pageErrors.push(error.message));

try {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.locator('#game-canvas').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#fatal-error').isHidden(), true, '3D 引擎应成功初始化');
  assert.equal(await page.locator('#start-screen').evaluate((node) => node.classList.contains('screen-layer--visible')), true);
  assert.equal(await page.locator('[data-player="0"][data-character]').count(), 3);
  assert.equal(await page.locator('[data-player="1"][data-weapon]').count(), 3);
  assert.equal(await page.locator('[data-scene]').count(), 3);
  assert.equal(await page.locator('[data-mode="ai"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-difficulty]').count(), 3);
  assert.equal(await page.locator('#character-showcase').isVisible(), true);
  assert.ok(await page.locator('#character-showcase').evaluate((node) => node.clientWidth > 250 && node.clientHeight > 250));
  const modeButton = page.locator('[data-mode="ai"]');
  const modeBounds = await modeButton.boundingBox();
  assert.ok(modeBounds);
  await page.mouse.move(modeBounds.x + modeBounds.width / 2, modeBounds.y + modeBounds.height / 2);
  await page.mouse.down();
  assert.match(await modeButton.getAttribute('class'), /is-pressed/, '按钮按下时应出现缩放反馈');
  assert.equal(await modeButton.locator('.button-ripple').count(), 1, '按钮点击时应出现涟漪');
  await page.mouse.up();
  assert.equal(await modeButton.evaluate((node) => node.classList.contains('is-pressed')), false);
  assert.match(await modeButton.getAttribute('class'), /is-activated/, '按钮释放时应出现确认闪烁');
  await page.screenshot({ path: path.join(outputDirectory, 'mech-arena-setup-verified.png'), timeout: 60000 });

  await page.locator('[data-mode="local"]').click();
  assert.equal(await page.locator('#ai-difficulty-section').isHidden(), true);
  await page.locator('[data-player="0"][data-weapon="blade"]').click();
  await page.locator('[data-player-tab="1"]').click();
  await page.locator('[data-player="1"][data-character="bastion"]').click();
  await page.locator('[data-scene="glacier"]').click();
  await page.waitForFunction(() => document.querySelector('#p1-weapon')?.textContent === '离子刃');
  await page.waitForFunction(() => document.querySelector('#p2-name')?.textContent === '堡垒重装');
  await page.waitForFunction(() => document.querySelector('#arena-tag')?.textContent?.includes('极地冰环'));
  assert.equal(await page.locator('#p2-label').textContent(), 'P2 / BASTION');
  assert.match(await page.locator('#arena-tag').textContent(), /极地冰环/);
  assert.equal(await page.locator('#p2-control-keys').isVisible(), true);

  await page.getByRole('button', { name: '启动双人对战' }).click();
  await page.waitForFunction(() => document.querySelector('#announcement')?.textContent === 'FIGHT', null, { timeout: 120000 });

  let healthAfterLight = 115;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await page.keyboard.down('w');
    await page.keyboard.down('ArrowDown');
    await page.waitForTimeout(2000);
    await page.keyboard.up('w');
    await page.keyboard.up('ArrowDown');
    await page.keyboard.press('j');
    await page.waitForTimeout(2000);
    healthAfterLight = Number(await page.locator('#p2-health-text').textContent());
    if (healthAfterLight < 115) break;
  }
  assert.ok(healthAfterLight < 115, `轻击应造成伤害，实际 P2 血量 ${healthAfterLight}`);

  let healthAfterGuard = healthAfterLight;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await page.keyboard.down('3');
    await page.waitForTimeout(500);
    await page.keyboard.press('k');
    await page.waitForTimeout(2500);
    await page.keyboard.up('3');
    healthAfterGuard = Number(await page.locator('#p2-health-text').textContent());
    if (healthAfterGuard < healthAfterLight) break;
  }
  assert.ok(healthAfterGuard < healthAfterLight, '重击应命中防御目标并造成伤害');
  assert.ok(healthAfterLight - healthAfterGuard <= 8, '防御应显著减免重击伤害');

  let energyWidth = 100;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await page.keyboard.press('4');
    await page.waitForTimeout(1500);
    energyWidth = Number.parseFloat(await page.locator('#p2-energy').evaluate((node) => node.style.width));
    if (energyWidth < 100) break;
  }
  assert.ok(energyWidth < 100, '闪避应消耗能量');
  await page.screenshot({ path: path.join(outputDirectory, 'mech-arena-gameplay.png'), timeout: 60000 });

  await page.keyboard.press('p');
  assert.equal(await page.locator('#pause-screen').evaluate((node) => node.classList.contains('screen-layer--visible')), true);
  await page.getByRole('button', { name: '继续对战' }).click();
  assert.equal(await page.locator('#pause-screen').evaluate((node) => node.classList.contains('screen-layer--visible')), false);

  await page.keyboard.press('r');
  await page.waitForFunction(() => document.querySelector('#p2-health-text')?.textContent === '115', null, { timeout: 60000 });
  assert.equal(await page.locator('#p1-health-text').textContent(), '100');

  await page.keyboard.press('p');
  await page.getByRole('button', { name: '返回战斗配置' }).click();
  assert.equal(await page.locator('#start-screen').evaluate((node) => node.classList.contains('screen-layer--visible')), true);
  assert.equal(await page.locator('[data-mode="local"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-player="0"][data-weapon="blade"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-player="1"][data-character="bastion"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-scene="glacier"]').getAttribute('aria-pressed'), 'true');

  await page.locator('[data-mode="ai"]').click();
  await page.locator('[data-difficulty="ace"]').click();
  assert.equal(await page.locator('[data-difficulty="ace"]').getAttribute('aria-pressed'), 'true');
  await page.locator('[data-scene="reactor"]').click();
  await page.waitForFunction(() => document.querySelector('#p2-label')?.textContent === 'AI / BASTION');
  await page.waitForFunction(() => document.querySelector('#arena-tag')?.textContent?.includes('赤核反应堆'));
  assert.equal(await page.locator('#p2-control-hint').isVisible(), true);
  await page.getByRole('button', { name: '启动人机对战' }).click();
  await page.waitForFunction(() => document.querySelector('#announcement')?.textContent === 'FIGHT', null, { timeout: 120000 });
  await page.waitForTimeout(1200);
  assert.equal(await page.locator('#p2-label').textContent(), 'AI / BASTION');
  assert.match(await page.locator('#p2-control-hint').textContent(), /王牌难度/);
  const hitColor = await page.evaluate(() => {
    const engine = window.__mech;
    let captured = null;
    const original = engine.effects.hit.bind(engine.effects);
    engine.effects.hit = (position, color, heavy) => {
      captured = color;
      original(position, color, heavy);
    };
    engine.handleEvent({ type: 'hit', player: 1, target: 0, kind: 'light', weapon: 'pulse', damage: 9, position: { x: 0, z: 0 } });
    return captured;
  });
  assert.equal(hitColor, 0x36e6ff, 'AI 命中玩家时，受击特效应使用玩家自己的颜色');
  assert.match(await page.locator('#damage-flash').getAttribute('class'), /damage-flash--p1/);

  assert.deepEqual(pageErrors, [], `页面脚本错误: ${pageErrors.join('; ')}`);
  assert.deepEqual(failedResponses, [], `资源请求失败: ${failedResponses.join('; ')}`);
  assert.deepEqual(consoleErrors, [], `控制台错误: ${consoleErrors.join('; ')}`);

  console.log(JSON.stringify({
    status: 'passed',
    checks: ['WebGL 初始化', '作战终端首页', '3D 角色展台', 'AI 难度选择', '赛前模式/角色/武器/场景选择', '实时配置预览', '本地双人战斗', '轻击伤害', '防御减伤', '闪避能量', '暂停/继续', '重开', '返回配置', 'AI 模式', '受击特效归属'],
    healthAfterLight,
    healthAfterGuard,
    p2EnergyAfterDodge: energyWidth,
    screenshots: ['mech-arena-setup-verified.png', 'mech-arena-gameplay.png'],
  }, null, 2));
} finally {
  await browser.close();
}
