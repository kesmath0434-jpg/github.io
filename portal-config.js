// ============================================================
// ポータルサイト ツール一覧設定 (portal-config.js)
// ============================================================
// 【新しいリンクを追加・予備枠を有効にする方法】
//   1. 下の「予備リンク」の enabled を true に変更します。
//   2. title（表示名）、category（カテゴリ）、description（説明）、
//      url（リンク先パスまたはURL）を書き換えます。
//   3. icon（wave / noise / vibration / chalkboard / notebook / camera / chart / map / doc / tool / link）と
//      accent（ocean / indigo / amber / emerald / rose / violet）を好みで選びます。
//   4. 外部サイトなど別タブで開きたい場合は newTab: true にします。
//   5. 枠を増やしたい場合は、{ ... } のブロックをコピーして追加できます。
// ============================================================

const PORTAL_CONFIG = {
    siteTitle: 'Work Portal',
    siteSubtitle: '業務ウェブツール・ポータル',
    footerText: '© 2026 Personal Work Portal'
};

const PORTAL_TOOLS = [
    // --- 現在利用可能なツール (6件) ---
    {
        id: 'tidedata',
        enabled: true,
        category: '海象・データ',
        title: '潮汐データ',
        description: '気象庁の潮位表データをもとに、観測地点別の潮位グラフや日別・時間別の満潮・干潮を確認できます。',
        url: 'tidedata/index.html',
        icon: 'wave',
        accent: 'ocean',
        newTab: false
    },
    {
        id: 'es-noise',
        enabled: true,
        category: '環境予測',
        title: '騒音シミュレータ',
        description: '地図上に音源を配置し、騒音レベル（dB）の距離減衰と周辺への伝搬状況を簡易予測・可視化します。',
        url: 'NoiseCal/index.html',
        icon: 'noise',
        accent: 'indigo',
        newTab: false
    },
    {
        id: 'es-vibration',
        enabled: true,
        category: '環境予測',
        title: '振動シミュレータ',
        description: '地図上に振動源を配置し、振動レベル（dB）の伝搬範囲を簡易予測・可視化します。',
        url: 'VibrationCal/index.html',
        icon: 'vibration',
        accent: 'amber',
        newTab: false
    },
    {
        id: 'chalkboard',
        enabled: true,
        category: '現場・撮影',
        title: '簡易写真黒板',
        description: '業務名・地点名・調査名・備考・日付を入力し、全画面表示で現地写真撮影用の電子黒板として利用できます。',
        url: 'chalkboard/Chalkboard%20Lite.html',
        icon: 'chalkboard',
        accent: 'emerald',
        newTab: false
    },
    {
        id: 'fieldnote',
        enabled: true,
        category: '現場・記録',
        title: '簡易野帳',
        description: '調査内容に応じた連動リストと入力規則チェック機能を備え、現地記録の端末保存やBOM付きCSV出力ができます。',
        url: 'Fieldnote/index.html',
        icon: 'notebook',
        accent: 'violet',
        newTab: false
    },
    {
        id: 'calscamera',
        enabled: true,
        category: '現場・撮影',
        title: '電子小黒板カメラ',
        description: 'カメラ映像に工事用電子小黒板を重ねて配置し、CALS（1280×960）または端末比率で合成写真を撮影・保存できます。',
        url: 'calscamera/index.html',
        icon: 'camera',
        accent: 'rose',
        newTab: false
    },

    // --- 予備用リンク枠 (今後のツール追加用・2枠) ---
    {
        id: 'reserve-1',
        enabled: false,
        category: '予備枠 1',
        title: '予備リンク 1',
        description: '新しいツールを追加する際に使用できます。（portal-config.js で設定）',
        url: '#',
        icon: 'map',
        accent: 'ocean',
        newTab: false
    },
    {
        id: 'reserve-2',
        enabled: false,
        category: '予備枠 2',
        title: '予備リンク 2',
        description: '新しいツールを追加する際に使用できます。（portal-config.js で設定）',
        url: '#',
        icon: 'link',
        accent: 'indigo',
        newTab: false
    }
];
