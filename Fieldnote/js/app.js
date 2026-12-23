(() => {
  'use strict';

  const DRAFT_STORAGE_KEY = 'fieldnote_lite_draft_v1';
  const RECORDS_STORAGE_KEY = 'fieldnote_lite_records_v1';
  const UTF8_BOM = '\uFEFF';

  let masterData = null;
  let state = null;
  let savedRecords = [];
  let editingRecordId = null;
  let toastTimer = null;

  // ==================== Utility Functions ====================
  function pad2(num) {
    return String(num).padStart(2, '0');
  }

  function getTodayString() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function getNowTimeString() {
    const d = new Date();
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function createEmptyRows(count) {
    const rows = [];
    for (let i = 0; i < count; i++) {
      rows.push({ item: '', option: '', value: '' });
    }
    return rows;
  }

  function createDefaultState() {
    const defaultRows = (masterData && masterData.meta && masterData.meta.defaultRows) || 10;
    return {
      header: {
        projectName: '',
        siteName1: '',
        siteName2: '',
        siteName3: '',
        surveyDate: getTodayString(),
        surveyTime: getNowTimeString(),
        surveyor: '',
        surveyType: ''
      },
      rows: createEmptyRows(defaultRows)
    };
  }

  function toHalfWidthNumber(str) {
    return String(str)
      .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
      .replace(/[－ー―‐]/g, '-')
      .replace(/[＋]/g, '+')
      .replace(/[．。]/g, '.')
      .trim();
  }

  function isNumericString(str) {
    if (str === '') return false;
    return /^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(str);
  }

  function isIntegerString(str) {
    if (str === '') return false;
    return /^[+-]?\d+$/.test(str);
  }

  function countDecimalPlaces(str) {
    const idx = str.indexOf('.');
    return idx === -1 ? 0 : str.length - idx - 1;
  }

  function sanitizeFilenamePart(str) {
    return String(str || '')
      .trim()
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .slice(0, 30);
  }

  function showToast(message) {
    const el = document.getElementById('toast');
    el.textContent = message;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.add('hidden');
    }, 2800);
  }

  function updateAutosaveIndicator(text) {
    const el = document.getElementById('autosaveStatus');
    if (el) el.textContent = text;
  }

  // ==================== Master Data Loading ====================
  async function loadMasterData() {
    // Try loading external JSON first (works on HTTP/HTTPS servers), fall back to bundled master.js for file://
    if (window.location.protocol !== 'file:') {
      try {
        const res = await fetch('data/master.json', { cache: 'no-cache' });
        if (res.ok) {
          return await res.json();
        }
      } catch (e) {
        // Fallback below
      }
    }
    if (window.FIELDNOTE_MASTER_FALLBACK) {
      return window.FIELDNOTE_MASTER_FALLBACK;
    }
    throw new Error('マスターデータ（data/master.json / data/master.js）を読み込めませんでした。');
  }

  // ==================== Input Validation (Excel `input` sheet logic) ====================
  function getRuleForItem(itemName) {
    if (!itemName || !masterData || !masterData.inputRules) {
      return (masterData && masterData.defaultInputRule) || 'free';
    }
    if (Object.prototype.hasOwnProperty.call(masterData.inputRules, itemName)) {
      return masterData.inputRules[itemName];
    }
    return masterData.defaultInputRule || 'free';
  }

  function describeRule(rule) {
    if (rule === 'text') {
      return {
        short: 'テキスト',
        placeholder: '文字列を入力',
        inputMode: 'text',
        badgeClass: 'rule-text',
        detail: '文字列のみ許可（数値のみの入力はエラー）'
      };
    }
    if (rule === 0) {
      return {
        short: '整数 (0)',
        placeholder: '整数を入力（例: 45）',
        inputMode: 'numeric',
        badgeClass: 'rule-int',
        detail: '整数のみ許可（小数不可）'
      };
    }
    if (typeof rule === 'number' && rule < 0) {
      const decimals = Math.abs(rule);
      const example = decimals === 1 ? '12.3' : decimals === 2 ? '1.25' : '0.125';
      return {
        short: `数値 (小数${decimals}位目安)`,
        placeholder: `数値を入力（例: ${example}）`,
        inputMode: 'decimal',
        badgeClass: 'rule-dec',
        detail: `数値を許可（小数第${decimals}位までの入力を推奨）`
      };
    }
    return {
      short: '自由入力',
      placeholder: '自由入力',
      inputMode: 'text',
      badgeClass: 'rule-free',
      detail: '任意の文字・数値を入力可能'
    };
  }

  /**
   * Reproduces Excel x14 custom validation formula on note!D12:D21:
   * IFS(
   *   rule="text", ISTEXT(val),
   *   rule=0,      AND(ISNUMBER(val), INT(val)=val),
   *   rule<0,      ISNUMBER(val),
   *   rule="free", TRUE
   * )
   * Empty values are always valid (allowBlank="1").
   */
  function validateCellValue(itemName, rawValue) {
    const val = String(rawValue == null ? '' : rawValue).trim();
    const rule = getRuleForItem(itemName);
    if (val === '') {
      return { valid: true, warning: '', error: '', rule };
    }

    if (rule === 'text') {
      // In Excel, entering pure numbers makes ISTEXT() FALSE
      if (isNumericString(toHalfWidthNumber(val))) {
        return {
          valid: false,
          warning: '',
          error: '文字列（テキスト）を入力してください',
          rule
        };
      }
      return { valid: true, warning: '', error: '', rule };
    }

    if (rule === 0) {
      const normalized = toHalfWidthNumber(val);
      if (!isIntegerString(normalized)) {
        return {
          valid: false,
          warning: '',
          error: '整数を入力してください（小数・文字は不可）',
          rule
        };
      }
      return { valid: true, warning: '', error: '', rule };
    }

    if (typeof rule === 'number' && rule < 0) {
      const normalized = toHalfWidthNumber(val);
      if (!isNumericString(normalized)) {
        return {
          valid: false,
          warning: '',
          error: '数値を入力してください',
          rule
        };
      }
      const maxDecimals = Math.abs(rule);
      const actualDecimals = countDecimalPlaces(normalized);
      if (actualDecimals > maxDecimals) {
        return {
          valid: true,
          warning: `目安：小数第${maxDecimals}位まで（現在 ${actualDecimals} 桁）`,
          error: '',
          rule
        };
      }
      return { valid: true, warning: '', error: '', rule };
    }

    return { valid: true, warning: '', error: '', rule };
  }

  function validateAllRows() {
    const errors = [];
    state.rows.forEach((row, idx) => {
      const res = validateCellValue(row.item, row.value);
      if (!res.valid) {
        errors.push({ rowIndex: idx, item: row.item || `行${idx + 1}`, message: res.error });
      }
    });
    return errors;
  }

  // ==================== Persistence (localStorage) ====================
  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(state));
      const now = new Date();
      updateAutosaveIndicator(`自動保存 ${pad2(now.getHours())}:${pad2(now.getMinutes())}`);
    } catch (e) {
      updateAutosaveIndicator('保存領域エラー');
    }
  }

  function loadDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      const base = createDefaultState();
      if (parsed && parsed.header && Array.isArray(parsed.rows)) {
        return {
          header: { ...base.header, ...parsed.header },
          rows: parsed.rows.length > 0 ? parsed.rows : base.rows
        };
      }
    } catch (e) {
      // ignore corrupted draft
    }
    return createDefaultState();
  }

  function loadSavedRecords() {
    try {
      const raw = localStorage.getItem(RECORDS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function persistSavedRecords() {
    try {
      localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(savedRecords));
    } catch (e) {
      showToast('端末の保存容量が不足しています');
    }
    renderRecordsTab();
  }

  // ==================== CSV Generation (UTF-8 with BOM) ====================
  function escapeCsvCell(value) {
    const str = value == null ? '' : String(value);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function rowsToCsv(matrix) {
    return matrix.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n') + '\r\n';
  }

  function buildTableCsvForRecords(recordsList) {
    const headers = [
      '業務名',
      '地点名1',
      '地点名2',
      '地点名3',
      '調査年月日',
      '時刻',
      '調査員',
      '調査内容',
      '項目',
      '選択値',
      '入力値'
    ];
    const matrix = [headers];

    recordsList.forEach((rec) => {
      const h = rec.header || {};
      const filledRows = (rec.rows || []).filter(
        (r) => (r.item && r.item.trim() !== '') || (r.option && r.option.trim() !== '') || (r.value && r.value.trim() !== '')
      );

      if (filledRows.length === 0) {
        matrix.push([
          h.projectName || '',
          h.siteName1 || '',
          h.siteName2 || '',
          h.siteName3 || '',
          h.surveyDate || '',
          h.surveyTime || '',
          h.surveyor || '',
          h.surveyType || '',
          '',
          '',
          ''
        ]);
      } else {
        filledRows.forEach((r) => {
          matrix.push([
            h.projectName || '',
            h.siteName1 || '',
            h.siteName2 || '',
            h.siteName3 || '',
            h.surveyDate || '',
            h.surveyTime || '',
            h.surveyor || '',
            h.surveyType || '',
            r.item || '',
            r.option || '',
            r.value || ''
          ]);
        });
      }
    });

    return rowsToCsv(matrix);
  }

  function buildSheetCsvForRecord(rec) {
    const h = rec.header || {};
    const matrix = [
      ['業務名', h.projectName || '', ''],
      ['地点名1', h.siteName1 || '', ''],
      ['地点名2', h.siteName2 || '', ''],
      ['地点名3', h.siteName3 || '', ''],
      ['調査年月日', h.surveyDate || '', ''],
      ['時刻', h.surveyTime || '', ''],
      ['調査員', h.surveyor || '', ''],
      ['調査内容', h.surveyType || '', ''],
      ['', '', ''],
      ['項目', '選択値', '入力値']
    ];

    (rec.rows || []).forEach((r) => {
      if ((r.item && r.item.trim() !== '') || (r.option && r.option.trim() !== '') || (r.value && r.value.trim() !== '')) {
        matrix.push([r.item || '', r.option || '', r.value || '']);
      }
    });

    return rowsToCsv(matrix);
  }

  function generateCurrentCsv() {
    const format = document.getElementById('csvFormatSelect').value;
    if (format === 'sheet') {
      return buildSheetCsvForRecord(state);
    }
    return buildTableCsvForRecords([state]);
  }

  function buildCsvFilename(prefix, rec) {
    const datePart = (rec && rec.header && rec.header.surveyDate ? rec.header.surveyDate.replace(/-/g, '') : getTodayString().replace(/-/g, ''));
    const timePart = (rec && rec.header && rec.header.surveyTime ? rec.header.surveyTime.replace(/:/g, '') : getNowTimeString().replace(/:/g, ''));
    const sitePart = rec && rec.header ? sanitizeFilenamePart(rec.header.siteName1 || rec.header.surveyType) : '';
    const parts = [prefix, datePart, timePart];
    if (sitePart) parts.push(sitePart);
    return `${parts.join('_')}.csv`;
  }

  function downloadCsvWithBom(csvText, filename) {
    // Explicit UTF-8 BOM (EF BB BF) for Excel on Windows/Mac and smartphone viewers
    const blob = new Blob([UTF8_BOM, csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    // Delay revoke for mobile Safari / Android Chrome download stability
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // ==================== UI Rendering: Note Form ====================
  function populateSurveyTypeSelect() {
    const select = document.getElementById('surveyType');
    select.innerHTML = '<option value="">-- 選択してください --</option>';
    masterData.surveyTypes.forEach((st) => {
      const opt = document.createElement('option');
      opt.value = st;
      opt.textContent = st;
      select.appendChild(opt);
    });
  }

  function syncHeaderToDom() {
    const h = state.header;
    document.getElementById('projectName').value = h.projectName || '';
    document.getElementById('siteName1').value = h.siteName1 || '';
    document.getElementById('siteName2').value = h.siteName2 || '';
    document.getElementById('siteName3').value = h.siteName3 || '';
    document.getElementById('surveyDate').value = h.surveyDate || '';
    document.getElementById('surveyTime').value = h.surveyTime || '';
    document.getElementById('surveyor').value = h.surveyor || '';
    document.getElementById('surveyType').value = h.surveyType || '';

    const presetBtn = document.getElementById('btnFillPreset');
    const items = masterData.surveyItems[h.surveyType] || [];
    presetBtn.disabled = !h.surveyType || items.length === 0;

    const banner = document.getElementById('editingBanner');
    if (editingRecordId) {
      banner.textContent = '保存済み記録を編集中（上書き保存できます）';
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
  }

  function renderValidationSummary() {
    const errors = validateAllRows();
    const box = document.getElementById('validationSummary');
    if (errors.length === 0) {
      box.classList.add('hidden');
      box.textContent = '';
    } else {
      box.classList.remove('hidden');
      box.textContent = `入力規則エラーが ${errors.length} 件あります（${errors.map((e) => `${e.rowIndex + 1}行目: ${e.item}`).join('、')}）。赤枠の入力内容を確認してください。`;
    }
  }

  function renderRows() {
    const container = document.getElementById('itemsContainer');
    container.innerHTML = '';

    const surveyType = state.header.surveyType;
    const availableItems = surveyType ? (masterData.surveyItems[surveyType] || []) : [];
    const isFreeItemMode = surveyType === 'その他';

    state.rows.forEach((row, idx) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'item-row';
      rowEl.dataset.index = String(idx);

      // 1. Row Number
      const idxEl = document.createElement('div');
      idxEl.className = 'row-index';
      idxEl.textContent = `${idx + 1}`;
      rowEl.appendChild(idxEl);

      // 2. Item column (B12:B21 -> INDIRECT($C$10))
      const itemWrap = document.createElement('div');
      itemWrap.className = 'cell-wrap';

      const itemMobLabel = document.createElement('span');
      itemMobLabel.className = 'mobile-col-label';
      itemMobLabel.textContent = '項目（B列）';
      itemWrap.appendChild(itemMobLabel);

      if (isFreeItemMode) {
        const itemInput = document.createElement('input');
        itemInput.type = 'text';
        itemInput.className = 'field-input field-accent-select';
        itemInput.placeholder = '任意の項目名を入力';
        itemInput.value = row.item || '';
        itemInput.addEventListener('input', (e) => {
          state.rows[idx].item = e.target.value;
          saveDraft();
        });
        itemWrap.appendChild(itemInput);
      } else {
        const itemSelect = document.createElement('select');
        itemSelect.className = 'field-select field-accent-select';
        itemSelect.setAttribute('aria-label', `${idx + 1}行目の項目`);

        const blankOpt = document.createElement('option');
        blankOpt.value = '';
        blankOpt.textContent = surveyType ? '-- 項目を選択 --' : '先に調査内容を選択';
        itemSelect.appendChild(blankOpt);

        availableItems.forEach((itemName) => {
          const opt = document.createElement('option');
          opt.value = itemName;
          opt.textContent = itemName;
          itemSelect.appendChild(opt);
        });

        // If row has an item not in current list (e.g. legacy value), keep it visible
        if (row.item && !availableItems.includes(row.item)) {
          const legacyOpt = document.createElement('option');
          legacyOpt.value = row.item;
          legacyOpt.textContent = `${row.item}（リスト外）`;
          itemSelect.appendChild(legacyOpt);
        }

        itemSelect.value = row.item || '';
        itemSelect.disabled = !surveyType;

        itemSelect.addEventListener('change', (e) => {
          const newItem = e.target.value;
          state.rows[idx].item = newItem;
          // Reset option if no longer valid for new item
          const opts = masterData.itemOptions[newItem] || [];
          if (!opts.includes(state.rows[idx].option)) {
            state.rows[idx].option = '';
          }
          saveDraft();
          renderRows();
        });
        itemWrap.appendChild(itemSelect);
      }
      rowEl.appendChild(itemWrap);

      // 3. Option column (C12:C21 -> INDIRECT($B行))
      const optWrap = document.createElement('div');
      optWrap.className = 'cell-wrap';

      const optMobLabel = document.createElement('span');
      optMobLabel.className = 'mobile-col-label';
      optMobLabel.textContent = '選択値（C列）';
      optWrap.appendChild(optMobLabel);

      const choices = row.item ? (masterData.itemOptions[row.item] || []) : [];
      const optSelect = document.createElement('select');
      optSelect.className = choices.length > 0 ? 'field-select field-accent-select' : 'field-select';
      optSelect.setAttribute('aria-label', `${idx + 1}行目の選択値`);

      const optBlank = document.createElement('option');
      optBlank.value = '';
      if (!row.item) {
        optBlank.textContent = '—';
      } else if (choices.length === 0) {
        optBlank.textContent = '—（右欄に手入力）';
      } else {
        optBlank.textContent = '-- 選択 --';
      }
      optSelect.appendChild(optBlank);

      choices.forEach((choice) => {
        const opt = document.createElement('option');
        opt.value = choice;
        opt.textContent = choice;
        optSelect.appendChild(opt);
      });

      if (row.option && !choices.includes(row.option)) {
        const legacyOpt = document.createElement('option');
        legacyOpt.value = row.option;
        legacyOpt.textContent = row.option;
        optSelect.appendChild(legacyOpt);
      }

      optSelect.value = row.option || '';
      optSelect.disabled = !row.item || choices.length === 0;

      optSelect.addEventListener('change', (e) => {
        state.rows[idx].option = e.target.value;
        saveDraft();
      });
      optWrap.appendChild(optSelect);
      rowEl.appendChild(optWrap);

      // 4. Value input column (D12:D21 -> VLOOKUP(B行, input!A1:B39, 2, FALSE))
      const valWrap = document.createElement('div');
      valWrap.className = 'cell-wrap';

      const valMobLabel = document.createElement('span');
      valMobLabel.className = 'mobile-col-label';
      valMobLabel.textContent = '手入力 / 数値（D列）';
      valWrap.appendChild(valMobLabel);

      const rule = getRuleForItem(row.item);
      const ruleInfo = describeRule(rule);
      const unit = (row.item && masterData.itemUnits && masterData.itemUnits[row.item]) || '';

      const inputBoxWrap = document.createElement('div');
      inputBoxWrap.className = 'value-input-wrap';

      const valInput = document.createElement('input');
      valInput.type = 'text';
      valInput.className = 'field-input';
      valInput.setAttribute('inputmode', ruleInfo.inputMode);
      valInput.setAttribute('aria-label', `${idx + 1}行目の入力値`);
      valInput.placeholder = row.item ? ruleInfo.placeholder : '項目選択後に入力';
      valInput.value = row.value || '';

      inputBoxWrap.appendChild(valInput);

      if (unit) {
        valInput.classList.add('has-unit');
        const unitSpan = document.createElement('span');
        unitSpan.className = 'unit-tag';
        unitSpan.textContent = unit;
        inputBoxWrap.appendChild(unitSpan);
      }
      valWrap.appendChild(inputBoxWrap);

      const metaDiv = document.createElement('div');
      metaDiv.className = 'cell-meta';

      const ruleSpan = document.createElement('span');
      ruleSpan.className = 'rule-mini';
      ruleSpan.textContent = row.item ? `規則: ${ruleInfo.short}` : '';
      metaDiv.appendChild(ruleSpan);

      const msgSpan = document.createElement('span');
      metaDiv.appendChild(msgSpan);
      valWrap.appendChild(metaDiv);

      function applyValidationVisuals() {
        const res = validateCellValue(state.rows[idx].item, state.rows[idx].value);
        valInput.classList.remove('is-invalid', 'is-warn');
        rowEl.classList.remove('has-error');
        msgSpan.className = '';
        msgSpan.textContent = '';

        if (!res.valid) {
          valInput.classList.add('is-invalid');
          rowEl.classList.add('has-error');
          msgSpan.className = 'msg-error';
          msgSpan.textContent = res.error;
        } else if (res.warning) {
          valInput.classList.add('is-warn');
          msgSpan.className = 'msg-warn';
          msgSpan.textContent = res.warning;
        }
        renderValidationSummary();
      }

      valInput.addEventListener('input', (e) => {
        state.rows[idx].value = e.target.value;
        applyValidationVisuals();
        saveDraft();
      });

      valInput.addEventListener('blur', (e) => {
        // Normalize full-width digits/minus/dot on numeric fields for mobile convenience
        if (typeof rule === 'number' && e.target.value.trim() !== '') {
          const normalized = toHalfWidthNumber(e.target.value);
          if (normalized !== e.target.value) {
            e.target.value = normalized;
            state.rows[idx].value = normalized;
            applyValidationVisuals();
            saveDraft();
          }
        }
      });

      // Apply initial state
      applyValidationVisuals();
      rowEl.appendChild(valWrap);

      // 5. Delete row button
      const delWrap = document.createElement('div');
      delWrap.className = 'row-del-wrap';
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-icon';
      delBtn.title = 'この行を削除';
      delBtn.setAttribute('aria-label', `${idx + 1}行目を削除`);
      delBtn.textContent = '×';
      delBtn.addEventListener('click', () => {
        if (state.rows.length <= 1) {
          state.rows[0] = { item: '', option: '', value: '' };
        } else {
          state.rows.splice(idx, 1);
        }
        saveDraft();
        renderRows();
      });
      delWrap.appendChild(delBtn);
      rowEl.appendChild(delWrap);

      container.appendChild(rowEl);
    });

    renderValidationSummary();
  }

  // ==================== UI Rendering: Records Tab ====================
  function renderRecordsTab() {
    const badge = document.getElementById('recordsCountBadge');
    badge.textContent = String(savedRecords.length);

    const btnAllCsv = document.getElementById('btnDownloadAllCsv');
    const btnClearAll = document.getElementById('btnClearAllRecords');
    btnAllCsv.disabled = savedRecords.length === 0;
    btnClearAll.disabled = savedRecords.length === 0;

    const listEl = document.getElementById('recordsList');
    listEl.innerHTML = '';

    if (savedRecords.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = '保存済みの記録はまだありません。「野帳入力」タブの「記録リストに保存」から追加できます。';
      listEl.appendChild(empty);
      return;
    }

    savedRecords.forEach((rec) => {
      const card = document.createElement('div');
      card.className = 'record-card';

      const h = rec.header || {};
      const sites = [h.siteName1, h.siteName2, h.siteName3].filter(Boolean).join(' / ') || '（地点名未入力）';
      const titleText = `${h.surveyType || '調査内容未選択'} — ${sites}`;

      const top = document.createElement('div');
      top.className = 'record-top';

      const info = document.createElement('div');
      const h3 = document.createElement('h3');
      h3.className = 'record-title';
      h3.textContent = titleText;
      info.appendChild(h3);

      const meta = document.createElement('div');
      meta.className = 'record-meta';
      const metaParts = [
        h.surveyDate || '日付なし',
        h.surveyTime || '',
        h.projectName ? `業務: ${h.projectName}` : '',
        h.surveyor ? `調査員: ${h.surveyor}` : ''
      ].filter(Boolean);
      meta.textContent = metaParts.join(' ｜ ');
      info.appendChild(meta);
      top.appendChild(info);
      card.appendChild(top);

      // Item preview chips
      const tags = document.createElement('div');
      tags.className = 'record-tags';
      const filled = (rec.rows || []).filter((r) => r.item || r.option || r.value);
      if (filled.length === 0) {
        const chip = document.createElement('span');
        chip.className = 'record-chip';
        chip.textContent = '測定項目なし';
        tags.appendChild(chip);
      } else {
        filled.forEach((r) => {
          const chip = document.createElement('span');
          chip.className = 'record-chip';
          const unit = (r.item && masterData.itemUnits && masterData.itemUnits[r.item]) || '';
          const valPart = [r.option, r.value ? `${r.value}${unit}` : ''].filter(Boolean).join(' / ');
          chip.textContent = `${r.item || '項目'}: ${valPart || '—'}`;
          tags.appendChild(chip);
        });
      }
      card.appendChild(tags);

      // Action buttons
      const actions = document.createElement('div');
      actions.className = 'record-actions';

      const btnLoad = document.createElement('button');
      btnLoad.type = 'button';
      btnLoad.className = 'btn btn-outline btn-sm';
      btnLoad.textContent = '野帳に読み込んで編集';
      btnLoad.addEventListener('click', () => {
        state = JSON.parse(JSON.stringify({ header: rec.header, rows: rec.rows }));
        editingRecordId = rec.id;
        saveDraft();
        syncHeaderToDom();
        renderRows();
        switchTab('note');
        showToast('記録を野帳に読み込みました');
      });
      actions.appendChild(btnLoad);

      const btnSingleCsv = document.createElement('button');
      btnSingleCsv.type = 'button';
      btnSingleCsv.className = 'btn btn-subtle btn-sm';
      btnSingleCsv.textContent = 'この1件をCSV保存';
      btnSingleCsv.addEventListener('click', () => {
        const format = document.getElementById('csvFormatSelect').value;
        const csv = format === 'sheet' ? buildSheetCsvForRecord(rec) : buildTableCsvForRecords([rec]);
        downloadCsvWithBom(csv, buildCsvFilename('FieldNote', rec));
        showToast('BOM付きCSVをダウンロードしました');
      });
      actions.appendChild(btnSingleCsv);

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'btn btn-danger-ghost btn-sm';
      btnDel.textContent = '削除';
      btnDel.addEventListener('click', () => {
        if (!confirm(`「${titleText}」を削除しますか？`)) return;
        savedRecords = savedRecords.filter((item) => item.id !== rec.id);
        if (editingRecordId === rec.id) {
          editingRecordId = null;
          syncHeaderToDom();
        }
        persistSavedRecords();
        showToast('記録を削除しました');
      });
      actions.appendChild(btnDel);

      card.appendChild(actions);
      listEl.appendChild(card);
    });
  }

  // ==================== UI Rendering: Reference Tabs (list / input) ====================
  function renderReferenceTabs() {
    // list tab: Survey Types -> Items
    const surveyGrid = document.getElementById('listSurveyGrid');
    surveyGrid.innerHTML = '';
    masterData.surveyTypes.forEach((st) => {
      const items = masterData.surveyItems[st] || [];
      const card = document.createElement('div');
      card.className = 'master-card';

      const title = document.createElement('h3');
      title.className = 'master-card-title';
      const titleText = document.createElement('span');
      titleText.textContent = st;
      const titleCount = document.createElement('span');
      titleCount.className = 'tab-sheet';
      titleCount.style.background = '#e3eee8';
      titleCount.style.color = '#1f5c45';
      titleCount.textContent = `${items.length}項目`;
      title.appendChild(titleText);
      title.appendChild(titleCount);
      card.appendChild(title);

      if (items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'master-empty';
        empty.textContent = '自由項目入力（リスト未定義）';
        card.appendChild(empty);
      } else {
        const wrap = document.createElement('div');
        wrap.className = 'master-chip-list';
        items.forEach((it) => {
          const span = document.createElement('span');
          span.className = 'master-chip';
          span.textContent = it;
          wrap.appendChild(span);
        });
        card.appendChild(wrap);
      }
      surveyGrid.appendChild(card);
    });

    // list tab: Items -> Options
    const optionsGrid = document.getElementById('listOptionsGrid');
    optionsGrid.innerHTML = '';
    Object.entries(masterData.itemOptions).forEach(([itemName, opts]) => {
      const card = document.createElement('div');
      card.className = 'master-card';

      const title = document.createElement('h3');
      title.className = 'master-card-title';
      const unit = (masterData.itemUnits && masterData.itemUnits[itemName]) || '';
      const titleText = document.createElement('span');
      titleText.textContent = `${itemName}${unit ? ` (${unit})` : ''}`;
      const titleCount = document.createElement('span');
      titleCount.className = 'tab-sheet';
      titleCount.style.background = '#eef2ef';
      titleCount.style.color = '#56655d';
      titleCount.textContent = `${opts.length}件`;
      title.appendChild(titleText);
      title.appendChild(titleCount);
      card.appendChild(title);

      if (opts.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'master-empty';
        empty.textContent = '選択肢なし（D列に直接入力）';
        card.appendChild(empty);
      } else {
        const wrap = document.createElement('div');
        wrap.className = 'master-chip-list';
        opts.forEach((o) => {
          const span = document.createElement('span');
          span.className = 'master-chip';
          span.textContent = o;
          wrap.appendChild(span);
        });
        card.appendChild(wrap);
      }
      optionsGrid.appendChild(card);
    });

    // input tab: Validation rules table
    const tbody = document.getElementById('inputRulesBody');
    tbody.innerHTML = '';
    Object.entries(masterData.inputRules).forEach(([itemName, rule]) => {
      const tr = document.createElement('tr');
      const info = describeRule(rule);
      const unit = (masterData.itemUnits && masterData.itemUnits[itemName]) || '—';

      const tdName = document.createElement('td');
      tdName.textContent = itemName;

      const tdCode = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `rule-badge ${info.badgeClass}`;
      badge.textContent = String(rule);
      tdCode.appendChild(badge);

      const tdDetail = document.createElement('td');
      tdDetail.textContent = info.detail;

      const tdUnit = document.createElement('td');
      tdUnit.textContent = unit;

      tr.appendChild(tdName);
      tr.appendChild(tdCode);
      tr.appendChild(tdDetail);
      tr.appendChild(tdUnit);
      tbody.appendChild(tr);
    });

    // Default blank/free row (Row 39 in Excel input sheet)
    const trFree = document.createElement('tr');
    trFree.innerHTML = `
      <td><em>（未選択・その他項目）</em></td>
      <td><span class="rule-badge rule-free">free</span></td>
      <td>任意の文字・数値を入力可能</td>
      <td>—</td>
    `;
    tbody.appendChild(trFree);
  }

  // ==================== Navigation & Event Binding ====================
  function switchTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });
  }

  function bindEvents() {
    // Tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Header text/date/time fields
    ['projectName', 'siteName1', 'siteName2', 'siteName3', 'surveyDate', 'surveyTime', 'surveyor'].forEach((id) => {
      document.getElementById(id).addEventListener('input', (e) => {
        state.header[id] = e.target.value;
        saveDraft();
      });
    });

    // Today / Now shortcuts
    document.getElementById('btnSetToday').addEventListener('click', () => {
      state.header.surveyDate = getTodayString();
      document.getElementById('surveyDate').value = state.header.surveyDate;
      saveDraft();
      showToast('今日の日付を設定しました');
    });

    document.getElementById('btnSetNow').addEventListener('click', () => {
      state.header.surveyTime = getNowTimeString();
      document.getElementById('surveyTime').value = state.header.surveyTime;
      saveDraft();
      showToast('現在時刻を設定しました');
    });

    // Survey type change (C10 -> cascades to B12:B21 and C12:C21)
    document.getElementById('surveyType').addEventListener('change', (e) => {
      const nextType = e.target.value;
      const prevType = state.header.surveyType;
      const hasRowData = state.rows.some((r) => r.item || r.option || r.value);

      if (prevType && prevType !== nextType && hasRowData) {
        const shouldReset = confirm(
          `調査内容を「${nextType || '未選択'}」に変更します。\n現在入力されている明細行（項目・値）をクリアしますか？\n（「キャンセル」を押すと調査内容のみ変更します）`
        );
        if (shouldReset) {
          const defaultRows = (masterData.meta && masterData.meta.defaultRows) || 10;
          state.rows = createEmptyRows(defaultRows);
        }
      }

      state.header.surveyType = nextType;
      saveDraft();
      syncHeaderToDom();
      renderRows();
    });

    // Preset fill button
    document.getElementById('btnFillPreset').addEventListener('click', () => {
      const surveyType = state.header.surveyType;
      const items = masterData.surveyItems[surveyType] || [];
      if (items.length === 0) return;

      const hasAnyInput = state.rows.some((r) => r.option || r.value);
      if (hasAnyInput && !confirm('現在の明細入力を上書きして標準項目をセットしますか？')) {
        return;
      }

      const defaultRows = Math.max((masterData.meta && masterData.meta.defaultRows) || 10, items.length);
      state.rows = [];
      for (let i = 0; i < defaultRows; i++) {
        state.rows.push({
          item: items[i] || '',
          option: '',
          value: ''
        });
      }
      saveDraft();
      renderRows();
      showToast(`「${surveyType}」の標準項目（${items.length}件）をセットしました`);
    });

    // Add row
    document.getElementById('btnAddRow').addEventListener('click', () => {
      state.rows.push({ item: '', option: '', value: '' });
      saveDraft();
      renderRows();
    });

    // Clear rows
    document.getElementById('btnClearRows').addEventListener('click', () => {
      if (!confirm('測定・観察項目の入力をすべてクリアしますか？')) return;
      const defaultRows = (masterData.meta && masterData.meta.defaultRows) || 10;
      state.rows = createEmptyRows(defaultRows);
      saveDraft();
      renderRows();
      showToast('明細行をクリアしました');
    });

    // Download current CSV (UTF-8 with BOM)
    document.getElementById('btnDownloadCsv').addEventListener('click', () => {
      const errors = validateAllRows();
      if (errors.length > 0) {
        const proceed = confirm(
          `入力規則エラーが ${errors.length} 件あります。\nそのままCSVをダウンロードしますか？\n（修正する場合は「キャンセル」を押してください）`
        );
        if (!proceed) return;
      }
      const csv = generateCurrentCsv();
      const filename = buildCsvFilename('FieldNote', state);
      downloadCsvWithBom(csv, filename);
      showToast(`BOM付きCSV「${filename}」をダウンロードしました`);
    });

    // Save record to local list
    document.getElementById('btnSaveRecord').addEventListener('click', () => {
      const errors = validateAllRows();
      if (errors.length > 0) {
        const proceed = confirm(`入力規則エラーが ${errors.length} 件あります。そのまま記録リストに保存しますか？`);
        if (!proceed) return;
      }

      const snapshot = JSON.parse(JSON.stringify(state));
      if (editingRecordId) {
        const idx = savedRecords.findIndex((r) => r.id === editingRecordId);
        if (idx !== -1) {
          savedRecords[idx] = { ...snapshot, id: editingRecordId, updatedAt: new Date().toISOString() };
          showToast('保存済み記録を上書き更新しました');
        } else {
          savedRecords.unshift({ ...snapshot, id: `rec_${Date.now()}`, updatedAt: new Date().toISOString() });
          showToast('記録リストに追加しました');
        }
        editingRecordId = null;
      } else {
        savedRecords.unshift({ ...snapshot, id: `rec_${Date.now()}`, updatedAt: new Date().toISOString() });
        showToast('記録リストに保存しました（複数地点をまとめてCSV出力できます）');
      }

      persistSavedRecords();
      syncHeaderToDom();
    });

    // Reset form
    document.getElementById('btnResetForm').addEventListener('click', () => {
      if (!confirm('現在の入力内容をリセットして新しい野帳を作成しますか？\n（保存済み記録は消えません）')) return;
      const keepMeta = confirm('「業務名」「調査員」「調査年月日」「調査内容」は引き継ぎますか？\n（OK＝引き継ぐ ／ キャンセル＝すべて初期化）');
      const prevHeader = { ...state.header };
      state = createDefaultState();
      if (keepMeta) {
        state.header.projectName = prevHeader.projectName;
        state.header.surveyor = prevHeader.surveyor;
        state.header.surveyDate = prevHeader.surveyDate;
        state.header.surveyType = prevHeader.surveyType;
        state.header.surveyTime = getNowTimeString();
      }
      editingRecordId = null;
      saveDraft();
      syncHeaderToDom();
      renderRows();
      showToast('野帳をリセットしました');
    });

    // CSV Preview Modal
    const modal = document.getElementById('csvModal');
    const openCsvModal = () => {
      const csv = generateCurrentCsv();
      document.getElementById('csvPreviewText').textContent = csv;
      modal.classList.remove('hidden');
    };
    const closeCsvModal = () => modal.classList.add('hidden');

    document.getElementById('btnPreviewCsv').addEventListener('click', openCsvModal);
    document.getElementById('btnCloseCsvModal').addEventListener('click', closeCsvModal);
    document.getElementById('csvModalBackdrop').addEventListener('click', closeCsvModal);

    document.getElementById('btnCopyCsv').addEventListener('click', async () => {
      const text = document.getElementById('csvPreviewText').textContent;
      try {
        await navigator.clipboard.writeText(text);
        showToast('CSVテキストをコピーしました');
      } catch (e) {
        showToast('コピーに失敗しました（ブラウザ権限を確認してください）');
      }
    });

    document.getElementById('btnModalDownload').addEventListener('click', () => {
      const csv = document.getElementById('csvPreviewText').textContent;
      const filename = buildCsvFilename('FieldNote', state);
      downloadCsvWithBom(csv, filename);
      closeCsvModal();
      showToast(`BOM付きCSV「${filename}」をダウンロードしました`);
    });

    // Records Tab bulk actions
    document.getElementById('btnDownloadAllCsv').addEventListener('click', () => {
      if (savedRecords.length === 0) return;
      const csv = buildTableCsvForRecords(savedRecords);
      const filename = buildCsvFilename(`FieldNote_all_${savedRecords.length}recs`, null);
      downloadCsvWithBom(csv, filename);
      showToast(`全 ${savedRecords.length} 件をまとめたBOM付きCSVをダウンロードしました`);
    });

    document.getElementById('btnClearAllRecords').addEventListener('click', () => {
      if (savedRecords.length === 0) return;
      if (!confirm(`保存済みの全 ${savedRecords.length} 件を削除しますか？この操作は元に戻せません。`)) return;
      savedRecords = [];
      editingRecordId = null;
      persistSavedRecords();
      syncHeaderToDom();
      showToast('保存済み記録をすべて削除しました');
    });
  }

  // ==================== Initialize ====================
  async function init() {
    try {
      masterData = await loadMasterData();
      state = loadDraft();
      savedRecords = loadSavedRecords();

      populateSurveyTypeSelect();
      syncHeaderToDom();
      renderRows();
      renderRecordsTab();
      renderReferenceTabs();
      bindEvents();
      updateAutosaveIndicator('準備完了');
    } catch (err) {
      console.error(err);
      alert(err.message || '初期化中にエラーが発生しました。');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
