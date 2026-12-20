// 画面の動きを固めるテスト。id は画面の部品を指すので、変えるときはここも直す
import { readFile } from 'node:fs/promises';
import { test, expect, openImage, openAudio, clickMap, rows, startTimes } from './fixtures.js';
import { makePng, makeBeatWav } from './media.js';

test.describe('起動', () => {
  test('エラーなく開き、書き出し形式を表示する', async ({ app: { page, errors } }) => {
    await expect(page).toHaveTitle(/Comic Camera/);
    await expect(page.locator('#format')).toHaveText(/MP4 対応|WebM 対応|書き出し非対応/);
    expect(errors).toEqual([]);
  });

  test('画像が無いときは開くよう案内し、地点の設定は押せない', async ({ app: { page } }) => {
    await expect(page.locator('#mapInfo')).toHaveText('画像が未設定です。「漫画の画像を開く」から開いてください');
    await expect(page.locator('#mapEmpty')).toBeVisible();
    // 上の帯に画像のボタンは置かない（開くのは地図の案内、差し替えは地図の下の一覧）
    await expect(page.locator('#openImage')).toHaveCount(0);
    await expect(page.locator('#pointTitle')).toHaveText('地点を選択');
    await expect(page.locator('#zoom')).toBeDisabled();
    // 初期 BPM 120 の4分音符
    await expect(page.locator('#bpm')).toHaveValue('120');
    await expect(page.locator('#beatInfo')).toHaveText('格子 0.500 秒');
    await expect(page.getByRole('button', { name: '4分音符' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#quantize')).toBeChecked();
  });

  test('起動しても BGM は自動で読み込まない（「BGMを開く」から選ぶ）', async ({ app: { page, errors } }) => {
    const asked = [];
    page.on('request', (r) => asked.push(new URL(r.url()).pathname));
    await page.reload();
    await page.waitForTimeout(500);
    await expect(page.locator('#audioName')).toHaveText('未設定');
    await expect(page.locator('#defaultAudioStatus')).toHaveCount(0);
    expect(asked.filter((p) => p.includes('default-bgm'))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('タブのアイコンにロゴが出る', async ({ app: { page } }) => {
    const href = await page.locator('link[rel="icon"]').getAttribute('href');
    expect(href).toBeTruthy();
    // ページの CSP のもとで実際に読み込めること
    const width = await page.evaluate(
      (src) =>
        new Promise((done) => {
          const img = new Image();
          img.onload = () => done(img.naturalWidth);
          img.onerror = () => done(0);
          img.src = src;
        }),
      href,
    );
    expect(width).toBeGreaterThan(0);
  });

  test('左上の名前はロゴの画像で出す', async ({ app: { page } }) => {
    const logo = page.locator('header .brand img');
    await expect(logo).toBeVisible();
    await expect(logo).toHaveAttribute('alt', 'Comic Camera');
    await expect(page.getByRole('heading', { level: 1, name: 'Comic Camera' })).toBeVisible();
    await expect(page.locator('header .brand')).toHaveText('');
    expect(await logo.evaluate((img) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  });

  test('作品固有の名前が画面に残っていない', async ({ app: { page } }) => {
    await expect(page.locator('body')).not.toContainText(/tenno/i);
  });

  test('外部へ通信しない（CSP で外部の読み込みを止めている）', async ({ app: { page, errors, external } }) => {
    await openImage(page);
    const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    expect(csp).toContain("default-src 'none'");
    expect(csp).not.toContain('unsafe-inline');
    // 通信はブラウザの中のデータ（data: と blob:）だけ。自分のサーバーへも通信しない
    expect(csp).toContain('connect-src data: blob:;');
    // ここまでの操作で外部への通信は無い
    expect(external).toEqual([]);
    // 外部の画像を読もうとすると CSP が止める
    const violated = await page.evaluate(
      () =>
        new Promise((ok) => {
          document.addEventListener('securitypolicyviolation', (e) => ok(e.blockedURI), { once: true });
          const i = new Image();
          i.src = 'https://example.com/x.png';
          setTimeout(() => ok(null), 3000);
        }),
    );
    expect(violated).toContain('example.com');
    expect(errors.filter((e) => !e.includes('example.com'))).toEqual([]);
  });
});

test.describe('画面の部品', () => {
  test('プレビューは地点と BGM の2列ぶんの幅で上に置き、地点と BGM は同じ高さで並べる', async ({ app: { page } }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await expect(page.locator('[role=tab]')).toHaveCount(0);
    const box = async (sel) => page.locator(sel).boundingBox();
    const map = await box('.map-panel'),
      point = await box('#panePoint'),
      preview = await box('#previewPanel'),
      bgm = await box('#paneAudio'),
      timeline = await box('.timeline');
    expect(map.x).toBeLessThan(point.x);
    expect(point.x).toBeLessThan(bgm.x);
    // プレビューは地点の左端から BGM の右端まで
    expect(Math.abs(preview.x - point.x)).toBeLessThan(2);
    expect(Math.abs(preview.x + preview.width - (bgm.x + bgm.width))).toBeLessThan(2);
    expect(preview.y + preview.height).toBeLessThan(point.y);
    // 地点と BGM は同じ段・同じ高さ
    expect(Math.abs(point.y - bgm.y)).toBeLessThan(2);
    expect(Math.abs(point.height - bgm.height)).toBeLessThan(2);
    // 「地点を選択」は1行で出す
    const title = await box('#pointTitle');
    expect(title.height).toBeLessThan(32);
    expect(timeline.y).toBeGreaterThan(map.y + map.height - 1);
    // キーフレーム一覧は地図の下（地図のパネルの中）
    await expect(page.locator('.map-panel .keyframes #points')).toHaveCount(1);
    // 地点を増やしても地図のパネルは伸びない（一覧の中でスクロールする）
    await openImage(page);
    await page.locator('#quantize').uncheck();
    for (let i = 0; i < 12; i++) await clickMap(page, 0.1 + i * 0.07, 0.5);
    const after = await box('.map-panel');
    expect(Math.abs(after.height - map.height)).toBeLessThan(2);
  });

  for (const [w, h] of [
    [1440, 900],
    [1512, 860],
    [1920, 1080],
  ]) {
    test(`${w}×${h} の画面に、スクロールせず全部の部品が収まる`, async ({ app: { page } }) => {
      await page.setViewportSize({ width: w, height: h });
      // 地点が30個あるプロジェクトを読み込む
      const points = Array.from({ length: 30 }, (_, i) => ({
        x: (i % 10) / 10,
        y: 0.5,
        z: 350,
        r: 0,
        hold: 0.5,
        travel: 0.5,
      }));
      const image = 'data:image/png;base64,' + makePng(320, 180).toString('base64');
      await page.locator('#projectFile').setInputFiles({
        name: 'many.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ version: 3, images: [image], points })),
      });
      await expect(page.locator('#points tr')).toHaveCount(30);
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(h);
      // キーフレーム一覧は地図のパネルの中に収まり、はみ出さない（一覧の中でスクロールする）
      const panel = await page.locator('.map-panel').boundingBox(),
        list = await page.locator('.map-panel .tablewrap').boundingBox();
      expect(list.y + list.height).toBeLessThanOrEqual(panel.y + panel.height);
      for (const sel of ['.map-panel', '#previewPanel', '#panePoint', '#paneAudio', '.timeline', '#wave', '#map']) {
        const b = await page.locator(sel).boundingBox();
        expect(b.y + b.height, sel).toBeLessThanOrEqual(h);
        expect(b.height, sel).toBeGreaterThan(60);
      }
    });
  }

  test('プレビューを全画面にし、戻せる', async ({ app: { page } }) => {
    await page.locator('#previewFullscreen').click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe('previewPanel');
    await expect(page.locator('#previewFullscreen')).toHaveAttribute('aria-label', '全画面を終了');
    await page.locator('#previewFullscreen').click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
    await expect(page.locator('#previewFullscreen')).toHaveAttribute('aria-label', 'プレビューを全画面にする');
  });

  test('地図の案内ボタンから画像を選べ、開くと案内が消えて地図の下の一覧から差し替えられる', async ({
    app: { page },
  }) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#mapEmpty').click()]);
    expect(chooser.isMultiple()).toBe(false);
    await openImage(page);
    await expect(page.locator('#mapEmpty')).toBeHidden();
    await expect(page.getByRole('button', { name: '画像 1 を差し替え' })).toBeVisible();
  });

  test('書き出しの設定はダイアログで開き、閉じられる', async ({ app: { page } }) => {
    await expect(page.locator('#exportDialog')).toBeHidden();
    await page.locator('#openExport').click();
    await expect(page.locator('#exportDialog')).toBeVisible();
    await expect(page.locator('#res')).toBeVisible();
    await page.locator('#closeExport').click();
    await expect(page.locator('#exportDialog')).toBeHidden();
  });

  test('お知らせは数秒で消える', async ({ app: { page } }) => {
    await openImage(page);
    await expect(page.locator('#status')).toHaveClass(/show/);
    await expect(page.locator('#status')).not.toHaveClass(/show/, { timeout: 8000 });
  });
});

test.describe('画像', () => {
  test('画像を開くと元画像の大きさを表示する', async ({ app: { page } }) => {
    await openImage(page, 320, 180);
    await expect(page.locator('#mapInfo')).toHaveText('元画像 320 × 180 px ｜ 0 地点');
  });

  test('差し替えても地点を保持する', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.3, 0.5);
    await clickMap(page, 0.6, 0.5);
    await openImage(page, 640, 360, 'other.png');
    await expect(page.locator('#mapInfo')).toHaveText('元画像 640 × 360 px ｜ 2 地点');
    await expect(page.locator('#status')).toContainText('画像を差し替えました：other.png');
  });
});

test.describe('地図の表示', () => {
  test('ボタンで拡大・縮小し、「全体」で戻す', async ({ app: { page } }) => {
    await openImage(page);
    await expect(page.locator('#mapZoomText')).toHaveText('100%');
    await page.locator('#mapZoomIn').click();
    await expect(page.locator('#mapZoomText')).toHaveText('150%');
    await page.locator('#mapFit').click();
    await expect(page.locator('#mapZoomText')).toHaveText('100%');
    await page.locator('#mapZoomOut').click();
    await expect(page.locator('#mapZoomText')).toHaveText('75%');
  });

  test('拡大しても、クリックした所に地点が置かれる', async ({ app: { page } }) => {
    await openImage(page);
    await page.locator('#mapZoomIn').click();
    await page.locator('#mapZoomIn').click();
    await expect(page.locator('#mapZoomText')).toHaveText('200%');
    // 中央を中心に 200%：地図の右寄り 3/4 の所は、画像の 62.5% の所
    await clickMap(page, 0.75, 0.5);
    expect((await rows(page))[0][2]).toBe('63% / 50%');
  });

  test('⌘/Ctrl＋ホイールで表示を拡大し、地点の拡大率は変えない', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.5, 0.5);
    const box = await page.locator('#map').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -200);
    await page.keyboard.up('Control');
    await expect(page.locator('#mapZoomText')).not.toHaveText('100%');
    await expect(page.locator('#zoomN')).toHaveValue('350');
  });

  test('ホイールボタンのドラッグで表示を動かせる', async ({ app: { page } }) => {
    await openImage(page);
    await page.locator('#mapZoomIn').click();
    const box = await page.locator('#map').boundingBox();
    const cx = box.x + box.width / 2,
      cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(cx - 100, cy, { steps: 4 });
    await page.mouse.up({ button: 'middle' });
    await expect(page.locator('#points tr')).toHaveCount(0);
    // 表示が左へ動いたので、地図の中央は画像の中央より右になる
    await clickMap(page, 0.5, 0.5);
    const x = parseInt((await rows(page))[0][2]);
    expect(x).toBeGreaterThan(50);
  });
});

test.describe('地図の上の Space', () => {
  test('押して離すだけなら再生、押しながらドラッグなら表示の移動だけ', async ({ app: { page } }) => {
    await openImage(page);
    await openAudio(page, 4);
    await page.locator('#mapZoomIn').click();
    const box = await page.locator('#map').boundingBox();
    const cx = box.x + box.width / 2,
      cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.keyboard.down('Space');
    await page.mouse.down();
    await page.mouse.move(cx - 80, cy, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Space');
    await expect(page.locator('#play')).toHaveAttribute('aria-label', '再生');
    await expect(page.locator('#points tr')).toHaveCount(0);
    await page.keyboard.press('Space');
    await expect(page.locator('#play')).toHaveAttribute('aria-label', '一時停止');
  });
});

test.describe('枠の回転', () => {
  /** 中央の地点（320×180・350%）の回転つまみの画面上の位置 */
  async function handleOf(page) {
    const box = await page.locator('#map').boundingBox();
    const k = 1280 / box.width,
      cx = box.x + box.width / 2,
      cy = box.y + box.height / 2;
    // 枠の高さ（canvas 上）＝ 720 / 14 / 180 × 720。上辺からさらに 22px 外につまみ
    const half = ((720 / 14 / 180) * 720) / 2 / k;
    return { cx, cy, hx: cx, hy: cy - half - 22 };
  }

  test('枠のつまみをドラッグして回す', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.5, 0.5);
    const { cx, cy, hx, hy } = await handleOf(page);
    await page.mouse.move(hx, hy);
    await page.mouse.down();
    const rad = (20 * Math.PI) / 180;
    await page.mouse.move(cx - 120 * Math.sin(rad), cy - 120 * Math.cos(rad), { steps: 5 });
    await page.mouse.up();
    await expect(page.locator('#rotationN')).toHaveValue('20');
    expect((await rows(page)).length).toBe(1);
    // Undo 1回で戻る
    await page.locator('#undo').click();
    await expect(page.locator('#rotationN')).toHaveValue('0');
  });

  test('つまみをぐるっと回すと 180° を越えて回り、360° で止まる。Shift で 5° 刻み', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.5, 0.5);
    const { cx, cy, hx, hy } = await handleOf(page);
    await page.mouse.move(hx, hy);
    await page.mouse.down();
    await page.mouse.move(cx - 150, cy, { steps: 5 });
    await expect(page.locator('#rotationN')).toHaveValue('90');
    // 左回りに 30° ずつ1周半まわす（90° → 540° のつもりでも 360° で止まる）
    for (let d = 120; d <= 540; d += 30) {
      const rad = (d * Math.PI) / 180;
      await page.mouse.move(cx - 150 * Math.sin(rad), cy - 150 * Math.cos(rad));
      if (d === 270) await expect(page.locator('#rotationN')).toHaveValue('270');
    }
    await page.mouse.up();
    await expect(page.locator('#rotationN')).toHaveValue('360');
    await page.locator('#undo').click();
    await page.mouse.move(hx, hy);
    await page.mouse.down();
    await page.keyboard.down('Shift');
    const rad = (12 * Math.PI) / 180;
    await page.mouse.move(cx + 120 * Math.sin(rad), cy - 120 * Math.cos(rad), { steps: 5 });
    await page.keyboard.up('Shift');
    await page.mouse.up();
    await expect(page.locator('#rotationN')).toHaveValue('-10');
  });
});

