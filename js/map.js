import { state } from './config.js';
import { formatTimeHM } from './ui.js';

const EUMETVIEW_WMS = 'https://view.eumetsat.int/geoserver/wms';
const SAT_PRODUCTS = {
    ir:  { layer: 'mtg_fd:ir105_hrfi', label: 'MTG IR 10.5 µm', opacity: 0.72 },
    fog: { layer: 'mtg_fd:rgb_fog',    label: 'MTG Hmla / Nízka', opacity: 0.76 }
};

let map = null;
let marker = null;
let rvData = null;
let activeFrames = []; // { time: Date, layer: L.Layer, added: boolean }
let currentFrameIdx = 0;
let playTimer = null;
let satProductKey = 'ir';

export function initMap() {
    map = L.map('radar-map', {
        center: [state.currentLoc.lat, state.currentLoc.lon],
        zoom: 8,
        zoomControl: true
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 18,
        className: 'dark-basemap'
    }).addTo(map);

    marker = L.circleMarker([state.currentLoc.lat, state.currentLoc.lon], {
        radius: 6,
        color: '#38bdf8',
        fillColor: '#0ea5e9',
        fillOpacity: 0.92,
        weight: 2
    }).addTo(map).bindTooltip(state.currentLoc.name, { direction: 'top' });

    return map;
}

export function getMap() {
    return map;
}

export function updateMapMarker() {
    if (!map || !marker) return;
    const ll = [state.currentLoc.lat, state.currentLoc.lon];
    marker.setLatLng(ll);
    marker.setTooltipContent(state.currentLoc.name);
    map.panTo(ll, { animate: true });
}

function ensureSatToggleUI() {
    const bar = document.getElementById('radar-controls-bar');
    if (!bar) return null;

    let wrap = document.getElementById('sat-mode-wrap');
    if (!wrap) {
        wrap = document.createElement('div');
        wrap.id = 'sat-mode-wrap';
        wrap.className = 'hidden flex items-center gap-1 shrink-0';
        wrap.innerHTML = `
            <button type="button" data-sat-mode="ir" class="sat-mode-btn px-2 py-1 rounded-lg text-[11px] font-medium bg-sky-500/20 border border-sky-400/50 text-sky-200 transition">IR 10.5 µm</button>
            <button type="button" data-sat-mode="fog" class="sat-mode-btn px-2 py-1 rounded-lg text-[11px] font-medium bg-obsidian/70 border border-slateborder text-slate-400 hover:text-white transition">Hmla / Nízka</button>
        `;
        bar.appendChild(wrap);

        wrap.querySelectorAll('.sat-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const nextKey = btn.dataset.satMode;
                if (!SAT_PRODUCTS[nextKey] || nextKey === satProductKey) return;
                satProductKey = nextKey;
                updateSatToggleStyle();
                if (state.activeLayerType === 'sat') {
                    buildRadarLayers();
                }
            });
        });
    }
    updateSatToggleStyle();
    return wrap;
}

function updateSatToggleStyle() {
    document.querySelectorAll('.sat-mode-btn').forEach(btn => {
        const isAct = btn.dataset.satMode === satProductKey;
        btn.className = isAct
            ? 'sat-mode-btn px-2 py-1 rounded-lg text-[11px] font-medium bg-sky-500/20 border border-sky-400/50 text-sky-200 transition'
            : 'sat-mode-btn px-2 py-1 rounded-lg text-[11px] font-medium bg-obsidian/70 border border-slateborder text-slate-400 hover:text-white transition';
    });
}

export function clearRadarLayers() {
    if (map) {
        activeFrames.forEach(item => {
            if (item.added && map.hasLayer(item.layer)) {
                map.removeLayer(item.layer);
            }
        });
    }
    activeFrames = [];
    document.getElementById('sat-mode-wrap')?.classList.add('hidden');
}

export async function fetchRainViewer() {
    try {
        const res = await fetch('https://api.rainviewer.com/public/weather-maps.json');
        if (!res.ok) throw new Error('RainViewer HTTP ' + res.status);
        rvData = await res.json();
        if (state.activeLayerType === 'radar') {
            buildRadarLayers();
        }
    } catch (err) {
        console.error('RainViewer chyba:', err);
        const tsEl = document.getElementById('radar-timestamp');
        if (tsEl && state.activeLayerType === 'radar') {
            tsEl.textContent = 'Zrážkový radar dočasne nedostupný';
        }
    }
}

