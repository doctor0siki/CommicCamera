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
  await expect(page.locator('#audioName')).toHaveText('未設定');
  await expect(page.locator('#defaultAudioStatus')).toHaveCount(0);
  await openImage(page);
  await clickMap(page, 0.5, 0.5);
  expect(await rows(page)).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('1ファイル版はロゴのアイコンを中に埋め込んでいる（別のファイルを読まない）', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'dist', '1ファイル版（npm run build）のときだけ確かめる');
  await page.goto(pathToFileURL(resolve('dist/ComicCamera.html')).href);
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', /^data:image\/png;base64,/);
});

test('1ファイル版は左上のロゴも中に埋め込んでいる', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'dist', '1ファイル版（npm run build）のときだけ確かめる');
  await page.goto(pathToFileURL(resolve('dist/ComicCamera.html')).href);
  const logo = page.locator('header .brand img');
  await expect(logo).toHaveAttribute('src', /^data:image\/png;base64,/);
  expect(await logo.evaluate((img) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
});