test.describe('キーフレーム', () => {
  test('地図をクリックすると地点が増え、いちばん近い拍に吸い付く', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.25, 0.5);
    await clickMap(page, 0.5, 0.5);
    await clickMap(page, 0.75, 0.5);
    const r = await rows(page);
    expect(r.map((x) => x[0])).toEqual(['1', '2', '3']);
    expect(r[0][2]).toBe('25% / 50%');
    expect(r[0][3]).toBe('350%');
    // 停止0.6＋移動0.5 = 1.1秒後を、BPM 120 の4分音符（0.5秒）の格子に吸い付ける
    expect(await startTimes(page)).toEqual(['0.00 s', '1.00 s', '2.00 s']);
    await expect(page.locator('#mapInfo')).toContainText('3 地点');
  });

  test('クオンタイズを外すと停止0.6秒＋移動0.5秒で並ぶ', async ({ app: { page } }) => {
    await openImage(page);
    await page.locator('#quantize').uncheck();
    await clickMap(page, 0.25, 0.5);
    await clickMap(page, 0.5, 0.5);
    await clickMap(page, 0.75, 0.5);
    expect(await startTimes(page)).toEqual(['0.00 s', '1.10 s', '2.20 s']);
  });

  test('一覧から削除しても他の地点の開始時刻を保持する', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.25, 0.5);
    await clickMap(page, 0.5, 0.5);
    await clickMap(page, 0.75, 0.5);
    await page.locator('#points tr').nth(1).getByRole('button', { name: '地点 2 を削除' }).click();
    await page.locator('#confirmOk').click();
    await expect.poll(() => startTimes(page)).toEqual(['0.00 s', '2.00 s']);
    await expect(page.locator('#status')).toHaveText('地点 2 を削除しました（他の地点の時刻を保持）');
  });

  test('開始時刻をダブルクリックで編集できる', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.25, 0.5);
    await clickMap(page, 0.5, 0.5);
    await page.locator('#points tr').nth(1).locator('td').nth(1).dblclick();
    const input = page.getByLabel('地点 2 の開始時刻（秒）');
    await input.fill('1.5');
    await input.press('Enter');
    expect(await startTimes(page)).toEqual(['0.00 s', '1.50 s']);
    await expect(page.locator('#status')).toHaveText('地点 2 の開始時刻を 1.50 秒に変更しました');
  });

  test('地点設定の拡大率・回転が一覧に反映される', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.5, 0.5);
    await page.locator('#zoomN').fill('200');
    await page.locator('#zoomN').press('Enter');
    await page.locator('#rotationN').fill('-10');
    await page.locator('#rotationN').press('Enter');
    const r = await rows(page);
    expect(r[0][3]).toBe('200%');
    expect(r[0][4]).toBe('-10°');
    await expect(page.locator('#pointTitle')).toHaveText('地点 1');
  });

  test('拡大率は 3000% まで上げられる（欄・つまみ・ホイール・一覧）', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.5, 0.5);
    await expect(page.locator('#zoom')).toHaveAttribute('max', '3000');
    await expect(page.locator('#zoomN')).toHaveAttribute('max', '3000');
    await page.locator('#zoomN').fill('2990');
    await page.locator('#zoomN').press('Enter');
    expect((await rows(page))[0][3]).toBe('2990%');
    // ホイールで上げても 3000% で止まる
    const box = await page.locator('#map').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -100);
    await expect(page.locator('#zoomN')).toHaveValue('3000');
    await page.mouse.wheel(0, -100);
    await expect(page.locator('#zoomN')).toHaveValue('3000');
    // 欄に超える値を入れても 3000% に収める
    await page.locator('#zoomN').fill('3500');
    await page.locator('#zoomN').press('Enter');
    expect((await rows(page))[0][3]).toBe('3000%');
  });

  test('回転のつまみと欄は ±360° まで', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.5, 0.5);
    await expect(page.locator('#rotation')).toHaveAttribute('max', '360');
    await expect(page.locator('#rotation')).toHaveAttribute('min', '-360');
    await page.locator('#rotationN').fill('180');
    await page.locator('#rotationN').press('Enter');
    expect((await rows(page))[0][4]).toBe('180°');
  });

  test('全地点クリアで一覧が空になる', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.3, 0.5);
    await page.locator('#clear').click();
    await page.locator('#confirmOk').click();
    await expect.poll(() => rows(page)).toEqual([]);
    await expect(page.locator('#pointTitle')).toHaveText('地点を選択');
  });
});

