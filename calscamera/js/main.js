/* =========================================================
   main.js : アプリ初期化・タブ切替・確認事項同意連動
   ========================================================= */
(function () {
  async function bootstrap() {
    const { storage, blackboard, words, camera } = window.EBApp;

    const inpProject = document.getElementById('inp-project');
    const inpLocation = document.getElementById('inp-location');
    const inpSurvey = document.getElementById('inp-survey');
    const inpDate = document.getElementById('inp-date');
    const inpRemarks = document.getElementById('inp-remarks');

    // 1. ワード集の読み込み（localStorage → 無ければ data/default_words.json）
    const initialWords = await storage.loadWordTree();
    const firstProj = initialWords[0] || { projectName: '', locations: [], surveys: [] };

    // 2. 黒板入力フォームの初期化と前回データ復元
    blackboard.init({
      project: inpProject,
      location: inpLocation,
      survey: inpSurvey,
      date: inpDate,
      remarks: inpRemarks
    });

    const savedCurrent = storage.loadCurrentData(
      firstProj.projectName,
      firstProj.locations[0] || '',
      firstProj.surveys[0] || ''
    );
    blackboard.setInputs(savedCurrent);

    // 「今日」ボタン
    document.getElementById('btn-set-today').addEventListener('click', () => {
      inpDate.value = storage.formatToday();
      blackboard.syncBoardText();
    });

    // 3. ワード集UIの初期化（現在の入力値と初期連動）
    words.init(initialWords, {
      selProject: document.getElementById('sel-project'),
      selLocation: document.getElementById('sel-location'),
      selSurvey: document.getElementById('sel-survey'),
      inpProject,
      inpLocation,
      inpSurvey,
      inpNewProject: document.getElementById('new-project-name'),
      btnAddProject: document.getElementById('btn-add-project'),
      btnResetWords: document.getElementById('btn-reset-words'),
      wordContainer: document.getElementById('word-tree-container')
    });

    // 4. タブ切り替え
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(btn.dataset.target).classList.add('active');
      });
    });

    // 5. カメラ制御の初期化
    camera.init({
      screenEdit: document.getElementById('screen-edit'),
      screenCamera: document.getElementById('screen-camera'),
      camStage: document.getElementById('cam-stage'),
      viewfinder: document.getElementById('viewfinder'),
      video: document.getElementById('video-preview'),
      overlayBoard: document.getElementById('overlay-board'),
      camInfo: document.getElementById('cam-info'),
      btnBackEdit: document.getElementById('btn-back-edit'),
      btnToggleCals: document.getElementById('btn-toggle-cals'),
      btnBoardSize: document.getElementById('btn-board-size'),
      btnShutter: document.getElementById('btn-shutter'),
      canvas: document.getElementById('render-canvas'),
      resultModal: document.getElementById('result-modal'),
      resultImg: document.getElementById('result-img'),
      resultMeta: document.getElementById('result-meta'),
      btnCloseModal: document.getElementById('btn-close-modal'),
      btnDownload: document.getElementById('btn-download'),
      btnShare: document.getElementById('btn-share')
    });

    // 6. 確認事項チェックボックスとカメラ起動ボタンの連動（未チェック時は押せない）
    const chkAgree = document.getElementById('chk-notice-agree');
    const btnStartCamera = document.getElementById('btn-start-camera');

    const updateStartButtonState = () => {
      btnStartCamera.disabled = !chkAgree.checked;
    };

    chkAgree.addEventListener('change', updateStartButtonState);
    updateStartButtonState();

    btnStartCamera.addEventListener('click', () => {
      if (!chkAgree.checked) return;
      camera.openCamera();
    });
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})();
