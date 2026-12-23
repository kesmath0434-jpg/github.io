/* =========================================================
   words.js : ツリー型ワード集の連動・安全なDOM管理UI
   ========================================================= */
(function () {
  window.EBApp = window.EBApp || {};

  let wordTree = [];
  let els = null;

  function init(initialWords, elements) {
    wordTree = initialWords;
    els = elements;

    // プルダウン選択 → 入力欄反映
    els.selProject.addEventListener('change', () => {
      const idx = els.selProject.value;
      if (idx !== '' && wordTree[idx]) {
        els.inpProject.value = wordTree[idx].projectName;
        window.EBApp.blackboard.syncBoardText();
      }
      updateChildSelects(true);
    });

    els.selLocation.addEventListener('change', () => {
      if (els.selLocation.value !== '') {
        els.inpLocation.value = els.selLocation.value;
        window.EBApp.blackboard.syncBoardText();
      }
    });

    els.selSurvey.addEventListener('change', () => {
      if (els.selSurvey.value !== '') {
        els.inpSurvey.value = els.selSurvey.value;
        window.EBApp.blackboard.syncBoardText();
      }
    });

    // 入力欄を直接編集した際もプルダウン選択状態を整合させる
    els.inpProject.addEventListener('input', () => {
      syncSelectsFromInputs();
    });
    els.inpLocation.addEventListener('input', () => {
      syncChildSelectionValue(els.selLocation, els.inpLocation.value);
    });
    els.inpSurvey.addEventListener('input', () => {
      syncChildSelectionValue(els.selSurvey, els.inpSurvey.value);
    });

    // 業務名追加
    els.btnAddProject.addEventListener('click', addProject);
    els.inpNewProject.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addProject();
      }
    });

    // 初期ワード集リセット
    els.btnResetWords.addEventListener('click', async () => {
      if (!confirm('ワード集を初期データ（data/default_words.json）に戻しますか？\n※現在登録しているワードは上書きされます。')) {
        return;
      }
      wordTree = await window.EBApp.storage.loadDefaultWords();
      saveAndRender();
    });

    saveAndRender();
  }

  function addProject() {
    const name = els.inpNewProject.value.trim();
    if (!name) return;
    if (wordTree.some((item) => item.projectName === name)) {
      alert(`業務「${name}」はすでに登録されています。`);
      return;
    }
    wordTree.push({ projectName: name, locations: [], surveys: [] });
    els.inpNewProject.value = '';
    saveAndRender();
  }

  function deleteProject(pIdx) {
    const target = wordTree[pIdx];
    if (!target) return;
    if (!confirm(`業務「${target.projectName}」を削除しますか？`)) return;
    wordTree.splice(pIdx, 1);
    saveAndRender();
  }

  function addChildWord(pIdx, type) {
    const target = wordTree[pIdx];
    if (!target) return;
    const label = type === 'locations' ? '地点名' : '調査名';
    const val = prompt(`「${target.projectName}」に追加する${label}を入力してください`);
    if (val && val.trim()) {
      const trimmed = val.trim();
      if (!target[type].includes(trimmed)) {
        target[type].push(trimmed);
        saveAndRender();
      } else {
        alert(`その${label}はすでに登録されています。`);
      }
    }
  }

  function deleteChildWord(pIdx, type, cIdx) {
    const target = wordTree[pIdx];
    if (!target || target[type][cIdx] === undefined) return;
    target[type].splice(cIdx, 1);
    saveAndRender();
  }

  function renderSelectOptions() {
    els.selProject.replaceChildren();
    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = '-- 業務選択 --';
    els.selProject.appendChild(defaultOpt);

    wordTree.forEach((item, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = item.projectName;
      els.selProject.appendChild(opt);
    });

    syncSelectsFromInputs();
  }

  function syncSelectsFromInputs() {
    const currentProject = els.inpProject.value.trim();
    const matchIdx = wordTree.findIndex((item) => item.projectName === currentProject);
    els.selProject.value = matchIdx >= 0 ? String(matchIdx) : '';
    updateChildSelects(false);
  }

  function syncChildSelectionValue(selectEl, inputValue) {
    const trimmed = inputValue.trim();
    const hasOption = Array.from(selectEl.options).some((opt) => opt.value === trimmed);
    selectEl.value = hasOption && trimmed !== '' ? trimmed : '';
  }

  function updateChildSelects(resetValue) {
    const idx = els.selProject.value;

    els.selLocation.replaceChildren();
    const locDefault = document.createElement('option');
    locDefault.value = '';
    locDefault.textContent = '-- 地点選択 --';
    els.selLocation.appendChild(locDefault);

    els.selSurvey.replaceChildren();
    const srvDefault = document.createElement('option');
    srvDefault.value = '';
    srvDefault.textContent = '-- 調査選択 --';
    els.selSurvey.appendChild(srvDefault);

    if (idx !== '' && wordTree[idx]) {
      wordTree[idx].locations.forEach((loc) => {
        const opt = document.createElement('option');
        opt.value = loc;
        opt.textContent = loc;
        els.selLocation.appendChild(opt);
      });
      wordTree[idx].surveys.forEach((srv) => {
        const opt = document.createElement('option');
        opt.value = srv;
        opt.textContent = srv;
        els.selSurvey.appendChild(opt);
      });
    }

    if (resetValue) {
      els.selLocation.value = '';
      els.selSurvey.value = '';
    } else {
      syncChildSelectionValue(els.selLocation, els.inpLocation.value);
      syncChildSelectionValue(els.selSurvey, els.inpSurvey.value);
    }
  }

  function createChipSection(pIdx, type, titleText, items) {
    const section = document.createElement('div');
    section.className = 'word-sub-section';

    const header = document.createElement('div');
    header.className = 'word-sub-header';

    const label = document.createElement('span');
    label.textContent = titleText;

    const btnAdd = document.createElement('button');
    btnAdd.type = 'button';
    btnAdd.className = 'btn-small';
    btnAdd.textContent = '+ 追加';
    btnAdd.addEventListener('click', () => addChildWord(pIdx, type));

    header.appendChild(label);
    header.appendChild(btnAdd);
    section.appendChild(header);

    const list = document.createElement('div');
    list.className = 'word-chip-list';

    if (items.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'word-empty';
      empty.textContent = '登録なし';
      list.appendChild(empty);
    } else {
      items.forEach((text, cIdx) => {
        const chip = document.createElement('span');
        chip.className = 'word-chip';

        const chipText = document.createElement('span');
        chipText.textContent = text;

        const btnDel = document.createElement('button');
        btnDel.type = 'button';
        btnDel.className = 'word-chip-del';
        btnDel.setAttribute('aria-label', `${text}を削除`);
        btnDel.textContent = '×';
        btnDel.addEventListener('click', () => deleteChildWord(pIdx, type, cIdx));

        chip.appendChild(chipText);
        chip.appendChild(btnDel);
        list.appendChild(chip);
      });
    }

    section.appendChild(list);
    return section;
  }

  function renderWordCards() {
    els.wordContainer.replaceChildren();

    if (wordTree.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'word-empty';
      empty.textContent = '登録されている業務ワードはありません。上の欄から追加してください。';
      els.wordContainer.appendChild(empty);
      return;
    }

    wordTree.forEach((item, pIdx) => {
      const card = document.createElement('div');
      card.className = 'word-card';

      const header = document.createElement('div');
      header.className = 'word-card-header';

      const title = document.createElement('span');
      title.className = 'word-card-title';
      title.textContent = `📁 ${item.projectName}`;

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'btn-small btn-danger';
      btnDel.textContent = '業務削除';
      btnDel.addEventListener('click', () => deleteProject(pIdx));

      header.appendChild(title);
      header.appendChild(btnDel);
      card.appendChild(header);

      card.appendChild(createChipSection(pIdx, 'locations', '📍 地点名', item.locations));
      card.appendChild(createChipSection(pIdx, 'surveys', '📋 調査名', item.surveys));

      els.wordContainer.appendChild(card);
    });
  }

  function saveAndRender() {
    window.EBApp.storage.saveWordTree(wordTree);
    renderSelectOptions();
    renderWordCards();
  }

  window.EBApp.words = {
    init,
    syncSelectsFromInputs
  };
})();