test.describe('タイミングの調整（前後の地点は動かない）', () => {
  /** 拍に合わせず3地点を置く（0.00・1.10・2.20 秒） */
  async function threePoints(page) {
    await openImage(page);
    await page.locator('#quantize').uncheck();
    await clickMap(page, 0.25, 0.5);
    await clickMap(page, 0.5, 0.5);
    await clickMap(page, 0.75, 0.5);
    expect(await startTimes(page)).toEqual(['0.00 s', '1.10 s', '2.20 s']);
  }
  async function editStartOf(page, row, value) {
    await page.locator('#points tr').nth(row).locator('td').nth(1).dblclick();
    const input = page.getByLabel(`地点 ${row + 1} の開始時刻（秒）`);
    await input.fill(value);
    await input.press('Enter');
  }

  test('開始時刻を変えても後ろの地点は動かない', async ({ app: { page } }) => {
    await threePoints(page);
    await editStartOf(page, 1, '0.8');
    expect(await startTimes(page)).toEqual(['0.00 s', '0.80 s', '2.20 s']);
    // 地点1は停止 0.6 秒なので、地点2（0.80 秒）に食い込まない 0.2 秒までなら動かせる
    await editStartOf(page, 0, '0.1');
    expect(await startTimes(page)).toEqual(['0.10 s', '0.80 s', '2.20 s']);
  });

  test('次の地点を追い越す開始時刻は受け付けず、警告を出す', async ({ app: { page } }) => {
    await threePoints(page);
    await editStartOf(page, 1, '2.5');
    expect(await startTimes(page)).toEqual(['0.00 s', '1.10 s', '2.20 s']);
    await expect(page.getByRole('alert')).toHaveText(
      '地点 2 の開始時刻は 0.60 ～ 1.60 秒の範囲で指定してください（前後の地点を追い越せません）',
    );
  });

  test('停止時間を変えても次の地点は動かない（移動時間が吸収する）', async ({ app: { page } }) => {
    await threePoints(page);
    await page.locator('#points tr').nth(1).click();
    await page.locator('#hold').fill('0.9');
    await page.locator('#hold').press('Enter');
    expect(await startTimes(page)).toEqual(['0.00 s', '1.10 s', '2.20 s']);
    const r = await rows(page);
    expect(r[1][5]).toBe('0.90 s');
    expect(r[1][6]).toBe('0.20 s');
  });

  test('移動時間を変えても次の地点は動かない（停止時間が吸収する）', async ({ app: { page } }) => {
    await threePoints(page);
    await page.locator('#points tr').nth(1).click();
    await page.locator('#travel').fill('0.3');
    await page.locator('#travel').press('Enter');
    expect(await startTimes(page)).toEqual(['0.00 s', '1.10 s', '2.20 s']);
    const r = await rows(page);
    expect(r[1][5]).toBe('0.80 s');
    expect(r[1][6]).toBe('0.30 s');
  });

  test('次の地点まで収まらない停止時間は受け付けず、警告を出す', async ({ app: { page } }) => {
    await threePoints(page);
    await page.locator('#points tr').nth(1).click();
    await page.locator('#hold').fill('3');
    await page.locator('#hold').press('Enter');
    expect(await startTimes(page)).toEqual(['0.00 s', '1.10 s', '2.20 s']);
    await expect(page.locator('#hold')).toHaveValue('0.6');
    await expect(page.getByRole('alert')).toHaveText(
      '地点 2 の停止時間は 1.10 秒以下で指定してください（次の地点を追い越せません）',
    );
  });

  test('複製は次の地点とのあいだに入り、他の地点は動かない', async ({ app: { page } }) => {
    await threePoints(page);
    await page.locator('#points tr').nth(0).click();
    await page.locator('#duplicate').click();
    expect(await startTimes(page)).toEqual(['0.00 s', '0.85 s', '1.10 s', '2.20 s']);
  });

  test('順序の入れ替えは時刻を保ち、カメラの中身だけ入れ替える', async ({ app: { page } }) => {
    await threePoints(page);
    await page.locator('#points tr').nth(1).click();
    await page.locator('#zoomN').fill('500');
    await page.locator('#zoomN').press('Enter');
    await page.locator('#hold').fill('0.9');
    await page.locator('#hold').press('Enter');
    await page.locator('#up').click();
    expect(await startTimes(page)).toEqual(['0.00 s', '1.10 s', '2.20 s']);
    const r = await rows(page);
    expect([r[0][3], r[1][3]]).toEqual(['500%', '350%']);
    await expect(page.locator('#pointTitle')).toHaveText('地点 1');
  });

  test('一覧の行をドラッグして並べ替えられる（時刻はそのまま、Undo で戻る）', async ({ app: { page } }) => {
    await threePoints(page);
    const before = (await rows(page)).map((r) => r[2]);
    await page.locator('#points tr').nth(0).locator('.drag-handle').dragTo(page.locator('#points tr').nth(2));
    expect((await rows(page)).map((r) => r[2])).toEqual([before[1], before[2], before[0]]);
    expect(await startTimes(page)).toEqual(['0.00 s', '1.10 s', '2.20 s']);
    await expect(page.locator('#pointTitle')).toHaveText('地点 3');
    await expect(page.locator('#status')).toHaveText('地点 1 を 3 番目へ移しました（時刻は保持）');
    await page.locator('#undo').click();
    expect((await rows(page)).map((r) => r[2])).toEqual(before);
  });
});

test.describe('キーフレーム一覧で直す', () => {
  async function setup(page) {
    await openImage(page);
    await page.locator('#quantize').uncheck();
    await clickMap(page, 0.25, 0.5);
    await clickMap(page, 0.5, 0.5);
    await clickMap(page, 0.75, 0.5);
    expect(await startTimes(page)).toEqual(['0.00 s', '1.10 s', '2.20 s']);
  }
  /** row 行目の col 列目をダブルクリックして、label の欄に value を入れて Enter */
  async function editCell(page, row, col, values) {
    await page.locator('#points tr').nth(row).locator('td').nth(col).dblclick();
    for (const [label, value] of values) await page.getByLabel(label).fill(value);
    await page.getByLabel(values[values.length - 1][0]).press('Enter');
  }

  test('拡大率を直す', async ({ app: { page } }) => {
    await setup(page);
    await editCell(page, 0, 3, [['地点 1 の拡大率（%）', '500']]);
    expect((await rows(page))[0][3]).toBe('500%');
    await expect(page.locator('#pointTitle')).toHaveText('地点 1');
    await expect(page.locator('#zoomN')).toHaveValue('500');
  });

  test('X / Y（カメラの位置）を直す', async ({ app: { page } }) => {
    await setup(page);
    await editCell(page, 1, 2, [
      ['地点 2 の X（%）', '30'],
      ['地点 2 の Y（%）', '70'],
    ]);
    expect((await rows(page))[1][2]).toBe('30% / 70%');
  });

  test('回転を直す（±360° に収める）', async ({ app: { page } }) => {
    await setup(page);
    await editCell(page, 0, 4, [['地点 1 の回転（°）', '15']]);
    expect((await rows(page))[0][4]).toBe('15°');
    await editCell(page, 0, 4, [['地点 1 の回転（°）', '-200']]);
    expect((await rows(page))[0][4]).toBe('-200°');
    await editCell(page, 0, 4, [['地点 1 の回転（°）', '999']]);
    expect((await rows(page))[0][4]).toBe('360°');
  });

  test('停止・移動を直しても、他の地点の開始時刻は動かない', async ({ app: { page } }) => {
    await setup(page);
    await editCell(page, 0, 5, [['地点 1 の停止時間（秒）', '0.3']]);
    await editCell(page, 1, 6, [['地点 2 の移動時間（秒）', '0.2']]);
    const r = await rows(page);
    expect([r[0][5], r[1][6]]).toEqual(['0.30 s', '0.20 s']);
    expect(await startTimes(page)).toEqual(['0.00 s', '1.10 s', '2.20 s']);
  });

  test('次の地点を追い越す停止時間は受け付けず、警告を出す', async ({ app: { page } }) => {
    await setup(page);
    await editCell(page, 0, 5, [['地点 1 の停止時間（秒）', '5']]);
    await expect(page.locator('#alert')).toHaveText(
      '地点 1 の停止時間は 1.10 秒以下で指定してください（次の地点を追い越せません）',
    );
    expect((await rows(page))[0][5]).toBe('0.60 s');
  });

  test('緩急を選び直す', async ({ app: { page } }) => {
    await setup(page);
    await page.locator('#points tr').nth(0).locator('td').nth(7).dblclick();
    await page.getByLabel('地点 1 の緩急').selectOption('linear');
    expect((await rows(page))[0][7]).toBe('一定');
  });

  test('Esc で取り消し、Undo で戻せる', async ({ app: { page } }) => {
    await setup(page);
    await page.locator('#points tr').nth(0).locator('td').nth(3).dblclick();
    await page.getByLabel('地点 1 の拡大率（%）').fill('800');
    await page.getByLabel('地点 1 の拡大率（%）').press('Escape');
    expect((await rows(page))[0][3]).toBe('350%');
    await editCell(page, 0, 3, [['地点 1 の拡大率（%）', '800']]);
    expect((await rows(page))[0][3]).toBe('800%');
    await page.locator('#undo').click();
    expect((await rows(page))[0][3]).toBe('350%');
  });
});

