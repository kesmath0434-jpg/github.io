// Initialize map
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
        // Remove all known layers first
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

        // Ensure heatmap stays on top if it exists
        if (heatLayer && map.hasLayer(heatLayer)) {
            heatLayer.bringToFront();
        }
    });
});

// Elevation Service to fetch and decode GSI RGB Terrain tiles
const ElevationService = {
    cache: new Map(), // tileKey -> ImageData
    tileUrl: 'https://cyberjapandata.gsi.go.jp/xyz/dem_png/{z}/{x}/{y}.png',

    // Pre-calculate tile coords for a lat/lng
    getTileCoords(lat, lng, z = 14) {
        const latRad = lat * Math.PI / 180;
        const n = Math.pow(2, z);
        const x = Math.floor((lng + 180) / 360 * n);
        const y = Math.floor((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * n);
        return { x, y, z };
    },

    // Synchronous lookup from cache
    getElevationSync(lat, lng) {
        const coords = this.getTileCoords(lat, lng, 14); // Always use z14 for DEM
        const tileKey = `14/${coords.x}/${coords.y}`;
        const imageData = this.cache.get(tileKey);

        if (!imageData) return 0;

        const latRad = lat * Math.PI / 180;
        const n = Math.pow(2, 14);
        const xBase = (lng + 180) / 360 * n;
        const yBase = (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * n;
        const px = Math.floor((xBase - coords.x) * 256);
        const py = Math.floor((yBase - coords.y) * 256);

        // Clamp px, py to 0-255
        const cpx = Math.max(0, Math.min(255, px));
        const cpy = Math.max(0, Math.min(255, py));

        const idx = (cpy * 256 + cpx) * 4;
        const r = imageData.data[idx];
        const g = imageData.data[idx + 1];
        const b = imageData.data[idx + 2];

        let x_val = r * 65536 + g * 256 + b;
        let h = 0;
        if (x_val < 8388608) {
            h = x_val * 0.01;
        } else if (x_val > 8388608) {
            h = (x_val - 16777216) * 0.01;
        } else {
            h = 0; // NA
        }
        return h;
    },

    async getElevation(lat, lng) {
        const coords = this.getTileCoords(lat, lng, 14);
        const tileKey = `14/${coords.x}/${coords.y}`;
        let imageData = this.cache.get(tileKey);

        if (!imageData) {
            imageData = await this.fetchTile(14, coords.x, coords.y);
            if (imageData) this.cache.set(tileKey, imageData);
        }
        return this.getElevationSync(lat, lng);
    },

    // Pre-fetch all tiles in bounds
    async preFetchBounds(bounds) {
        const zoom = 14;
        const nw = bounds.getNorthWest();
        const se = bounds.getSouthEast();

        const nwCoords = this.getTileCoords(nw.lat, nw.lng, zoom);
        const seCoords = this.getTileCoords(se.lat, se.lng, zoom);

        const xMin = Math.min(nwCoords.x, seCoords.x);
        const xMax = Math.max(nwCoords.x, seCoords.x);
        const yMin = Math.min(nwCoords.y, seCoords.y);
        const yMax = Math.max(nwCoords.y, seCoords.y);

        const promises = [];
        for (let x = xMin; x <= xMax; x++) {
            for (let y = yMin; y <= yMax; y++) {
                const key = `${zoom}/${x}/${y}`;
                if (!this.cache.has(key)) {
                    promises.push(this.fetchTile(zoom, x, y).then(data => {
                        if (data) this.cache.set(key, data);
                    }));
                }
            }
        }
        await Promise.all(promises);
    },

    fetchTile(z, x, y) {
        return new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = 'Anonymous';
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = 256;
                canvas.height = 256;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0);
                resolve(ctx.getImageData(0, 0, 256, 256));
            };
            img.onerror = () => resolve(null);
            img.src = this.tileUrl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
        });
    }
};

// State
let sources = []; // Array of { latlng, level, marker, z }
const MAX_SOURCES = 10;
let heatLayer = null; // Canvas layer for heatmap

// UI Elements
const noiseInput = document.getElementById('noiseLevel');
const sourcesList = document.getElementById('sources-list');
const calcBtn = document.getElementById('calcBtn');
const clearBtn = document.getElementById('clearBtn');
const resultLegend = document.getElementById('result-legend');

