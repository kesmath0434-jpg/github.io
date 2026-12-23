/* =========================================================
   storage.js : 初期JSON読み込み・localStorage管理・日付ユーティリティ
   ========================================================= */
(function () {
  window.EBApp = window.EBApp || {};

  const STORAGE_WORDS_KEY = 'eb_word_tree_v1';
  const STORAGE_CURRENT_KEY = 'eb_current_data_v1';

  // file:// 直接開き等で fetch が失敗した際のフォールバック初期データ
  const FALLBACK_DEFAULT_WORDS = [
    {
      projectName: '〇〇道路工事',
      locations: ['A地区', 'B地区', 'C地区'],
      surveys: ['現地踏査', '監視調査', '完了確認']
    },
    {
      projectName: '△△河川改修',
      locations: ['上流工区', '下流工区'],
      surveys: ['着工前', '施工中']
    }
  ];

  function cloneWords(data) {
    return JSON.parse(JSON.stringify(data));
  }

  function sanitizeWordTree(raw) {
    if (!Array.isArray(raw)) return null;
    return raw
      .filter((item) => item && typeof item.projectName === 'string' && item.projectName.trim() !== '')
      .map((item) => ({
        projectName: item.projectName.trim(),
        locations: Array.isArray(item.locations)
          ? item.locations.filter((v) => typeof v === 'string' && v.trim() !== '').map((v) => v.trim())
          : [],
        surveys: Array.isArray(item.surveys)
          ? item.surveys.filter((v) => typeof v === 'string' && v.trim() !== '').map((v) => v.trim())
          : []
      }));
  }

  function formatToday() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}/${m}/${day}`;
  }

  function formatTimestampForFile() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${y}${m}${day}_${hh}${mm}${ss}`;
  }

  async function loadDefaultWords() {
    try {
      const res = await fetch('./data/default_words.json', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const sanitized = sanitizeWordTree(json);
      if (sanitized && sanitized.length > 0) {
        return sanitized;
      }
    } catch (_err) {
      // file:// 直接開き等で fetch できない場合はフォールバックを使用
    }
    return cloneWords(FALLBACK_DEFAULT_WORDS);
  }

  async function loadWordTree() {
    try {
      const saved = localStorage.getItem(STORAGE_WORDS_KEY);
      if (saved) {
        const parsed = sanitizeWordTree(JSON.parse(saved));
        if (parsed) return parsed;
      }
    } catch (_err) {
      // 破損データ時は初期値で復元
    }
    return loadDefaultWords();
  }

  function saveWordTree(wordTree) {
    try {
      localStorage.setItem(STORAGE_WORDS_KEY, JSON.stringify(wordTree));
    } catch (err) {
      console.warn('ワード集の保存に失敗しました:', err);
    }
  }

  function loadCurrentData(defaultProject, defaultLocation, defaultSurvey) {
    const todayStr = formatToday();
    const fallback = {
      project: defaultProject || '',
      location: defaultLocation || '',
      survey: defaultSurvey || '',
      date: todayStr,
      remarks: ''
    };
    try {
      const saved = localStorage.getItem(STORAGE_CURRENT_KEY);
      if (!saved) return fallback;
      const parsed = JSON.parse(saved);
      if (!parsed || typeof parsed !== 'object') return fallback;
      return {
        project: typeof parsed.project === 'string' ? parsed.project : fallback.project,
        location: typeof parsed.location === 'string' ? parsed.location : fallback.location,
        survey: typeof parsed.survey === 'string' ? parsed.survey : fallback.survey,
        date: typeof parsed.date === 'string' && parsed.date.trim() !== '' ? parsed.date : todayStr,
        remarks: typeof parsed.remarks === 'string' ? parsed.remarks : ''
      };
    } catch (_err) {
      return fallback;
    }
  }

  function saveCurrentData(data) {
    try {
      localStorage.setItem(STORAGE_CURRENT_KEY, JSON.stringify(data));
    } catch (err) {
      console.warn('入力データの保存に失敗しました:', err);
    }
  }

  window.EBApp.storage = {
    formatToday,
    formatTimestampForFile,
    loadDefaultWords,
    loadWordTree,
    saveWordTree,
    loadCurrentData,
    saveCurrentData
  };
})();