test.describe('Undo / Redo', () => {
  test('ボタンで元に戻し、やり直せる', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.3, 0.5);
    await clickMap(page, 0.6, 0.5);
    await page.locator('#undo').click();
    expect(await rows(page)).toHaveLength(1);
    await expect(page.locator('#status')).toHaveText('Undo：編集を元に戻しました');
    await page.locator('#redo').click();
    expect(await rows(page)).toHaveLength(2);
    await expect(page.locator('#status')).toHaveText('Redo：編集をやり直しました');
  });

  test('キーボード（Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z）で操作できる', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.3, 0.5);
    await clickMap(page, 0.6, 0.5);
    await page.keyboard.press('Control+z');
    expect(await rows(page)).toHaveLength(1);
    await page.keyboard.press('Control+y');
    expect(await rows(page)).toHaveLength(2);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+Shift+z');
    expect(await rows(page)).toHaveLength(2);
  });
});

test.describe('波形タイムライン', () => {
  // canvas の画素の縦横比が、画面に出ている大きさの縦横比と同じ＝文字や線が横に伸びない
  const ratios = (page) =>
    page.locator('#wave').evaluate((c) => ({ drawn: c.width / c.height, shown: c.clientWidth / c.clientHeight }));

  test('窓の幅を変えても、文字が横に伸びない', async ({ app: { page } }) => {
    let r = await ratios(page);
    expect(r.drawn).toBeCloseTo(r.shown, 1);
    await page.setViewportSize({ width: 1000, height: 900 });
    await expect
      .poll(async () => {
        const x = await ratios(page);
        return Math.abs(x.drawn - x.shown) < 0.05;
      })
      .toBe(true);
    await page.setViewportSize({ width: 1900, height: 1000 });
    await expect
      .poll(async () => {
        const x = await ratios(page);
        return Math.abs(x.drawn - x.shown) < 0.05;
      })
      .toBe(true);
  });
});

test.describe('拍の検出と1拍目', () => {
  /** 頭に 2.3 秒の無音がある BPM 128 の BGM を開く */
  async function openBeat(page) {
    await page.locator('#audioFile').setInputFiles({ name: 'beat.wav', mimeType: 'audio/wav', buffer: makeBeatWav() });
    await expect(page.locator('#audioName')).toHaveText('beat.wav');
  }
  /** 再生位置を t 秒にする（シークバー） */
  const seek = (page, t) => page.locator('#scrub').fill(String(t));
  const bpm = async (page) => +(await page.locator('#bpm').inputValue());
  const seconds = async (page) => (await startTimes(page)).map((s) => parseFloat(s));

  test('拍を自動で検出すると、頭の無音を飛ばして検出した拍に合わせる', async ({ app: { page, errors } }) => {
    await openImage(page);
    await openBeat(page);
    await expect(page.locator('#beatMode')).toBeDisabled();
    await page.locator('#detectBeats').click();
    await expect(page.locator('#beatMode')).toBeChecked();
    await expect(page.locator('#bpm')).toBeDisabled();
    expect(Math.abs((await bpm(page)) - 128)).toBeLessThan(0.5);
    await expect(page.locator('#beatInfo')).toContainText('検出した拍');
    // 再生位置 2.4 秒で地点を足すと、いちばん近い拍（2.3 秒）に吸い付く
    await seek(page, 2.4);
    await clickMap(page, 0.5, 0.5);
    const [t] = await seconds(page);
    expect(Math.abs(t - 2.3)).toBeLessThanOrEqual(0.02);
    expect(errors).toEqual([]);
  });

  test('Undo 1回で検出の前に戻る', async ({ app: { page } }) => {
    await openBeat(page);
    await page.locator('#detectBeats').click();
    await expect(page.locator('#beatMode')).toBeChecked();
    await page.locator('#undo').click();
    await expect(page.locator('#beatMode')).not.toBeChecked();
    await expect(page.locator('#bpm')).toBeEnabled();
    await expect(page.locator('#bpm')).toHaveValue('120');
  });

  test('「検出した拍に合わせる」を OFF にすると、平均の BPM で刻む', async ({ app: { page } }) => {
    await openBeat(page);
    await page.locator('#detectBeats').click();
    await expect(page.locator('#beatMode')).toBeChecked();
    await page.locator('#beatMode').uncheck();
    await expect(page.locator('#bpm')).toBeEnabled();
    expect(Math.abs((await bpm(page)) - 128)).toBeLessThan(0.5);
    await expect(page.locator('#beatInfo')).toContainText('格子');
  });

  test('BPM で刻むときは、1拍目の位置から格子を作る', async ({ app: { page } }) => {
    await openImage(page);
    await page.locator('#beatOrigin').fill('0.3');
    await page.locator('#beatOrigin').press('Enter');
    await clickMap(page, 0.5, 0.5);
    await clickMap(page, 0.6, 0.5);
    expect(await startTimes(page)).toEqual(['0.30 s', '1.30 s']);
  });

  test('「ここを1拍目に」で再生位置を1拍目の位置にする', async ({ app: { page } }) => {
    await openAudio(page, 4);
    await seek(page, 1.25);
    await page.locator('#setDownbeat').click();
    await expect(page.locator('#beatOrigin')).toHaveValue('1.25');
  });

  test('「ここを1拍目に」で選んだ1拍目は、拍を検出し直しても変わらない', async ({ app: { page } }) => {
    await openImage(page);
    await openBeat(page);
    await page.locator('#detectBeats').click();
    await expect(page.locator('#beatMode')).toBeChecked();
    // 2拍目（2.3 + 60 / 128 秒）を1拍目にしてから、もう一度検出する
    const second = 2.3 + 60 / 128;
    await seek(page, second);
    await page.locator('#setDownbeat').click();
    await expect(page.locator('#status')).toContainText('1拍目にしました');
    await page.locator('#detectBeats').click();
    await expect(page.locator('#status')).toContainText('個見つけました');
    // 全音符（1小節）の格子は、選んだ1拍目から数える
    await page.locator('#grid [data-beats="4"]').click();
    await seek(page, second + 0.1);
    await clickMap(page, 0.5, 0.5);
    const [t] = await seconds(page);
    expect(Math.abs(t - second)).toBeLessThanOrEqual(0.02);
  });

  test('BPM で刻むときに「ここを1拍目に」で拍と拍のあいだを選んでから検出すると、その位置が1拍目のまま', async ({
    app: { page },
  }) => {
    await openImage(page);
    await openBeat(page);
    // 検出される拍（2.3 秒から 128 BPM）の、1拍目と2拍目のまん中を1拍目にする
    const mid = 2.3 + 60 / 128 / 2;
    await seek(page, mid);
    await page.locator('#setDownbeat').click();
    await expect(page.locator('#status')).toContainText('1拍目にしました');
    await page.locator('#detectBeats').click();
    await expect(page.locator('#status')).toContainText('個見つけました');
    await expect(page.locator('#beatMode')).toBeChecked();
    expect(Math.abs(+(await page.locator('#beatOrigin').inputValue()) - mid)).toBeLessThanOrEqual(0.02);
    // 全音符（1小節）の格子も、選んだ位置から数える
    await page.locator('#grid [data-beats="4"]').click();
    await seek(page, mid + 0.1);
    await clickMap(page, 0.5, 0.5);
    const [t] = await seconds(page);
    expect(Math.abs(t - mid)).toBeLessThanOrEqual(0.02);
  });

  test('「ここを1拍目に」で選んだ1拍目は、保存して読み込んでも変わらない', async ({ app: { page } }, testInfo) => {
    await openImage(page);
    await openBeat(page);
    await page.locator('#detectBeats').click();
    await expect(page.locator('#beatMode')).toBeChecked();
    const second = 2.3 + 60 / 128;
    await seek(page, second);
    await page.locator('#setDownbeat').click();
    await expect(page.locator('#status')).toContainText('1拍目にしました');
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#saveProject').click()]);
    const file = testInfo.outputPath('project.json');
    await download.saveAs(file);

    await page.reload();
    await page.locator('#projectFile').setInputFiles(file);
    await expect(page.locator('#status')).toHaveText('プロジェクトを読み込みました');
    await expect(page.locator('#beatMode')).toBeChecked();
    // 全音符（1小節）の格子は、選んだ1拍目から数える
    await page.locator('#grid [data-beats="4"]').click();
    await seek(page, second + 0.1);
    await clickMap(page, 0.5, 0.5);
    const [t] = await seconds(page);
    expect(Math.abs(t - second)).toBeLessThanOrEqual(0.02);
  });

  test('「1拍目を1拍後ろへ」「1拍前へ」で、小節の頭が1拍ずつ動く（検出した拍）', async ({ app: { page } }) => {
    await openImage(page);
    await openBeat(page);
    await page.locator('#detectBeats').click();
    await expect(page.locator('#beatMode')).toBeChecked();
    const beat = 60 / 128;
    await page.locator('#downbeatNext').click();
    await page.locator('#downbeatNext').click();
    await page.locator('#downbeatPrev').click();
    // 1拍目は 2.3 秒の次の拍。全音符（1小節）の格子はそこから数える
    await page.locator('#grid [data-beats="4"]').click();
    await seek(page, 2.3 + beat + 0.1);
    await clickMap(page, 0.5, 0.5);
    const [t] = await seconds(page);
    expect(Math.abs(t - (2.3 + beat))).toBeLessThanOrEqual(0.02);
  });

  test('検出した拍に合わせているあいだは、1拍目の欄に選んでいる拍の時刻を出す（OFF にするとその位置で刻む）', async ({
    app: { page },
  }) => {
    await openImage(page);
    await openBeat(page);
    await page.locator('#detectBeats').click();
    await expect(page.locator('#beatMode')).toBeChecked();
    const value = async () => +(await page.locator('#beatOrigin').inputValue());
    // 頭の 2.3 秒は無音。最初の拍は 2.3 秒（お知らせにも1拍目の時刻を出す）
    await expect(page.locator('#status')).toContainText(/1拍目は 2\.(28|29|30|31|32) 秒/);
    await expect.poll(value).toBeGreaterThan(2.28);
    expect(await value()).toBeLessThan(2.32);
    // 1拍後ろへ：2.3 + 60 / 128 秒
    const second = 2.3 + 60 / 128;
    await page.locator('#downbeatNext').click();
    await expect.poll(async () => Math.abs((await value()) - second)).toBeLessThanOrEqual(0.02);
    // OFF にしても、1拍目の位置はそのまま
    await page.locator('#beatMode').uncheck();
    await expect(page.locator('#beatOrigin')).toBeEnabled();
    expect(Math.abs((await value()) - second)).toBeLessThanOrEqual(0.02);
  });

  test('BPM で刻むときは、「1拍目を1拍後ろへ」で1拍目の位置が 60 ÷ BPM 秒動く', async ({ app: { page } }) => {
    await openImage(page);
    await page.locator('#downbeatNext').click();
    await expect(page.locator('#beatOrigin')).toHaveValue('0.5');
    await page.locator('#downbeatPrev').click();
    await expect(page.locator('#beatOrigin')).toHaveValue('0');
    // 0 秒より前へは、代わりに3拍後ろへ
    await page.locator('#downbeatPrev').click();
    await expect(page.locator('#beatOrigin')).toHaveValue('1.5');
  });

  test('BGM を外すと、検出した拍は消えて BPM で刻む', async ({ app: { page } }) => {
    await openBeat(page);
    await page.locator('#detectBeats').click();
    await expect(page.locator('#beatMode')).toBeChecked();
    await page.locator('#removeAudio').click();
    await page.locator('#confirmOk').click();
    await expect(page.locator('#beatMode')).not.toBeChecked();
    await expect(page.locator('#beatMode')).toBeDisabled();
    await expect(page.locator('#detectBeats')).toBeDisabled();
    await expect(page.locator('#bpm')).toBeEnabled();
  });

  test('検出した拍はプロジェクトに保存され、読み込むと戻る', async ({ app: { page } }, testInfo) => {
    await openImage(page);
    await openBeat(page);
    await page.locator('#detectBeats').click();
    await expect(page.locator('#beatMode')).toBeChecked();
    const before = await page.locator('#bpm').inputValue();
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#saveProject').click()]);
    const file = testInfo.outputPath('project.json');
    await download.saveAs(file);
    const json = JSON.parse(await readFile(file, 'utf8'));
    expect(json.beatMode).toBe('detected');
    expect(json.beatTimes.length).toBeGreaterThan(10);

    await page.reload();
    await page.locator('#projectFile').setInputFiles(file);
    await expect(page.locator('#status')).toHaveText('プロジェクトを読み込みました');
    await expect(page.locator('#beatMode')).toBeChecked();
    await expect(page.locator('#bpm')).toHaveValue(before);
  });
});

