import { defineConfig, devices } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { makeWav } from './tests/e2e/media.js';

// 起動時の自動読込（/default-bgm）を確かめるための音声を用意する
const bgm = resolve('test-results/.media/default-bgm.wav');
mkdirSync(resolve('test-results/.media'), { recursive: true });
writeFileSync(bgm, makeWav(3));

const PORT = 4173;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 1000 },
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
  },
  projects: [
    // 開発用のソース（index.html ＋ css/ ＋ js/）
    { name: 'src', use: { appPath: '/index.html' } },
    // 配布用の1ファイル版（npm run build で作る）
    ...(process.env.E2E_DIST ? [{ name: 'dist', use: { appPath: '/dist/ComicCamera.html' } }] : []),
  ],
  webServer: {
    command: `node tools/serve.mjs --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/index.html`,
    reuseExistingServer: !process.env.CI,
    env: { COMIC_CAMERA_BGM: bgm },
  },
});
