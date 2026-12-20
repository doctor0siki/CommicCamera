// 編集中の状態（画面のどこからでも読み書きする値をここに集める）

export const state = {
  /**
   * 編集中の画像（1枚目の右へ順につなぐ）。{ img, data（dataURL）, name } の一覧。
   * 変えるときは配列ごと置き換える（Undo の記録と、つないだ絵の計算の作り直しに使う）
   */
  images: [],
  /** 地点（キーフレーム）の一覧 */
  points: [],
  /** 選んでいる地点の番号（-1 = なし） */
  selected: -1,
  /** 地図をクリックしたときの動き：'add'（地点追加）／'move'（選択地点を移動） */
  mode: 'add',
  /** ドラッグ中の地点の番号（-1 = なし） */
  drag: -1,
  /** 地図でのドラッグの種類：'point'（地点を動かす）／'rotate'（枠を回す）／'pan'（表示を動かす） */
  dragMode: 'point',
  /** 地図の表示の拡大率と、ずらした量（canvas の画素） */
  mapView: { z: 1, x: 0, y: 0 },
  /** 地図の上にポインターがあるか（Space で表示を動かすため） */
  mapHover: false,
  /** Space を押しているか・押しているあいだに表示を動かしたか */
  spaceHeld: false,
  spacePanned: false,
  /** 動画の向き：'16:9'（横）／'9:16'（縦・ショート用） */
  ratio: '16:9',
  /** クオンタイズの格子の細かさ（拍の数。0.5 = 8分音符・1 = 4分音符 … 16 = 4小節） */
  grid: 1,
  /** 検出した拍（音源の秒・小さい順。BGM を開き直すと空に戻る） */
  beatTimes: [],
  /** 検出した拍のうち、1拍目にする拍の番号 */
  beatFirst: 0,
  /** 1番の地点の開始時刻（秒） */
  firstStart: 0,
  /** 再生位置（秒） */
  current: 0,
  /** 再生速度（0.5・0.75・1。試聴だけで、書き出しはいつも 1。保存しない） */
  speed: 1,
  /** 波形の倍率（core/view.js の ZOOMS）と、見える範囲の始まり（秒）。保存しない */
  waveZoom: 1,
  waveStart: 0,
  playing: false,
  /** 再生のたびに増やし、古い再生の処理を止める */
  playToken: 0,
  raf: 0,
  exporting: false,
  exportCancelled: false,
  imageReplacing: false,
};

export const audio = {
  ac: null,
  /** デコード済みの BGM */
  buffer: null,
  /** BGM の dataURL（プロジェクト保存用） */
  data: '',
  name: '',
  source: null,
  gain: null,
  /** 波形表示用の最大値の一覧 */
  peaks: null,
  /** 読み込みのたびに増やし、古い読み込みの結果を捨てる */
  loadToken: 0,
};