test.describe('BPM', () => {
  test('クリック音量は初期値 80% で、100% まで上げられる', async ({ app: { page } }) => {
    await expect(page.locator('#metroVolume')).toHaveValue('80');
    await expect(page.locator('#metroVolText')).toHaveText('80%');
    await expect(page.locator('#metroVolume')).toHaveAttribute('max', '100');
    await page.locator('#metroVolume').fill('100');
    await expect(page.locator('#metroVolText')).toHaveText('100%');
  });

  test('BPM を打ち替えたら、Enter を押さなくても拍線が合う', async ({ app: { page } }) => {
    await openAudio(page, 4);
    const wave = () => page.locator('#wave').evaluate((c) => c.toDataURL());
    const before = await wave();
    await page.locator('#bpm').fill('90');
    await expect(page.locator('#beatInfo')).toHaveText('格子 0.667 秒');
    expect(await wave()).not.toBe(before);
  });

  test('クオンタイズを ON にすると、全地点をいちばん近い格子にそろえる', async ({ app: { page } }) => {
    await openImage(page);
    await page.locator('#quantize').uncheck();
    await clickMap(page, 0.25, 0.5);
    await clickMap(page, 0.5, 0.5);
    await clickMap(page, 0.75, 0.5);
    expect(await startTimes(page)).toEqual(['0.00 s', '1.10 s', '2.20 s']);
    await page.locator('#bpm').fill('120');
    await page.locator('#bpm').press('Enter');
    await page.locator('#quantize').check();
    expect(await startTimes(page)).toEqual(['0.00 s', '1.00 s', '2.00 s']);
    await expect(page.locator('#status')).toHaveText('3 地点を4分音符の格子（120 BPM）にそろえました');
  });

  test('クオンタイズを OFF にしても、そろえた地点はそのまま', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.25, 0.5);
    await clickMap(page, 0.75, 0.5);
    expect(await startTimes(page)).toEqual(['0.00 s', '1.00 s']);
    await page.locator('#quantize').uncheck();
    expect(await startTimes(page)).toEqual(['0.00 s', '1.00 s']);
    await clickMap(page, 0.5, 0.2);
    expect(await startTimes(page)).toEqual(['0.00 s', '1.00 s', '2.10 s']);
  });

  test('音符のボタンで格子の細かさを選ぶ', async ({ app: { page } }) => {
    await openImage(page);
    for (const [name, sec] of [
      ['8分音符', '0.250'],
      ['2分音符', '1.000'],
      ['全音符', '2.000'],
      ['2小節', '4.000'],
      ['4小節', '8.000'],
      ['4分音符', '0.500'],
    ]) {
      await page.getByRole('button', { name }).click();
      await expect(page.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('#beatInfo')).toHaveText(`格子 ${sec} 秒`);
    }
    await page.getByRole('button', { name: '全音符' }).click();
    await clickMap(page, 0.25, 0.5);
    await clickMap(page, 0.75, 0.5);
    // 1.1秒後にいちばん近い全音符（2秒）の格子
    expect(await startTimes(page)).toEqual(['0.00 s', '2.00 s']);
  });

  test('クオンタイズは Undo で元に戻せる', async ({ app: { page } }) => {
    await openImage(page);
    await page.locator('#quantize').uncheck();
    await clickMap(page, 0.25, 0.5);
    await clickMap(page, 0.75, 0.5);
    await page.locator('#bpm').fill('120');
    await page.locator('#bpm').press('Enter');
    await page.locator('#quantize').check();
    expect(await startTimes(page)).toEqual(['0.00 s', '1.00 s']);
    await page.locator('#undo').click();
    expect(await startTimes(page)).toEqual(['0.00 s', '1.10 s']);
  });
});

