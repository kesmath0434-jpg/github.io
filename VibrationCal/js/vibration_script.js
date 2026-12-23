// Initialize map focused on Kagoshima
// Initialize map focused on Kagoshima
const map = L.map('map').setView([31.5602, 130.5580], 15);

// Define Tile Layers
const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: 'KES Environment Simulator | © OpenStreetMap contributors'
});

const gsiLayer = L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: 'KES Environment Simulator | © <a href="https://maps.gsi.go.jp/development/ichiran.html">国土地理院</a>'
});

const gsiAerialLayer = L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg', {
    maxZoom: 18,
    attribution: 'KES Environment Simulator | © <a href="https://maps.gsi.go.jp/development/ichiran.html">国土地理院</a>'
});

const googleLayer = L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
    maxZoom: 20,
    attribution: 'KES Environment Simulator | © Google Maps'
});

const googleAerialLayer = L.tileLayer('https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
    maxZoom: 20,
    attribution: 'KES Environment Simulator | © Google Maps'
});

// Add default layer (GSI is now top of list)
gsiLayer.addTo(map);

// Map switching logic
document.querySelectorAll('input[name="mapType"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
        // Remove all known layers
        map.removeLayer(osmLayer);
        map.removeLayer(gsiLayer);
        map.removeLayer(gsiAerialLayer);
        map.removeLayer(googleLayer);
        map.removeLayer(googleAerialLayer);

        if (e.target.value === 'osm') {
            osmLayer.addTo(map);
        } else if (e.target.value === 'gsi') {
            gsiLayer.addTo(map);
        } else if (e.target.value === 'gsi_aerial') {
            gsiAerialLayer.addTo(map);
        } else if (e.target.value === 'google') {
            googleLayer.addTo(map);
        } else if (e.target.value === 'google_aerial') {
            googleAerialLayer.addTo(map);
        }

        // Ensure heatmap stays on top
        if (heatLayer && map.hasLayer(heatLayer)) {
            heatLayer.bringToFront();
        }
    });
});

// State
let sources = []; // Array of { latlng, levelAt1m, labelInfo, marker }
const MAX_SOURCES = 10;
let heatLayer = null; // Canvas layer for heatmap

// UI Elements
const refLevelInput = document.getElementById('refLevel');
const refDistInput = document.getElementById('refDistance');
const sourcesList = document.getElementById('sources-list');
const calcBtn = document.getElementById('calcBtn');
const clearBtn = document.getElementById('clearBtn');
const resultLegend = document.getElementById('result-legend');

// Canvas Layer Class (Same logic as Noise)
L.VibrationLayer = L.Layer.extend({
    onAdd: function (map) {
        this._map = map;
        this._canvas = L.DomUtil.create('canvas', 'leaflet-vibration-layer');
        this._canvas.style.position = 'absolute';
        this._canvas.style.pointerEvents = 'none';
        this._canvas.style.zIndex = '500';

        this._map.getPanes().overlayPane.appendChild(this._canvas);
        this._map.on('moveend viewreset resize', this._update, this);
        this._update();
    },

    onRemove: function (map) {
        map.getPanes().overlayPane.removeChild(this._canvas);
        map.off('moveend viewreset resize', this._update, this);
    },

    _update: function () {
        if (!this._map) return;
        const size = this._map.getSize();
        this._canvas.width = size.x;
        this._canvas.height = size.y;
        const pos = this._map.containerPointToLayerPoint([0, 0]);
        L.DomUtil.setPosition(this._canvas, pos);
        this._draw();
    },

    setSources: function (sourceList) {
        this._sources = sourceList;
        this._update();
    },

    _draw: function () {
        const ctx = this._canvas.getContext('2d');
        const w = this._canvas.width;
        const h = this._canvas.height;
        ctx.clearRect(0, 0, w, h);

        if (!this._sources || this._sources.length === 0) return;

        const BLOCK_SIZE = 4;

        const activeSources = this._sources.map(s => {
            const p = this._map.latLngToContainerPoint(s.latlng);
            // Power at 1m basically = 10^(L@1m / 10)
            const power = Math.pow(10, s.levelAt1m / 10);
            return { x: p.x, y: p.y, power: power };
        });

        // Meters per pixel at center
        const centerLL = this._map.getCenter();
        const rightLL = this._map.containerPointToLatLng([w / 2 + 100, h / 2]);
        const mPerPx = centerLL.distanceTo(rightLL) / 100;

        for (let y = 0; y < h; y += BLOCK_SIZE) {
            for (let x = 0; x < w; x += BLOCK_SIZE) {
                const cx = x + BLOCK_SIZE / 2;
                const cy = y + BLOCK_SIZE / 2;

                let totalIntensity = 0;

                for (let i = 0; i < activeSources.length; i++) {
                    const s = activeSources[i];
                    const dx = (cx - s.x) * mPerPx;
                    const dy = (cy - s.y) * mPerPx;
                    const distSq = dx * dx + dy * dy;

                    const r2 = Math.max(1, distSq);
                    totalIntensity += s.power / r2;
                }

                const totalDB = 10 * Math.log10(totalIntensity);

                let color = null;
                // Thresholds for Vibration
                // >75: Red
                // 70-75: Orange
                // 65-70: Yellow
                // 60-65: Green
                if (totalDB >= 75) color = 'rgba(255, 0, 0, 0.4)';
                else if (totalDB >= 70) color = 'rgba(255, 165, 0, 0.4)';
                else if (totalDB >= 65) color = 'rgba(255, 255, 0, 0.4)';
                else if (totalDB >= 60) color = 'rgba(0, 128, 0, 0.4)';
                // else if (totalDB >= 55) color = 'rgba(0, 0, 255, 0.2)'; 

                if (color) {
                    ctx.fillStyle = color;
                    ctx.fillRect(x, y, BLOCK_SIZE, BLOCK_SIZE);
                }
            }
        }
    }
});