// Canvas Layer Class
L.NoiseLayer = L.Layer.extend({
    onAdd: function (map) {
        this._map = map;
        this._canvas = L.DomUtil.create('canvas', 'leaflet-noise-layer');
        this._canvas.style.position = 'absolute';
        this._canvas.style.pointerEvents = 'none';
        this._canvas.style.zIndex = '500';

        const size = this._map.getSize();
        this._canvas.width = size.x;
        this._canvas.height = size.y;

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

    async _draw() {
        const ctx = this._canvas.getContext('2d');
        const w = this._canvas.width;
        const h = this._canvas.height;
        ctx.clearRect(0, 0, w, h);

        if (!this._sources || this._sources.length === 0) return;

        const bounds = this._map.getBounds();
        await ElevationService.preFetchBounds(bounds);

        const BLOCK_SIZE = 16;
        const centerLL = this._map.getCenter();
        const rightLL = this._map.containerPointToLatLng([w / 2 + 100, h / 2]);
        const mPerPx = centerLL.distanceTo(rightLL) / 100;

        for (let y = 0; y < h; y += BLOCK_SIZE) {
            for (let x = 0; x < w; x += BLOCK_SIZE) {
                const cx = x + BLOCK_SIZE / 2;
                const cy = y + BLOCK_SIZE / 2;
                const receiverLL = this._map.containerPointToLatLng([cx, cy]);

                const receiverZ = ElevationService.getElevationSync(receiverLL.lat, receiverLL.lng) + 1.5;

                let totalIntensity = 0;

                for (let i = 0; i < this._sources.length; i++) {
                    const s = this._sources[i];
                    const distH = receiverLL.distanceTo(s.latlng);
                    const dz = receiverZ - s.z;
                    const dist3D = Math.sqrt(distH * distH + dz * dz);
                    const r2 = Math.max(1, dist3D * dist3D);

                    const power = Math.pow(10, s.level / 10);
                    let intensity = power / r2;

                    if (distH > 10) {
                        const midLat = (receiverLL.lat + s.latlng.lat) / 2;
                        const midLng = (receiverLL.lng + s.latlng.lng) / 2;
                        const midZ = ElevationService.getElevationSync(midLat, midLng);
                        const losZ = (s.z + receiverZ) / 2;

                        if (midZ > losZ) {
                            intensity *= 0.1;
                        }
                    }
                    totalIntensity += intensity;
                }

                const totalDB = 10 * Math.log10(totalIntensity);

                let color = null;
                if (totalDB >= 80) color = 'rgba(255, 0, 0, 0.4)';
                else if (totalDB >= 70) color = 'rgba(255, 165, 0, 0.4)';
                else if (totalDB >= 60) color = 'rgba(255, 255, 0, 0.4)';
                else if (totalDB >= 50) color = 'rgba(0, 128, 0, 0.4)';

                if (color) {
                    ctx.fillStyle = color;
                    ctx.fillRect(x, y, BLOCK_SIZE, BLOCK_SIZE);
                }
            }
        }
    }
});

// Logic
map.on('click', async function (e) {
    if (sources.length >= MAX_SOURCES) {
        alert("最大10地点までです");
        return;
    }

    const level = parseFloat(noiseInput.value);
    if (isNaN(level)) return;

    const z = await ElevationService.getElevation(e.latlng.lat, e.latlng.lng) + 1.5;
    addSource(e.latlng, level, z);
});

function addSource(latlng, level, z) {
    const name = `地点${sources.length + 1}`;
    const icon = L.divIcon({
        className: 'custom-div-icon',
        html: `<div style='background-color: #ef4444; width: 12px; height: 12px; border-radius: 50%; border: 2px solid white; box-shadow: 0 0 4px rgba(0,0,0,0.4); display:flex; justify-content:center; align-items:center; color:black; font-weight:bold; font-size:10px; white-space:nowrap;'></div><div style="position:absolute; top:-20px; left:12px; background:white; padding:2px 6px; border-radius:4px; font-size:14px; font-weight:bold; border:1px solid #ccc; text-align:center; white-space:nowrap; box-shadow: 0 1px 2px rgba(0,0,0,0.2);">${name}</div>`,
        iconSize: [0, 0],
        iconAnchor: [6, 6]
    });

    const marker = L.marker(latlng, { icon: icon }).addTo(map);

    const source = { latlng, level, marker, z, id: Date.now() };
    sources.push(source);

    updateSourceList();
}

function updateSourceList() {
    sourcesList.innerHTML = sources.map((s, i) =>
        `<div style="font-size:0.8rem; padding:4px; border-bottom:1px solid #eee;">
            地点${i + 1}: ${s.level}dB (標高:${(s.z - 1.5).toFixed(1)}m + 1.5m)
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
        heatLayer = new L.NoiseLayer();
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
