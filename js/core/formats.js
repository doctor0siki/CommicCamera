// 動画の書き出し形式

const VIDEO_ONLY = [
  'video/mp4;codecs=avc1.420034',
  'video/mp4;codecs=avc1.42001f',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];
const WITH_AUDIO = [
  'video/mp4;codecs=avc1.420034,mp4a.40.2',
  'video/mp4;codecs=avc1.42001f,mp4a.40.2',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

/** このブラウザで書き出せる形式（優先順） */
export function formats(withAudio = false, isSupported = (t) => globalThis.MediaRecorder?.isTypeSupported(t)) {
  return (withAudio ? WITH_AUDIO : VIDEO_ONLY).filter((t) => isSupported(t));
}

/** 形式の一覧を、画面に出す短い説明にする */
export function formatLabel(list) {
  return list[0]?.includes('mp4') ? 'MP4 対応' : list.length ? 'WebM 対応' : '書き出し非対応';
}
