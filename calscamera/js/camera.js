/* =========================================================
   camera.js : カメラ制御・ファインダー比率計算・ドラッグ・合成保存
   ========================================================= */
(function () {
  window.EBApp = window.EBApp || {};

  // CALS OFF 時に超高解像度端末で不安定になるのを防ぐ長辺上限
  const MAX_RAW_LONG_EDGE = 2560;
  const CALS_WIDTH = 1280;
  const CALS_HEIGHT = 960;
  const CALS_QUALITY = 0.8;
  const RAW_QUALITY = 0.92;

  // 黒板サイズはファインダー幅に対する割合で保持（縦横・端末サイズを問わず比率一致）
  const BOARD_SIZES = [
    { label: '小', widthRatio: 0.34 },
    { label: '中', widthRatio: 0.46 },
    { label: '大', widthRatio: 0.60 }
  ];

  let els = null;
  let mediaStream = null;
  let isCalsMode = true;
  let currentSizeIdx = 1;
  let currentBlobUrl = null;
  let currentFile = null;

  // 黒板の相対位置（0.0=左端/上端, 1.0=右端/下端。初期は左下）
  let normPosX = 0.04;
  let normPosY = 0.94;

  // ドラッグ状態
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let origLeft = 0;
  let origTop = 0;

  function init(elements) {
    els = elements;

    els.btnBackEdit.addEventListener('click', closeCamera);
    els.btnToggleCals.addEventListener('click', toggleCalsMode);
    els.btnBoardSize.addEventListener('click', cycleBoardSize);
    els.btnShutter.addEventListener('click', capturePhoto);
    els.btnCloseModal.addEventListener('click', closeResultModal);
    els.btnShare.addEventListener('click', shareCurrentPhoto);

    els.video.addEventListener('loadedmetadata', () => {
      updateCameraReadyState();
      layoutViewfinder();
    });
    els.video.addEventListener('loadeddata', updateCameraReadyState);
    els.video.addEventListener('canplay', updateCameraReadyState);

    // 画面回転・リサイズ時にファインダーと黒板位置を再計算
    window.addEventListener('resize', () => {
      if (els.screenCamera.classList.contains('active')) {
        layoutViewfinder();
      }
    });
    window.addEventListener('orientationchange', () => {
      setTimeout(() => {
        if (els.screenCamera.classList.contains('active')) {
          layoutViewfinder();
        }
      }, 150);
    });

    // ページ離脱（戻る・タブ終了等）時にカメラストリームを確実に解放
    window.addEventListener('pagehide', () => {
      stopStream();
      revokeCurrentBlob();
    });

    // ドラッグイベント（Pointer Events でタッチ＆マウス両対応）
    els.overlayBoard.addEventListener('pointerdown', onDragStart);
    els.overlayBoard.addEventListener('pointermove', onDragMove);
    els.overlayBoard.addEventListener('pointerup', onDragEnd);
    els.overlayBoard.addEventListener('pointercancel', onDragEnd);

    updateCalsButtonLabel();
    updateSizeButtonLabel();
    updateCameraReadyState();
  }

  /**
   * 現在のモードとカメラ実解像度に応じた出力スペックを返す
   */
  function getOutputSpec() {
    const vw = els.video.videoWidth;
    const vh = els.video.videoHeight;

    if (isCalsMode) {
      return {
        outW: CALS_WIDTH,
        outH: CALS_HEIGHT,
        quality: CALS_QUALITY,
        ratio: CALS_WIDTH / CALS_HEIGHT,
        label: `CALS (${CALS_WIDTH}×${CALS_HEIGHT})`
      };
    }

    if (vw > 0 && vh > 0) {
      const longEdge = Math.max(vw, vh);
      const scale = longEdge > MAX_RAW_LONG_EDGE ? MAX_RAW_LONG_EDGE / longEdge : 1;
      const outW = Math.round(vw * scale);
      const outH = Math.round(vh * scale);
      const cappedNote = scale < 1 ? '・上限調整' : '';
      return {
        outW,
        outH,
        quality: RAW_QUALITY,
        ratio: outW / outH,
        label: `端末比率 (${outW}×${outH}${cappedNote})`
      };
    }

    return {
      outW: CALS_WIDTH,
      outH: CALS_HEIGHT,
      quality: RAW_QUALITY,
      ratio: CALS_WIDTH / CALS_HEIGHT,
      label: '端末比率 (取得中...)'
    };
  }

  function updateCalsButtonLabel() {
    const spec = getOutputSpec();
    if (isCalsMode) {
      els.btnToggleCals.textContent = `CALS: ON (${CALS_WIDTH}×${CALS_HEIGHT})`;
      els.btnToggleCals.classList.add('cals-on');
      els.btnToggleCals.classList.remove('cals-off');
    } else {
      els.btnToggleCals.textContent = 'CALS: OFF (端末カメラ)';
      els.btnToggleCals.classList.remove('cals-on');
      els.btnToggleCals.classList.add('cals-off');
    }
    els.camInfo.textContent = `出力: ${spec.label} ／ 黒板は枠内でドラッグ移動できます`;
  }

  function updateSizeButtonLabel() {
    const cfg = BOARD_SIZES[currentSizeIdx];
    els.btnBoardSize.textContent = `黒板: ${cfg.label}`;
  }

  function updateCameraReadyState() {
    const ready = els.video.readyState >= 2 && els.video.videoWidth > 0 && els.video.videoHeight > 0;
    els.btnShutter.disabled = !ready;
  }

  /**
   * ステージ領域に収まる最大の「出力アスペクト比一致」ファインダーサイズを算出して適用
   */
  function layoutViewfinder() {
    if (!els || !els.screenCamera.classList.contains('active')) return;

    const spec = getOutputSpec();
    const stageStyle = window.getComputedStyle(els.camStage);
    const padX = (parseFloat(stageStyle.paddingLeft) || 0) + (parseFloat(stageStyle.paddingRight) || 0);
    const padY = (parseFloat(stageStyle.paddingTop) || 0) + (parseFloat(stageStyle.paddingBottom) || 0);
    const infoH = els.camInfo.getBoundingClientRect().height + 8;

    const availW = Math.max(120, els.camStage.clientWidth - padX);
    const availH = Math.max(100, els.camStage.clientHeight - padY - infoH);

    let vfW = availW;
    let vfH = vfW / spec.ratio;
    if (vfH > availH) {
      vfH = availH;
      vfW = vfH * spec.ratio;
    }

    vfW = Math.floor(vfW);
    vfH = Math.floor(vfH);

    els.viewfinder.style.width = `${vfW}px`;
    els.viewfinder.style.height = `${vfH}px`;

    applyBoardSize(vfW);
    applyNormalizedBoardPosition();
    updateCalsButtonLabel();
  }

  function applyBoardSize(vfW) {
    const cfg = BOARD_SIZES[currentSizeIdx];
    const targetW = Math.max(96, Math.round(vfW * cfg.widthRatio));
    const fontSize = Math.max(7.5, Math.min(15, targetW * 0.052));
    const borderW = Math.max(2, Math.round(targetW * 0.016));
    const pad = Math.max(2, Math.round(targetW * 0.015));

    els.overlayBoard.style.width = `${targetW}px`;
    els.overlayBoard.style.borderWidth = `${borderW}px`;
    els.overlayBoard.style.padding = `${pad}px`;
    els.overlayBoard.querySelector('table').style.fontSize = `${fontSize.toFixed(1)}px`;
  }

  function applyNormalizedBoardPosition() {
    const vfW = els.viewfinder.clientWidth;
    const vfH = els.viewfinder.clientHeight;
    const bw = els.overlayBoard.offsetWidth;
    const bh = els.overlayBoard.offsetHeight;

    const maxLeft = Math.max(0, vfW - bw);
    const maxTop = Math.max(0, vfH - bh);

    const left = Math.round(Math.max(0, Math.min(1, normPosX)) * maxLeft);
    const top = Math.round(Math.max(0, Math.min(1, normPosY)) * maxTop);

    els.overlayBoard.style.left = `${left}px`;
    els.overlayBoard.style.top = `${top}px`;
  }

  function clampBoardPosition() {
    if (!els || !els.screenCamera.classList.contains('active')) return;
    const vfW = els.viewfinder.clientWidth;
    const vfH = els.viewfinder.clientHeight;
    const bw = els.overlayBoard.offsetWidth;
    const bh = els.overlayBoard.offsetHeight;

    const maxLeft = Math.max(0, vfW - bw);
    const maxTop = Math.max(0, vfH - bh);

    const curLeft = parseFloat(els.overlayBoard.style.left) || 0;
    const curTop = parseFloat(els.overlayBoard.style.top) || 0;

    const clampedLeft = Math.max(0, Math.min(maxLeft, curLeft));
    const clampedTop = Math.max(0, Math.min(maxTop, curTop));

    els.overlayBoard.style.left = `${clampedLeft}px`;
    els.overlayBoard.style.top = `${clampedTop}px`;

    normPosX = maxLeft > 0 ? clampedLeft / maxLeft : 0;
    normPosY = maxTop > 0 ? clampedTop / maxTop : 0;
  }

  async function openCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert('このブラウザ環境ではカメラAPIが利用できません。HTTPS環境（またはlocalhost）でアクセスしてください。');
      return;
    }

    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1440 }
        },
        audio: false
      });

      els.video.srcObject = mediaStream;
      els.screenEdit.classList.add('hidden');
      els.screenCamera.classList.add('active');
      updateCameraReadyState();
      layoutViewfinder();
      await els.video.play().catch(() => {});
    } catch (err) {
      alert(`カメラの起動に失敗しました。HTTPS環境か、カメラ権限が許可されているか確認してください。\nエラー: ${err.message}`);
    }
  }

  function closeCamera() {
    stopStream();
    closeResultModal();
    els.screenCamera.classList.remove('active');
    els.screenEdit.classList.remove('hidden');
  }

  function stopStream() {
    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => track.stop());
      mediaStream = null;
    }
    els.video.srcObject = null;
    updateCameraReadyState();
  }

  function toggleCalsMode() {
    isCalsMode = !isCalsMode;
    layoutViewfinder();
  }

  function cycleBoardSize() {
    currentSizeIdx = (currentSizeIdx + 1) % BOARD_SIZES.length;
    updateSizeButtonLabel();
    applyBoardSize(els.viewfinder.clientWidth);
    applyNormalizedBoardPosition();
  }

  function onDragStart(e) {
    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    origLeft = parseFloat(els.overlayBoard.style.left) || 0;
    origTop = parseFloat(els.overlayBoard.style.top) || 0;
    els.overlayBoard.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  function onDragMove(e) {
    if (!isDragging) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;

    const maxLeft = Math.max(0, els.viewfinder.clientWidth - els.overlayBoard.offsetWidth);
    const maxTop = Math.max(0, els.viewfinder.clientHeight - els.overlayBoard.offsetHeight);

    const nextLeft = Math.max(0, Math.min(maxLeft, origLeft + dx));
    const nextTop = Math.max(0, Math.min(maxTop, origTop + dy));

    els.overlayBoard.style.left = `${nextLeft}px`;
    els.overlayBoard.style.top = `${nextTop}px`;

    normPosX = maxLeft > 0 ? nextLeft / maxLeft : 0;
    normPosY = maxTop > 0 ? nextTop / maxTop : 0;
  }

  function onDragEnd(e) {
    if (!isDragging) return;
    isDragging = false;
    try {
      els.overlayBoard.releasePointerCapture(e.pointerId);
    } catch (_err) {
      // 無視
    }
    clampBoardPosition();
  }

  function capturePhoto() {
    const vw = els.video.videoWidth;
    const vh = els.video.videoHeight;
    if (els.video.readyState < 2 || vw === 0 || vh === 0) {
      alert('カメラ映像の準備中です。少し待ってからもう一度撮影してください。');
      return;
    }

    const spec = getOutputSpec();
    const canvas = els.canvas;
    const ctx = canvas.getContext('2d');
    canvas.width = spec.outW;
    canvas.height = spec.outH;

    // 1. ファインダーの object-fit: cover と同一の中央クロップで映像を描画
    const targetRatio = spec.outW / spec.outH;
    const videoRatio = vw / vh;
    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;

    if (videoRatio > targetRatio) {
      sw = vh * targetRatio;
      sx = (vw - sw) / 2;
    } else if (videoRatio < targetRatio) {
      sh = vw / targetRatio;
      sy = (vh - sh) / 2;
    }

    ctx.drawImage(els.video, sx, sy, sw, sh, 0, 0, spec.outW, spec.outH);

    // 2. ファインダー基準の比率で黒板を描画（ファインダーと出力の比率が一致しているため歪みゼロ）
    const vfRect = els.viewfinder.getBoundingClientRect();
    const boardRect = els.overlayBoard.getBoundingClientRect();

    const bx = ((boardRect.left - vfRect.left) / vfRect.width) * spec.outW;
    const by = ((boardRect.top - vfRect.top) / vfRect.height) * spec.outH;
    const bw = (boardRect.width / vfRect.width) * spec.outW;
    const bh = (boardRect.height / vfRect.height) * spec.outH;

    window.EBApp.blackboard.drawBlackboardOnCanvas(ctx, bx, by, bw, bh, els.overlayBoard);

    // 3. JPEG Blob生成 → 確認モーダル表示
    canvas.toBlob((blob) => {
      if (!blob) {
        alert('画像の生成に失敗しました。');
        return;
      }

      revokeCurrentBlob();
      currentBlobUrl = URL.createObjectURL(blob);

      const fileName = `eb_${window.EBApp.storage.formatTimestampForFile()}.jpg`;
      currentFile = typeof File === 'function'
        ? new File([blob], fileName, { type: 'image/jpeg' })
        : null;

      els.resultImg.src = currentBlobUrl;
      els.btnDownload.href = currentBlobUrl;
      els.btnDownload.download = fileName;

      const sizeKB = Math.round(blob.size / 1024);
      els.resultMeta.textContent = `${spec.outW}×${spec.outH} ／ 約 ${sizeKB} KB`;

      // Web Share API（ファイル共有対応ブラウザのみボタン表示）
      const canFileShare = Boolean(
        currentFile &&
        navigator.canShare &&
        navigator.canShare({ files: [currentFile] })
      );
      els.btnShare.classList.toggle('hidden', !canFileShare);

      els.resultModal.classList.add('active');
    }, 'image/jpeg', spec.quality);
  }

  async function shareCurrentPhoto() {
    if (!currentFile || !navigator.share) return;
    try {
      await navigator.share({ files: [currentFile], title: '電子小黒板写真' });
    } catch (_err) {
      // ユーザーキャンセル等は無視
    }
  }

  function closeResultModal() {
    els.resultModal.classList.remove('active');
    els.resultImg.removeAttribute('src');
    revokeCurrentBlob();
    currentFile = null;
  }

  function revokeCurrentBlob() {
    if (currentBlobUrl) {
      URL.revokeObjectURL(currentBlobUrl);
      currentBlobUrl = null;
    }
  }

  window.EBApp.camera = {
    init,
    openCamera,
    closeCamera,
    clampBoardPosition
  };
})();
