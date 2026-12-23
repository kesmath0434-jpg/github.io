// ============================================================
// Work Portal - メインスクリプト (認証制御・タイル描画・日時表示)
// ============================================================

(function () {
    const ICONS = {
        wave: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9">
            <path stroke-linecap="round" stroke-linejoin="round" d="M3 15c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.2-2 4.5-2 2.3 2 4.5 2" />
            <path stroke-linecap="round" stroke-linejoin="round" d="M3 19c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.2-2 4.5-2 2.3 2 4.5 2" />
            <path stroke-linecap="round" stroke-linejoin="round" d="M3 11c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.2-2 4.5-2 2.3 2 4.5 2" />
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 3v3m4.24-1.24l-2.12 2.12M7.76 4.76l2.12 2.12" />
        </svg>`,
        noise: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9">
            <path stroke-linecap="round" stroke-linejoin="round" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
        </svg>`,
        vibration: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9">
            <path stroke-linecap="round" stroke-linejoin="round" d="M2 12h3l2.2-5.5 3.1 11 2.7-7.5 2 4.5 1.5-2.5H22" />
        </svg>`,
        chalkboard: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9">
            <rect x="3" y="4" width="18" height="14" rx="2" stroke-linecap="round" stroke-linejoin="round" />
            <path stroke-linecap="round" stroke-linejoin="round" d="M7 9h10M7 13h6M2 18h20M15 18v-1.5h3V18" />
        </svg>`,
        notebook: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 4h11a2 2 0 012 2v12a2 2 0 01-2 2H6a1 1 0 01-1-1V5a1 1 0 011-1z" />
            <path stroke-linecap="round" stroke-linejoin="round" d="M3 8h2M3 12h2M3 16h2M9 9h6M9 13h6M9 17h4" />
        </svg>`,
        camera: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9">
            <path stroke-linecap="round" stroke-linejoin="round" d="M3 8a2 2 0 012-2h2.2a1.5 1.5 0 001.2-.6l.9-1.2A1.5 1.5 0 0110.5 3.6h3a1.5 1.5 0 011.2.6l.9 1.2a1.5 1.5 0 001.2.6H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" />
            <circle cx="12" cy="12.5" r="3.2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>`,
        chart: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9">
            <path stroke-linecap="round" stroke-linejoin="round" d="M3 3v18h18M7 15l4-4 3 3 5-6" />
        </svg>`,
        map: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
        </svg>`,
        doc: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>`,
        tool: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9">
            <path stroke-linecap="round" stroke-linejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>`,
        link: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9">
            <path stroke-linecap="round" stroke-linejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
        </svg>`,
        plus: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
        </svg>`
    };

    const loginView = document.getElementById('login-view');
    const portalView = document.getElementById('portal-view');
    const loginForm = document.getElementById('login-form');
    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');
    const togglePasswordBtn = document.getElementById('toggle-password');
    const loginError = document.getElementById('login-error');
    const loginSubmitBtn = document.getElementById('login-submit');
    const logoutBtn = document.getElementById('logout-btn');
    const currentUserEl = document.getElementById('current-user-id');
    const toolsGrid = document.getElementById('tools-grid');
    const toolStats = document.getElementById('tool-stats');
    const headerClock = document.getElementById('header-clock');
    const toastEl = document.getElementById('toast');

    let toastTimer = null;
    let errorTimer = null;
    let clockTimer = null;

    function applySiteConfig() {
        if (typeof PORTAL_CONFIG === 'undefined') return;
        const { siteTitle, siteSubtitle, footerText } = PORTAL_CONFIG;
        if (siteTitle) {
            document.title = `${siteTitle} - ${siteSubtitle || 'ポータル'}`;
            const loginTitle = document.getElementById('login-site-title');
            const portalTitle = document.getElementById('portal-site-title');
            if (loginTitle) loginTitle.textContent = siteTitle;
            if (portalTitle) portalTitle.textContent = siteTitle;
        }
        if (siteSubtitle) {
            const subEl = document.getElementById('portal-site-subtitle');
            if (subEl) subEl.textContent = siteSubtitle;
        }
        if (footerText) {
            const lf = document.getElementById('login-footer-text');
            const pf = document.getElementById('portal-footer-text');
            if (lf) lf.textContent = footerText;
            if (pf) pf.textContent = footerText;
        }
    }

    function showToast(message) {
        toastEl.textContent = message;
        toastEl.classList.add('visible');
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            toastEl.classList.remove('visible');
        }, 3200);
    }

    function updateClock() {
        const now = new Date();
        const days = ['日', '月', '火', '水', '木', '金', '土'];
        const y = now.getFullYear();
        const m = now.getMonth() + 1;
        const d = now.getDate();
        const w = days[now.getDay()];
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        headerClock.textContent = `${y}年${m}月${d}日(${w}) ${hh}:${mm}`;
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function renderTiles() {
        const tools = Array.isArray(PORTAL_TOOLS) ? PORTAL_TOOLS : [];
        const activeCount = tools.filter(t => t.enabled).length;
        const reserveCount = tools.length - activeCount;

        toolStats.innerHTML = `
            <span class="stat-pill active-count">利用可能: ${activeCount}件</span>
            <span class="stat-pill">予備枠: ${reserveCount}件</span>
        `;

        toolsGrid.innerHTML = '';

        tools.forEach((tool) => {
            const isEnabled = Boolean(tool.enabled && tool.url && tool.url !== '#');
            const accentClass = `accent-${tool.accent || 'indigo'}`;
            const iconSvg = isEnabled ? (ICONS[tool.icon] || ICONS.tool) : ICONS.plus;

            if (isEnabled) {
                const link = document.createElement('a');
                link.className = `tool-tile ${accentClass}`;
                link.href = tool.url;
                if (tool.newTab) {
                    link.target = '_blank';
                    link.rel = 'noopener noreferrer';
                }

                link.innerHTML = `
                    <div class="tile-top">
                        <div class="tile-icon" aria-hidden="true">${iconSvg}</div>
                        <span class="tile-category">${escapeHtml(tool.category || 'ツール')}</span>
                    </div>
                    <h2 class="tile-title">${escapeHtml(tool.title)}</h2>
                    <p class="tile-desc">${escapeHtml(tool.description)}</p>
                    <div class="tile-footer">
                        <span>${tool.newTab ? '別タブで開く' : 'ツールを開く'}</span>
                        <span class="tile-arrow" aria-hidden="true">&rarr;</span>
                    </div>
                `;
                toolsGrid.appendChild(link);
            } else {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'tool-tile is-reserve';
                btn.setAttribute('aria-label', `${tool.title}（予備スロット）`);
                btn.innerHTML = `
                    <div class="tile-top">
                        <div class="tile-icon" aria-hidden="true">${iconSvg}</div>
                        <span class="tile-category">${escapeHtml(tool.category || '予備枠')}</span>
                    </div>
                    <h2 class="tile-title">${escapeHtml(tool.title)}</h2>
                    <p class="tile-desc">${escapeHtml(tool.description)}</p>
                    <div class="tile-footer">
                        <span>準備中・追加用スロット</span>
                        <span aria-hidden="true">+</span>
                    </div>
                `;
                btn.addEventListener('click', () => {
                    showToast(`「${tool.title}」は予備枠です。portal-config.js を編集してリンク先を設定できます。`);
                });
                toolsGrid.appendChild(btn);
            }
        });
    }

    function showPortal(session) {
        loginView.hidden = true;
        portalView.hidden = false;
        currentUserEl.textContent = session.id;
        renderTiles();
        updateClock();
        if (clockTimer) clearInterval(clockTimer);
        clockTimer = setInterval(updateClock, 30000);
    }

    function showLogin() {
        portalView.hidden = true;
        loginView.hidden = false;
        if (clockTimer) {
            clearInterval(clockTimer);
            clockTimer = null;
        }
        loginForm.reset();
        passwordInput.type = 'password';
        loginError.classList.remove('visible');
        setTimeout(() => usernameInput.focus(), 50);
    }

    // パスワード表示切替
    togglePasswordBtn.addEventListener('click', () => {
        const isPassword = passwordInput.type === 'password';
        passwordInput.type = isPassword ? 'text' : 'password';
        togglePasswordBtn.setAttribute('aria-pressed', String(isPassword));
    });

    // ログイン送信
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = usernameInput.value;
        const password = passwordInput.value;

        loginSubmitBtn.textContent = '認証中...';
        loginSubmitBtn.disabled = true;
        loginError.classList.remove('visible');

        const ok = await Auth.login(username, password);

        loginSubmitBtn.textContent = 'サインイン';
        loginSubmitBtn.disabled = false;

        if (ok) {
            showPortal(Auth.getSession());
        } else {
            loginError.classList.add('visible');
            if (errorTimer) clearTimeout(errorTimer);
            errorTimer = setTimeout(() => {
                loginError.classList.remove('visible');
            }, 3500);
        }
    });

    // ログアウト
    logoutBtn.addEventListener('click', () => {
        Auth.logout();
        showLogin();
    });

    // 初期化
    applySiteConfig();
    const existingSession = Auth.getSession();
    if (existingSession) {
        showPortal(existingSession);
    } else {
        showLogin();
    }
})();