// Logic
map.on('click', function (e) {
    if (sources.length >= MAX_SOURCES) {
        alert("最大10地点までです");
        return;
    }

    const refLvl = parseFloat(refLevelInput.value);
    const refDist = parseFloat(refDistInput.value);

    if (isNaN(refLvl) || isNaN(refDist) || refDist <= 0) {
        alert("有効な数値を入力してください");
        return;
    }

    addSource(e.latlng, refLvl, refDist);
});

function addSource(latlng, refLvl, refDist) {
    // Calculate Level at 1m
    // L(r) = L(1) - 20log10(r)
    // L(1) = L(r) + 20log10(r)
    const levelAt1m = refLvl + 20 * Math.log10(refDist);

    const name = `地点${sources.length + 1}`;

    // Display info on marker
    const displayInfo = `${refLvl}dB ${refDist}m`;

    const icon = L.divIcon({
        className: 'custom-div-icon',
        html: `<div style='background-color: #2563eb; width: 12px; height: 12px; border-radius: 50%; border: 2px solid white; box-shadow: 0 0 4px rgba(0,0,0,0.4); display:flex; justify-content:center; align-items:center; color:black; font-weight:bold; font-size:10px; white-space:nowrap;'></div><div style="position:absolute; top:-20px; left:12px; background:white; padding:2px 6px; border-radius:4px; font-size:14px; font-weight:bold; border:1px solid #ccc; text-align:center; white-space:nowrap; box-shadow: 0 1px 2px rgba(0,0,0,0.2); z-index:1000;">${name}</div>`,
        iconSize: [0, 0],
        iconAnchor: [6, 6]
    });

    const marker = L.marker(latlng, { icon: icon }).addTo(map);

    // marker.bindPopup removed as requested

    const source = { latlng, levelAt1m, labelInfo: displayInfo, marker };
    sources.push(source);

    updateSourceList();
}

function updateSourceList() {
    sourcesList.innerHTML = sources.map((s, i) =>
        `<div style="font-size:0.8rem; padding:4px; border-bottom:1px solid #eee;">
            地点${i + 1}: ${s.labelInfo}
         </div>`
    ).join('');

    resultLegend.classList.add('hidden');
    if (heatLayer) {
        map.removeLayer(heatLayer);
        heatLayer = null;
    }
}

calcBtn.addEventListener('click', () => {
    if (sources.length === 0) return;

    if (!heatLayer) {
        heatLayer = new L.VibrationLayer();
        map.addLayer(heatLayer);
    }

    heatLayer.setSources(sources);
    resultLegend.classList.remove('hidden');
});

clearBtn.addEventListener('click', () => {
    sources.forEach(s => map.removeLayer(s.marker));
    sources = [];
    if (heatLayer) {
        map.removeLayer(heatLayer);
        heatLayer = null;
    }
    updateSourceList();
});

// Collapsible floating panels (control panel & map selector panel)
function initCollapsiblePanels() {
    const setCollapsed = (panel, collapsed) => {
        if (!panel) return;
        panel.classList.toggle('collapsed', collapsed);
        const btn = panel.querySelector('.panel-toggle-btn');
        if (btn) {
            btn.setAttribute('aria-expanded', String(!collapsed));
            const label = btn.querySelector('.toggle-label');
            if (label) {
                label.textContent = collapsed ? '開く' : '畳む';
            }
        }
    };

    document.querySelectorAll('.panel-header[data-toggle-target]').forEach(header => {
        const panelId = header.getAttribute('data-toggle-target');
        const panel = document.getElementById(panelId);
        if (!panel) return;

        header.addEventListener('click', (e) => {
            e.stopPropagation();
            const isCollapsed = panel.classList.contains('collapsed');
            setCollapsed(panel, !isCollapsed);
        });
    });

    // スマホ等の小さな画面では地図が見やすいよう「地図の種類」を初期状態で畳んでおく
    if (window.matchMedia('(max-width: 600px)').matches) {
        setCollapsed(document.getElementById('mapSelectorPanel'), true);
    }
}

initCollapsiblePanels();