function buildEumetSatLayers() {
    const satWrap = ensureSatToggleUI();
    satWrap?.classList.remove('hidden');

    const prod = SAT_PRODUCTS[satProductKey] || SAT_PRODUCTS.ir;
    const step10m = 10 * 60 * 1000;
    // Posun 25 min dozadu zabezpečí, že posledný 10-minútový sken MTG je už spracovaný na serveri EUMETSAT
    const latestMs = Math.floor((Date.now() - 25 * 60 * 1000) / step10m) * step10m;
    const frameCount = 7; // Posledné 2 hodiny po 20 minútach

    activeFrames = [];
    for (let i = frameCount - 1; i >= 0; i--) {
        const dt = new Date(latestMs - i * 20 * 60 * 1000);
        const isoTime = dt.toISOString().replace(/\.\d{3}Z$/, 'Z');
        const layer = L.tileLayer.wms(EUMETVIEW_WMS, {
            layers: prod.layer,
            format: 'image/png',
            transparent: true,
            version: '1.3.0',
            styles: '',
            time: isoTime,
            tileSize: 512,
            opacity: 0,
            zIndex: 250,
            attribution: '&copy; EUMETSAT'
        });
        activeFrames.push({
            time: dt,
            layer,
            added: false,
            targetOpacity: prod.opacity
        });
    }

    const scrubber = document.getElementById('radar-scrubber');
    if (scrubber) {
        scrubber.max = String(Math.max(0, activeFrames.length - 1));
    }
    showRadarFrame(activeFrames.length - 1);
}

export function buildRadarLayers() {
    stopAnimation();
    clearRadarLayers();
    if (!map) return;

    if (state.activeLayerType === 'sat') {
        buildEumetSatLayers();
        return;
    }

    if (!rvData) return;

    const host = rvData.host || 'https://tilecache.rainviewer.com';
    const past = rvData.radar?.past || [];
    const nowcast = rvData.radar?.nowcast || [];
    const frames = [...past, ...nowcast];
    if (!frames.length) return;

    activeFrames = frames.map(f => ({
        time: new Date(f.time * 1000),
        layer: L.tileLayer(`${host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, {
            opacity: 0,
            zIndex: 250,
            maxNativeZoom: 7
        }),
        added: false,
        targetOpacity: 0.65
    }));

    activeFrames.forEach(item => {
        item.layer.addTo(map);
        item.added = true;
    });

    const scrubber = document.getElementById('radar-scrubber');
    if (scrubber) {
        scrubber.max = String(Math.max(0, activeFrames.length - 1));
    }

    const defaultIdx = Math.max(0, past.length - 1);
    showRadarFrame(defaultIdx);
}

export function showRadarFrame(index) {
    if (!activeFrames.length) return;
    currentFrameIdx = Math.max(0, Math.min(activeFrames.length - 1, index));

    const current = activeFrames[currentFrameIdx];
    if (!current.added && map) {
        current.layer.addTo(map);
        current.added = true;
    }

    activeFrames.forEach((item, i) => {
        if (item.added) {
            item.layer.setOpacity(i === currentFrameIdx ? item.targetOpacity : 0);
        }
    });

    const scrubber = document.getElementById('radar-scrubber');
    if (scrubber) scrubber.value = String(currentFrameIdx);

    const tsEl = document.getElementById('radar-timestamp');
    if (tsEl) {
        const dt = current.time;
        if (state.activeLayerType === 'sat') {
            const prod = SAT_PRODUCTS[satProductKey] || SAT_PRODUCTS.ir;
            tsEl.textContent = `${prod.label} • ${formatTimeHM(dt)}`;
        } else {
            tsEl.textContent = `Zrážkový radar • ${formatTimeHM(dt)}`;
        }
    }
}

export function stopAnimation() {
    if (playTimer) {
        clearInterval(playTimer);
        playTimer = null;
    }
    const btn = document.getElementById('btn-play');
    if (btn) btn.textContent = '▶ Prehrať';
}

export function toggleAnimation() {
    if (!activeFrames.length) return;
    if (playTimer) {
        stopAnimation();
        return;
    }
    const btn = document.getElementById('btn-play');
    if (btn) btn.textContent = '⏸ Pauza';
    const intervalMs = state.activeLayerType === 'sat' ? 950 : 650;
    playTimer = setInterval(() => {
        showRadarFrame((currentFrameIdx + 1) % activeFrames.length);
    }, intervalMs);
}
