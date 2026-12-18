// 起動：各パネルの操作をつなぎ、既定 BGM を読み込む
import { $ } from './dom.js';
import { historyStep } from './history.js';
import { bindMap } from './ui/map.js';
import { bindKeyframes } from './ui/keyframes.js';
import { bindTimeline } from './ui/timeline.js';
import { bindFiles, loadDefaultAudio } from './ui/files.js';
import { bindExport } from './ui/export.js';
import { bindShortcuts } from './ui/shortcuts.js';

$('undo').onclick = () => historyStep(false);
$('redo').onclick = () => historyStep(true);
bindMap();
bindKeyframes();
bindTimeline();
bindFiles();
bindExport();
bindShortcuts();
loadDefaultAudio();
