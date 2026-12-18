import { test as base, expect } from '@playwright/test';
import { makePng, makeWav } from './media.js';

export const test = base.extend({
  appPath: ['/index.html', { option: true }],
  /** ページを開き、コンソールのエラーを集める */
  app: async ({ page, appPath }, use) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    // 外部（別のオリジン）への通信を集める。data: / blob: と同じオリジンだけが許される
    const external = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (u.protocol === 'data:' || u.protocol === 'blob:' || u.protocol === 'file:') return;
      if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') external.push(r.url());
    });
    await page.goto(appPath);
    await use({ page, errors, external });
  },
});
export { expect };

/** 画像を開く（既定 320×180） */
export async function openImage(page, w = 320, h = 180, name = 'test.png') {
  await page.locator('#imageFile').setInputFiles({ name, mimeType: 'image/png', buffer: makePng(w, h) });
  await expect(page.locator('#mapInfo')).toContainText(`元画像 ${w} × ${h} px`);
}

/** BGM を開く */
export async function openAudio(page, seconds = 2, name = 'bgm.wav') {
  await page.locator('#audioFile').setInputFiles({ name, mimeType: 'audio/wav', buffer: makeWav(seconds) });
  await expect(page.locator('#audioName')).toHaveText(name);
}

/** 地図（カメラ経路）上の比率 (fx, fy) をクリックする */
export async function clickMap(page, fx, fy) {
  const box = await page.locator('#map').boundingBox();
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
}

/** キーフレーム一覧の各行の値（開始時刻など）を取る */
export async function rows(page) {
  return page
    .locator('#points tr')
    .evaluateAll((trs) => trs.map((tr) => [...tr.children].slice(0, 8).map((td) => td.textContent)));
}

export async function startTimes(page) {
  return (await rows(page)).map((r) => r[1]);
}