test.describe('BGM', () => {
  test('波形をクリックするとその位置を表示するだけで、再生はしない', async ({ app: { page } }) => {
    await openAudio(page, 2);
    await page.locator('#wave').scrollIntoViewIfNeeded();
    const box = await page.locator('#wave').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('#clock')).toHaveText('1.00 / 2.00 秒');
    await page.waitForTimeout(300);
    await expect(page.locator('#clock')).toHaveText('1.00 / 2.00 秒');
    await expect(page.locator('#play')).toHaveAttribute('aria-label', '再生');
  });

  test('再生中に波形をクリックすると止まり、その位置を表示する', async ({ app: { page } }) => {
    await openAudio(page, 2);
    await page.locator('#play').click();
    await expect(page.locator('#play')).toHaveAttribute('aria-label', '一時停止');
    await page.locator('#wave').scrollIntoViewIfNeeded();
    const box = await page.locator('#wave').boundingBox();
    await page.mouse.click(box.x + box.width / 4, box.y + box.height / 2);
    await expect(page.locator('#play')).toHaveAttribute('aria-label', '再生');
    await expect(page.locator('#clock')).toHaveText('0.50 / 2.00 秒');
  });

  test('クリックで再生する設定は無い', async ({ app: { page } }) => {
    await expect(page.locator('#seekPlay')).toHaveCount(0);
  });

  test('「再生位置を開始時刻に」のボタンは無い', async ({ app: { page } }) => {
    await expect(page.locator('#stamp')).toHaveCount(0);
  });

  test('BGMを開くと長さを表示し、動画の尺がBGMに合う', async ({ app: { page } }) => {
    await openAudio(page, 2);
    await expect(page.locator('#audioInfo')).toContainText('BGM 2.00 秒');
    await expect(page.locator('#clock')).toHaveText('0.00 / 2.00 秒');
    await expect(page.locator('#removeAudio')).toBeEnabled();
  });

  test('BGMを外すと未設定に戻る', async ({ app: { page } }) => {
    await openAudio(page, 2);
    await page.locator('#removeAudio').click();
    await page.locator('#confirmOk').click();
    await expect(page.locator('#audioName')).toHaveText('未設定');
    await expect(page.locator('#removeAudio')).toBeDisabled();
  });

  test('再生・一時停止（ボタンとスペースキー）', async ({ app: { page } }) => {
    await openAudio(page, 2);
    await page.locator('#play').click();
    await expect(page.locator('#play')).toHaveAttribute('aria-label', '一時停止');
    await expect(page.locator('#clock')).not.toHaveText(/^0\.00 /);
    await page.locator('h1').click();
    await page.keyboard.press('Space');
    await expect(page.locator('#play')).toHaveAttribute('aria-label', '再生');
    await page.locator('#rewind').click();
    await expect(page.locator('#clock')).toHaveText('0.00 / 2.00 秒');
  });
});

test.describe('プロジェクト', () => {
  test('保存したプロジェクトを読み込むと地点が戻る', async ({ app: { page } }, testInfo) => {
    await openImage(page);
    await clickMap(page, 0.25, 0.5);
    await clickMap(page, 0.75, 0.5);
    await page.locator('#zoomN').fill('500');
    await page.locator('#zoomN').press('Enter');
    const before = await rows(page);

    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#saveProject').click()]);
    expect(download.suggestedFilename()).toBe('comic-camera-project.json');
    const file = testInfo.outputPath('project.json');
    await download.saveAs(file);
    const json = JSON.parse(await readFile(file, 'utf8'));
    expect(json.version).toBe(3);
    expect(json.images).toHaveLength(1);
    expect(json.images[0]).toMatch(/^data:image\/png;base64,/);
    expect(json.points).toHaveLength(2);
    expect(json.points[1]).toMatchObject({
      z: 500,
      r: 0,
      ease: 'smooth',
      zoomEase: 'same',
      rotationEase: 'same',
      curve: 0,
    });
    expect(json).toMatchObject({ bpm: 120, beats: 1, quantize: true, metro: true, metroVolume: 80 });

    await page.reload();
    await page.locator('#projectFile').setInputFiles(file);
    await expect(page.locator('#status')).toHaveText('プロジェクトを読み込みました');
    expect(await rows(page)).toEqual(before);
  });

  test('壊れたプロジェクトは読み込まない', async ({ app: { page } }) => {
    await page.locator('#projectFile').setInputFiles({
      name: 'broken.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"version":9}'),
    });
    await expect(page.locator('#status')).toHaveText('プロジェクトを開けませんでした');
  });
});

test.describe('動画の向き（横 16:9・縦 9:16）', () => {
  const ratio = (page, r) => page.locator(`#ratio [data-ratio="${r}"]`);

  /** 地図の真ん中を通る青い枠の幅と高さ（canvas の画素）。上辺の外に回転つまみがあるので、高さは下辺から測る */
  function frameBox(page) {
    return page.evaluate(() => {
      const c = document.getElementById('map'),
        { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height),
        n = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().slice(1), 16),
        rgb = [n >> 16, (n >> 8) & 255, n & 255],
        is = (x, y) => {
          const i = (y * c.width + x) * 4;
          return rgb.reduce((d, v, k) => d + Math.abs(data[i + k] - v), 0) < 40;
        };
      const cx = c.width >> 1,
        cy = c.height >> 1;
      let left = -1,
        right = -1,
        bottom = -1;
      for (let x = 0; x < c.width; x++)
        if (is(x, cy)) {
          if (left < 0) left = x;
          right = x;
        }
      for (let y = c.height - 1; y > cy; y--)
        if (is(cx, y)) {
          bottom = y;
          break;
        }
      return { w: right - left, h: 2 * (bottom - cy) };
    });
  }
  const previewSize = (page) =>
    page.locator('#preview').evaluate((c) => {
      const r = c.getBoundingClientRect();
      return { width: c.width, height: c.height, shownW: r.width, shownH: r.height };
    });

  test('初期は横 16:9。縦 9:16 を押すとプレビューが 720×1280 になり、画面に収まる', async ({ app: { page } }) => {
    await expect(ratio(page, '16:9')).toHaveAttribute('aria-pressed', 'true');
    expect(await previewSize(page)).toMatchObject({ width: 1280, height: 720 });
    await ratio(page, '9:16').click();
    await expect(ratio(page, '9:16')).toHaveAttribute('aria-pressed', 'true');
    await expect(ratio(page, '16:9')).toHaveAttribute('aria-pressed', 'false');
    const p = await previewSize(page);
    expect(p).toMatchObject({ width: 720, height: 1280 });
    // 縦長のまま縮めて出す（縦横比 9:16）。ページはスクロールしない
    expect(p.shownW / p.shownH).toBeCloseTo(9 / 16, 1);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1000);
    // 全画面でも縦長のまま、画面に収まる
    await page.locator('#previewFullscreen').click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe('previewPanel');
    const f = await previewSize(page);
    expect(f.shownW / f.shownH).toBeCloseTo(9 / 16, 1);
    expect(f.shownH).toBeLessThanOrEqual(await page.evaluate(() => innerHeight));
  });

  test('縦 9:16 にすると地図の青い枠が縦長になり、地点の数字は変わらない', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.5, 0.5);
    const wide = await frameBox(page),
      before = await rows(page);
    expect(wide.w / wide.h).toBeCloseTo(16 / 9, 1);
    await ratio(page, '9:16').click();
    const tall = await frameBox(page);
    expect(tall.w / tall.h).toBeCloseTo(9 / 16, 1);
    expect(await rows(page)).toEqual(before);
  });

  test('向きの切り替えは Undo / Redo で戻せる', async ({ app: { page } }) => {
    await openImage(page);
    await ratio(page, '9:16').click();
    await page.locator('#undo').click();
    await expect(ratio(page, '16:9')).toHaveAttribute('aria-pressed', 'true');
    expect(await previewSize(page)).toMatchObject({ width: 1280, height: 720 });
    await page.locator('#redo').click();
    await expect(ratio(page, '9:16')).toHaveAttribute('aria-pressed', 'true');
    expect(await previewSize(page)).toMatchObject({ width: 720, height: 1280 });
  });

  test('向きはプロジェクトに保存され、読み込むと戻る', async ({ app: { page } }, testInfo) => {
    await openImage(page);
    await clickMap(page, 0.5, 0.5);
    await ratio(page, '9:16').click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#saveProject').click()]);
    const file = testInfo.outputPath('project.json');
    await download.saveAs(file);
    await page.reload();
    await expect(ratio(page, '16:9')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#projectFile').setInputFiles(file);
    await expect(page.locator('#status')).toHaveText('プロジェクトを読み込みました');
    await expect(ratio(page, '9:16')).toHaveAttribute('aria-pressed', 'true');
    expect(await previewSize(page)).toMatchObject({ width: 720, height: 1280 });
  });

  test('縦 9:16 のときは書き出しの解像度が縦長になり、その大きさで書き出す', async ({ app: { page } }) => {
    test.slow();
    await openImage(page);
    await page.locator('#quantize').uncheck();
    await clickMap(page, 0.5, 0.5);
    await page.locator('#hold').fill('0.3');
    await page.locator('#hold').press('Enter');
    await ratio(page, '9:16').click();
    await page.locator('#openExport').click();
    await expect(page.locator('#res')).toContainText('1080 × 1920');
    await expect(page.locator('#res')).toContainText('720 × 1280');
    await expect(page.locator('#res')).toContainText('2160 × 3840');
    await page.locator('#res').selectOption('1280');
    await Promise.all([page.waitForEvent('download', { timeout: 20_000 }), page.locator('#export').click()]);
    await expect(page.locator('#status')).toHaveText(/^書き出し完了：(MP4|WEBM) \/ 720 × 1280$/);
  });
});

