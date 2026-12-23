const agreeCheck = document.getElementById('agreeCheck');
const fullscreenBtn = document.getElementById('fullscreenBtn');
const exitBtn = document.getElementById('exitBtn');
const blackboard = document.getElementById('blackboard');
const todayDate = document.getElementById('todayDate');
const clearDateBtn = document.getElementById('clearDateBtn');
const autoResizeFields = document.querySelectorAll('.auto-resize');

// テキストエリアの高さを内容（改行・折り返し）に合わせて自動調整
function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 'px';
}

function resizeAllTextareas() {
  autoResizeFields.forEach(autoResize);
}

autoResizeFields.forEach((field) => {
  field.addEventListener('input', () => autoResize(field));
});

// 日付が未入力（Blank）かどうかの状態を更新
function updateDateEmptyState() {
  todayDate.classList.toggle('is-empty', !todayDate.value);
}

// 今日の日付を自動セット
todayDate.valueAsDate = new Date();
updateDateEmptyState();

// 初期描画時の高さ調整
resizeAllTextareas();

// 日付入力・クリア
todayDate.addEventListener('input', updateDateEmptyState);
todayDate.addEventListener('change', updateDateEmptyState);
clearDateBtn.addEventListener('click', () => {
  todayDate.value = '';
  updateDateEmptyState();
});

// 画面リサイズ・全画面切替時にテキストエリアの高さを再計算
function handleLayoutChange() {
  requestAnimationFrame(resizeAllTextareas);
}

window.addEventListener('resize', handleLayoutChange);
document.addEventListener('fullscreenchange', handleLayoutChange);
document.addEventListener('webkitfullscreenchange', handleLayoutChange);

// チェックボックスの状態に応じてボタンの有効/無効を切り替え
agreeCheck.addEventListener('change', () => {
  fullscreenBtn.disabled = !agreeCheck.checked;
});

// 全画面表示の実行（＋画面スリープ防止）
let wakeLock = null;
fullscreenBtn.addEventListener('click', async () => {
  try {
    if (blackboard.requestFullscreen) {
      await blackboard.requestFullscreen();
    } else if (blackboard.webkitRequestFullscreen) { // Safari対策
      await blackboard.webkitRequestFullscreen();
    }
    // 画面の自動ロック防止
    if ('wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch (err) {
    alert('全画面表示に切り替えられませんでした: ' + err.message);
  }
});

// 全画面解除
exitBtn.addEventListener('click', () => {
  if (document.exitFullscreen) {
    document.exitFullscreen();
  } else if (document.webkitExitFullscreen) {
    document.webkitExitFullscreen();
  }
  if (wakeLock) {
    wakeLock.release();
    wakeLock = null;
  }
});
