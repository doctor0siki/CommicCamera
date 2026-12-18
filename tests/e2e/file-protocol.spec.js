// 配布用の1ファイル版を、サーバーを通さず file:// で直接開いても使えること
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { test, expect } from '@playwright/test';
import { openImage, clickMap, rows } from './fixtures.js';

test('1ファイル版は file:// で開いても編集できる', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'dist', '1ファイル版（npm run build）のときだけ確かめる');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL(resolve('dist/ComicCamera.html')).href);
  await expect(page.locator('#defaultAudioStatus')).toHaveText('自動BGMは起動ランチャーから利用できます');
  await openImage(page);
  await clickMap(page, 0.5, 0.5);
  expect(await rows(page)).toHaveLength(1);
  expect(errors).toEqual([]);
});