test.describe('書き出し', () => {
  test('地点が無いと書き出さない', async ({ app: { page } }) => {
    await openImage(page);
    await page.locator('#openExport').click();
    await page.locator('#export').click();
    await expect(page.locator('#status')).toHaveText('地点を追加して、停止・移動時間を設定してください');
  });

  test('動画ファイルを書き出す', async ({ app: { page } }) => {
    test.slow();
    await openImage(page);
    // BGM なしで、地点の長さで書き出す
    await page.locator('#quantize').uncheck();
    await clickMap(page, 0.3, 0.5);
    await page.locator('#hold').fill('0.3');
    await page.locator('#hold').press('Enter');
    await page.locator('#travel').fill('0.3');
    await page.locator('#travel').press('Enter');
    await clickMap(page, 0.7, 0.5);
    await page.locator('#hold').fill('0.3');
    await page.locator('#hold').press('Enter');
    await page.locator('#openExport').click();
    await page.locator('#res').selectOption('1280');
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 20_000 }),
      page.locator('#export').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^comic-camera\.(mp4|webm)$/);
    const path = await download.path();
    expect((await readFile(path)).length).toBeGreaterThan(1000);
    await expect(page.locator('#status')).toHaveText(/^書き出し完了：(MP4|WEBM) \/ 1280 × 720$/);
  });
});

test.describe('画像を右へつなぐ', () => {
  const png = (w, h, name) => ({ name, mimeType: 'image/png', buffer: makePng(w, h) });
  const addImage = (page, w, h, name) => page.locator('#addImageFile').setInputFiles(png(w, h, name));

  test('画像を右に足すと1枚目の地点は同じ絵の上に残り、2枚目にも地点を置ける', async ({ app: { page } }) => {
    await openImage(page);
    await page.locator('#quantize').uncheck();
    await clickMap(page, 0.5, 0.5);
    expect((await rows(page))[0][2]).toBe('50% / 50%');
    await addImage(page, 320, 180, 'second.png');
    await expect(page.locator('#mapInfo')).toHaveText('画像 2 枚（全体 640 × 180 px）｜ 1 地点');
    await expect(page.locator('#sheetList li .sheet-name')).toHaveText(['test.png', 'second.png']);
    expect((await rows(page))[0][2]).toBe('25% / 50%');
    // 地図の右半分（2枚目）にも置ける
    await clickMap(page, 0.75, 0.5);
    expect((await rows(page))[1][2]).toBe('75% / 50%');
  });

  test('高さの違う画像は1枚目の高さにそろえてつなぐ', async ({ app: { page } }) => {
    await openImage(page);
    await addImage(page, 640, 360, 'tall.png');
    await expect(page.locator('#mapInfo')).toHaveText('画像 2 枚（全体 640 × 180 px）｜ 0 地点');
  });

  test('n 枚目を差し替えられる（地点はその絵の同じ所に残る）', async ({ app: { page } }) => {
    await openImage(page);
    await page.locator('#quantize').uncheck();
    await addImage(page, 320, 180, 'second.png');
    await clickMap(page, 0.75, 0.5);
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: '画像 2 を差し替え' }).click(),
    ]);
    await chooser.setFiles(png(640, 180, 'wide.png'));
    await expect(page.locator('#sheetList li .sheet-name')).toHaveText(['test.png', 'wide.png']);
    await expect(page.locator('#mapInfo')).toHaveText('画像 2 枚（全体 960 × 180 px）｜ 1 地点');
    // 2枚目の真ん中のまま：(320 + 320) / 960
    expect((await rows(page))[0][2]).toBe('67% / 50%');
  });

  test('画像を外すと地点はとなりの絵の端へ寄り、Undo で戻せる', async ({ app: { page } }) => {
    await openImage(page);
    await page.locator('#quantize').uncheck();
    await addImage(page, 320, 180, 'second.png');
    await clickMap(page, 0.75, 0.5);
    await page.getByRole('button', { name: '画像 2 を外す' }).click();
    await page.locator('#confirmOk').click();
    await expect(page.locator('#sheetList li .sheet-name')).toHaveText(['test.png']);
    expect((await rows(page))[0][2]).toBe('100% / 50%');
    await expect(page.getByRole('button', { name: '画像 1 を外す' })).toBeDisabled();
    await page.locator('#undo').click();
    await expect(page.locator('#sheetList li .sheet-name')).toHaveText(['test.png', 'second.png']);
    expect((await rows(page))[0][2]).toBe('75% / 50%');
  });

  test('2枚つないだプロジェクトを保存して読み戻せる', async ({ app: { page } }, testInfo) => {
    await openImage(page);
    await addImage(page, 320, 180, 'second.png');
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#saveProject').click()]);
    const file = testInfo.outputPath('project.json');
    await download.saveAs(file);
    const json = JSON.parse(await readFile(file, 'utf8'));
    expect(json.images).toHaveLength(2);
    expect(json.imageNames).toEqual(['test.png', 'second.png']);
    await page.reload();
    await page.locator('#projectFile').setInputFiles(file);
    await expect(page.locator('#mapInfo')).toHaveText('画像 2 枚（全体 640 × 180 px）｜ 0 地点');
    await expect(page.locator('#sheetList li .sheet-name')).toHaveText(['test.png', 'second.png']);
  });
});

test.describe('再生位置に地点を入れる', () => {
  async function seekWave(page, fx) {
    await page.locator('#wave').scrollIntoViewIfNeeded();
    const box = await page.locator('#wave').boundingBox();
    await page.mouse.click(box.x + box.width * fx, box.y + box.height / 2);
  }

  test('波形で再生位置を決めて画像をクリックすると、その時刻に地点が入る', async ({ app: { page } }) => {
    await openAudio(page, 4);
    await openImage(page);
    await page.locator('#quantize').uncheck();
    await seekWave(page, 0.75);
    await expect(page.locator('#clock')).toHaveText('3.00 / 4.00 秒');
    await clickMap(page, 0.3, 0.5);
    expect(await startTimes(page)).toEqual(['3.00 s']);
    await seekWave(page, 0.25);
    await clickMap(page, 0.6, 0.5);
    // 1番より前なので新しい1番になり、もとの地点の時刻は動かない
    expect(await startTimes(page)).toEqual(['1.00 s', '3.00 s']);
    await expect(page.locator('#pointTitle')).toHaveText('地点 1');
  });

  test('地点のあいだに再生位置を置くと、そのあいだに入る', async ({ app: { page } }) => {
    await openAudio(page, 4);
    await openImage(page);
    await page.locator('#quantize').uncheck();
    await clickMap(page, 0.2, 0.5);
    await clickMap(page, 0.4, 0.5);
    await clickMap(page, 0.6, 0.5);
    expect(await startTimes(page)).toEqual(['0.00 s', '1.10 s', '2.20 s']);
    await seekWave(page, 0.25);
    await clickMap(page, 0.8, 0.5);
    expect(await startTimes(page)).toEqual(['0.00 s', '1.00 s', '1.10 s', '2.20 s']);
    await expect(page.locator('#pointTitle')).toHaveText('地点 2');
  });

  test('クオンタイズが ON なら、再生位置のいちばん近い格子に入る', async ({ app: { page } }) => {
    await openAudio(page, 4);
    await openImage(page);
    await seekWave(page, 0.3);
    await clickMap(page, 0.5, 0.5);
    // 1.20 秒 → 4分音符（0.5 秒）の格子で 1.00 秒
    expect(await startTimes(page)).toEqual(['1.00 s']);
  });
});

