/* =========================================================
   blackboard.js : 黒板プレビュー同期・Canvas描画（自動折り返し対応）
   ========================================================= */
(function () {
  window.EBApp = window.EBApp || {};

  const FONT_FAMILY = '"Hiragino Kaku Gothic ProN", "Hiragino Sans", "Meiryo", sans-serif';
  let inputs = null;

  function init(inputElements) {
    inputs = inputElements;
    Object.values(inputs).forEach((el) => {
      el.addEventListener('input', syncBoardText);
    });
  }

  function getCurrentData() {
    if (!inputs) {
      return { project: '', location: '', survey: '', date: '', remarks: '' };
    }
    return {
      project: inputs.project.value,
      location: inputs.location.value,
      survey: inputs.survey.value,
      date: inputs.date.value,
      remarks: inputs.remarks.value
    };
  }

  function setInputs(data) {
    if (!inputs) return;
    inputs.project.value = data.project || '';
    inputs.location.value = data.location || '';
    inputs.survey.value = data.survey || '';
    inputs.date.value = data.date || '';
    inputs.remarks.value = data.remarks || '';
    syncBoardText();
  }

  function syncBoardText() {
    const data = getCurrentData();
    window.EBApp.storage.saveCurrentData(data);

    ['pv', 'ov'].forEach((prefix) => {
      document.getElementById(`${prefix}-project`).textContent = data.project;
      document.getElementById(`${prefix}-location`).textContent = data.location;
      document.getElementById(`${prefix}-survey`).textContent = data.survey;
      document.getElementById(`${prefix}-date`).textContent = data.date;
      document.getElementById(`${prefix}-remarks`).textContent = data.remarks;
    });

    // カメラ画面が表示中の場合、黒板高さが変わるので位置を枠内に収め直す
    if (window.EBApp.camera && typeof window.EBApp.camera.clampBoardPosition === 'function') {
      window.EBApp.camera.clampBoardPosition();
    }
  }

  /**
   * 改行および幅超過でテキストを自動折り返しする
   */
  function wrapTextLines(ctx, text, maxWidth) {
    if (!text) return [];
    const safeMaxWidth = Math.max(1, maxWidth);
    const paragraphs = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const lines = [];

    paragraphs.forEach((para) => {
      if (para === '') {
        lines.push('');
        return;
      }
      let currentLine = '';
      for (const ch of para) {
        const testLine = currentLine + ch;
        if (ctx.measureText(testLine).width > safeMaxWidth && currentLine !== '') {
          lines.push(currentLine);
          currentLine = ch;
        } else {
          currentLine = testLine;
        }
      }
      if (currentLine !== '') {
        lines.push(currentLine);
      }
    });

    return lines;
  }

  /**
   * セル内に収まるように折り返し描画する（収まらない場合はフォントサイズを自動縮小）
   */
  function drawWrappedCellText(ctx, text, x, y, w, h, baseFontSize, align, valign) {
    if (!text) return;
    const padX = Math.max(2, baseFontSize * 0.4);
    const padY = Math.max(2, baseFontSize * 0.25);
    const innerW = Math.max(4, w - padX * 2);
    const innerH = Math.max(4, h - padY * 2);

    let fontSize = baseFontSize;
    const minFontSize = Math.max(8, baseFontSize * 0.45);
    let lines = [];
    let lineHeight = fontSize * 1.25;

    while (fontSize >= minFontSize) {
      ctx.font = `${fontSize}px ${FONT_FAMILY}`;
      lineHeight = fontSize * 1.25;
      lines = wrapTextLines(ctx, text, innerW);
      if (lines.length * lineHeight <= innerH + 0.5) {
        break;
      }
      fontSize -= Math.max(0.5, baseFontSize * 0.06);
    }

    // 最小フォントでもはみ出す行がある場合はセル内でクリップして描画
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 1, y + 1, Math.max(0, w - 2), Math.max(0, h - 2));
    ctx.clip();

    ctx.font = `${Math.max(minFontSize, fontSize)}px ${FONT_FAMILY}`;
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = align === 'center' ? 'center' : 'left';

    const totalTextH = lines.length * lineHeight;
    let startY;
    if (valign === 'top') {
      startY = y + padY + lineHeight / 2;
    } else {
      startY = y + (h - totalTextH) / 2 + lineHeight / 2;
    }
    const drawX = align === 'center' ? x + w / 2 : x + padX;

    lines.forEach((line, idx) => {
      ctx.fillText(line, drawX, startY + idx * lineHeight);
    });

    ctx.restore();
  }

  /**
   * Canvas上に工事用黒板をDOM表示と一致する比率で描画する
   */
  function drawBlackboardOnCanvas(ctx, x, y, w, h, boardEl) {
    const data = getCurrentData();
    const rowDefs = [
      { label: '業務名', val: data.project, fallbackRatio: 0.18, valign: 'middle' },
      { label: '地点名', val: data.location, fallbackRatio: 0.18, valign: 'middle' },
      { label: '調査名', val: data.survey, fallbackRatio: 0.18, valign: 'middle' },
      { label: '撮影日', val: data.date, fallbackRatio: 0.18, valign: 'middle' },
      { label: '備考', val: data.remarks, fallbackRatio: 0.28, valign: 'top' }
    ];

    // DOM黒板の実寸法比率を取得してズレを最小化
    let borderRatio = 0.015;
    let padRatio = 0.015;
    let col1Ratio = 0.28;
    let fontScale = 0.05;
    let rowRatios = rowDefs.map((r) => r.fallbackRatio);

    if (boardEl) {
      const boardRect = boardEl.getBoundingClientRect();
      const computed = window.getComputedStyle(boardEl);
      const table = boardEl.querySelector('table');
      const trs = table ? Array.from(table.querySelectorAll('tr')) : [];

      if (boardRect.width > 0) {
        const bwPx = parseFloat(computed.borderLeftWidth) || 3;
        const padPx = parseFloat(computed.paddingLeft) || 3;
        borderRatio = bwPx / boardRect.width;
        padRatio = padPx / boardRect.width;
      }

      if (table) {
        const tableComputed = window.getComputedStyle(table);
        const fsPx = parseFloat(tableComputed.fontSize);
        if (boardRect.width > 0 && fsPx > 0) {
          fontScale = fsPx / boardRect.width;
        }
        const firstTh = table.querySelector('th');
        const tableRect = table.getBoundingClientRect();
        if (firstTh && tableRect.width > 0) {
          col1Ratio = firstTh.getBoundingClientRect().width / tableRect.width;
        }
      }

      if (trs.length === rowDefs.length) {
        const heights = trs.map((tr) => tr.getBoundingClientRect().height);
        const sumH = heights.reduce((acc, v) => acc + v, 0);
        if (sumH > 0) {
          rowRatios = heights.map((hh) => hh / sumH);
        }
      }
    }

    const borderW = Math.max(2, w * borderRatio);
    const pad = Math.max(2, w * padRatio);

    // 外枠・背景
    ctx.save();
    ctx.fillStyle = '#1e4d2b';
    ctx.fillRect(x, y, w, h);

    ctx.lineWidth = borderW;
    ctx.strokeStyle = '#8b5a2b';
    ctx.strokeRect(x + borderW / 2, y + borderW / 2, w - borderW, h - borderW);

    const ix = x + borderW + pad;
    const iy = y + borderW + pad;
    const iw = Math.max(10, w - (borderW + pad) * 2);
    const ih = Math.max(10, h - (borderW + pad) * 2);
    const col1W = iw * col1Ratio;
    const col2W = iw - col1W;

    const baseFontSize = Math.max(9, w * fontScale);
    const gridLineW = Math.max(1, w * 0.0045);

    let curY = iy;
    rowDefs.forEach((row, idx) => {
      const rh = ih * rowRatios[idx];

      // 項目名セル背景
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(ix, curY, col1W, rh);

      // 枠線
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = gridLineW;
      ctx.strokeRect(ix, curY, col1W, rh);
      ctx.strokeRect(ix + col1W, curY, col2W, rh);

      // 項目名・値
      drawWrappedCellText(ctx, row.label, ix, curY, col1W, rh, baseFontSize, 'center', 'middle');
      drawWrappedCellText(ctx, row.val, ix + col1W, curY, col2W, rh, baseFontSize, 'left', row.valign);

      curY += rh;
    });

    ctx.restore();
  }

  window.EBApp.blackboard = {
    init,
    getCurrentData,
    setInputs,
    syncBoardText,
    drawBlackboardOnCanvas
  };
})();