test.describe('再生中のキーフレーム一覧', () => {
  test('再生すると、今の時刻の地点の行をオレンジにし、止めると消す', async ({ app: { page } }) => {
    await openAudio(page, 4);
    await openImage(page);
    await page.locator('#quantize').uncheck();
    await clickMap(page, 0.2, 0.5);
    await clickMap(page, 0.4, 0.5);
    await clickMap(page, 0.6, 0.5);
    expect(await startTimes(page)).toEqual(['0.00 s', '1.10 s', '2.20 s']);
    await page.locator('#rewind').click();
    await expect(page.locator('#points tr.now')).toHaveCount(0);
    await page.locator('#play').click();
    // 0 秒台は地点 1、1.10 秒を過ぎたら地点 2
    await expect(page.locator('#points tr').nth(0)).toHaveClass(/\bnow\b/);
    await expect(page.locator('#points tr').nth(1)).toHaveClass(/\bnow\b/, { timeout: 3000 });
    await expect(page.locator('#points tr.now')).toHaveCount(1);
    await page.locator('#play').click();
    await expect(page.locator('#points tr.now')).toHaveCount(0);
  });

  test('再生を止めると、止めた時刻の地点が選ばれる', async ({ app: { page } }) => {
    await openAudio(page, 4);
    await openImage(page);
    await page.locator('#quantize').uncheck();
    for (const x of [0.2, 0.4, 0.6]) await clickMap(page, x, 0.5);
    await page.locator('#points tr').nth(0).click();
    await page.locator('#rewind').click();
    await page.locator('#play').click();
    await expect(page.locator('#points tr').nth(1)).toHaveClass(/\bnow\b/, { timeout: 3000 });
    await page.locator('#play').click();
    await expect(page.locator('#pointTitle')).toHaveText('地点 2');
    await expect(page.locator('#points tr').nth(1)).toHaveClass(/\bselected\b/);
  });

  test('再生中は、今の地点の行が一覧のいちばん上に来る', async ({ app: { page } }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAudio(page, 30);
    const points = Array.from({ length: 30 }, (_, i) => ({
      x: (i % 10) / 10,
      y: 0.5,
      z: 350,
      r: 0,
      hold: 0.5,
      travel: 0.5,
    }));
    const image = 'data:image/png;base64,' + makePng(320, 180).toString('base64');
    await page.locator('#projectFile').setInputFiles({
      name: 'many.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ version: 3, images: [image], points })),
    });
    await expect(page.locator('#points tr')).toHaveCount(30);
    await openAudio(page, 30);
    // 8.6 秒（地点 9 の途中）から再生する
    await page.locator('#wave').scrollIntoViewIfNeeded();
    const box = await page.locator('#wave').boundingBox();
    await page.mouse.click(box.x + box.width * (8.6 / 30), box.y + box.height / 2);
    await page.locator('#play').click();
    await expect(page.locator('#points tr').nth(8)).toHaveClass(/\bnow\b/);
    const gap = () =>
      page.locator('.map-panel .tablewrap').evaluate((wrap) => {
        const tr = wrap.querySelectorAll('tbody tr')[8];
        // 見出し（いつも一覧の上に貼りつく）のすぐ下
        return Math.abs(
          tr.getBoundingClientRect().top -
            (wrap.getBoundingClientRect().top + wrap.clientTop + wrap.querySelector('thead').offsetHeight),
        );
      });
    await expect.poll(gap).toBeLessThan(2);
  });
});

test.describe('削除するときは確かめる', () => {
  const dialog = (page) => page.locator('#confirmDialog');

  test('全地点クリアは確認を出し、キャンセルなら消さない', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.3, 0.5);
    await clickMap(page, 0.6, 0.5);
    await page.locator('#clear').click();
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).toContainText('すべての地点（2 個）を削除します');
    await expect(dialog(page)).toContainText('Undo');
    await page.locator('#confirmCancel').click();
    await expect(dialog(page)).toBeHidden();
    await page.waitForTimeout(100);
    expect(await rows(page)).toHaveLength(2);
    // Esc でもキャンセル
    await page.locator('#clear').click();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await page.waitForTimeout(100);
    expect(await rows(page)).toHaveLength(2);
    await page.locator('#clear').click();
    await page.locator('#confirmOk').click();
    await expect.poll(() => rows(page)).toEqual([]);
  });

  test('地点の削除（一覧の「削除」と右のゴミ箱）は確認を出す', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.3, 0.5);
    await clickMap(page, 0.6, 0.5);
    await page.locator('#points tr').nth(0).getByRole('button', { name: '地点 1 を削除' }).click();
    await expect(dialog(page)).toContainText('地点 1 を削除します');
    await page.locator('#confirmCancel').click();
    await expect(dialog(page)).toBeHidden();
    await page.waitForTimeout(100);
    expect(await rows(page)).toHaveLength(2);
    await page.locator('#remove').click();
    await expect(dialog(page)).toContainText('地点 2 を削除します');
    await page.locator('#confirmOk').click();
    await expect.poll(() => rows(page)).toHaveLength(1);
  });

  test('BGM を外すとき・画像を外すときも確認を出す', async ({ app: { page } }) => {
    await openAudio(page, 2);
    await page.locator('#removeAudio').click();
    await expect(dialog(page)).toContainText('BGM（bgm.wav）を外します');
    await expect(dialog(page)).toContainText('元に戻せません');
    await page.locator('#confirmCancel').click();
    await expect(page.locator('#audioName')).toHaveText('bgm.wav');

    await openImage(page);
    await page
      .locator('#addImageFile')
      .setInputFiles({ name: 'second.png', mimeType: 'image/png', buffer: makePng(320, 180) });
    await expect(page.locator('#sheetList li')).toHaveCount(2);
    await page.getByRole('button', { name: '画像 2 を外す' }).click();
    await expect(dialog(page)).toContainText('画像 2（second.png）を外します');
    await page.locator('#confirmCancel').click();
    await expect(page.locator('#sheetList li')).toHaveCount(2);
  });

  test('確認が出ているあいだは Space で再生しない（キャンセルのボタンが押される）', async ({ app: { page } }) => {
    await openImage(page);
    await clickMap(page, 0.3, 0.5);
    await page.locator('#clear').click();
    await page.keyboard.press('Space');
    await expect(dialog(page)).toBeHidden();
    await expect(page.locator('#play')).toHaveAttribute('aria-label', '再生');
    expect(await rows(page)).toHaveLength(1);
  });
});

test.describe('波形の拡大と再生速度', () => {
  const now = async (page) => +(await page.locator('#scrub').inputValue());
  /** 波形の下の「×4 ｜ 0.00〜5.00 秒」を [倍率, 始まり, 終わり] にする */
  const range = async (page) => {
    const m = (await page.locator('#waveRange').textContent()).match(/×(\d+) ｜ ([\d.]+)〜([\d.]+) 秒/);
    return m ? [+m[1], +m[2], +m[3]] : null;
  };
  /** 波形の横の割合 fx の所 */
  const waveAt = async (page, fx) => {
    const b = await page.locator('#wave').boundingBox();
    return [b.x + b.width * fx, b.y + b.height / 2];
  };

  test('0.5倍で再生すると、時間の半分だけ進む', async ({ app: { page, errors } }) => {
    await openAudio(page, 10);
    await page.locator('#speed [data-speed="0.5"]').click();
    await expect(page.locator('#speed [data-speed="0.5"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#play').click();
    await page.waitForTimeout(1200);
    await page.locator('#play').click();
    const t = await now(page);
    expect(t).toBeGreaterThan(0.35);
    expect(t).toBeLessThan(0.9);
    expect(errors).toEqual([]);
  });

  test('再生中に速度を変えても、その位置から続ける', async ({ app: { page } }) => {
    await openAudio(page, 10);
    await page.locator('#play').click();
    await page.waitForTimeout(600);
    await page.locator('#speed [data-speed="0.5"]').click();
    await expect(page.locator('#play')).toHaveAttribute('aria-label', '一時停止');
    const t = await now(page);
    expect(t).toBeGreaterThan(0.3);
    await page.locator('#play').click();
  });

  test('＋で拡大すると見える範囲が狭くなり、クリックした所の秒へ移る', async ({ app: { page } }) => {
    await openAudio(page, 20);
    expect(await range(page)).toEqual([1, 0, 20]);
    await page.locator('#waveIn').click();
    await page.locator('#waveIn').click();
    expect(await range(page)).toEqual([4, 0, 5]);
    const [x, y] = await waveAt(page, 0.5);
    await page.mouse.click(x, y);
    expect(Math.abs((await now(page)) - 2.5)).toBeLessThanOrEqual(0.05);
  });

  test('拡大は 32 倍まで、縮小は 1 倍まで', async ({ app: { page } }) => {
    await openAudio(page, 20);
    for (let i = 0; i < 7; i++) if (await page.locator('#waveIn').isEnabled()) await page.locator('#waveIn').click();
    expect((await range(page))[0]).toBe(32);
    await expect(page.locator('#waveIn')).toBeDisabled();
    for (let i = 0; i < 7; i++) if (await page.locator('#waveOut').isEnabled()) await page.locator('#waveOut').click();
    expect(await range(page)).toEqual([1, 0, 20]);
    await expect(page.locator('#waveOut')).toBeDisabled();
  });

  test('拡大したまま再生すると、再生位置が見える範囲から出ない', async ({ app: { page } }) => {
    await openAudio(page, 20);
    for (let i = 0; i < 5; i++) await page.locator('#waveIn').click();
    await page.locator('#play').click();
    await page.waitForTimeout(1500);
    await page.locator('#play').click();
    const t = await now(page),
      [, from, to] = await range(page);
    expect(t).toBeGreaterThan(0.8);
    expect(t).toBeGreaterThanOrEqual(from - 0.01);
    expect(t).toBeLessThanOrEqual(to + 0.01);
  });

  test('⌘（Ctrl）＋ホイールで、マウスの下の時刻を動かさずに拡大する', async ({ app: { page } }) => {
    await openAudio(page, 20);
    const [x, y] = await waveAt(page, 0.5);
    await page.mouse.move(x, y);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -100);
    await page.keyboard.up('Control');
    expect(await range(page)).toEqual([2, 5, 15]);
  });

  test('拡大中は横スクロールで見える範囲を動かす', async ({ app: { page } }) => {
    await openAudio(page, 20);
    await page.locator('#waveIn').click();
    await page.locator('#waveIn').click();
    const [x, y] = await waveAt(page, 0.5);
    await page.mouse.move(x, y);
    await page.mouse.wheel(300, 0);
    const [, from] = await range(page);
    expect(from).toBeGreaterThan(0);
  });
});
