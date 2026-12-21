import { state } from './config.js';
import { formatTimeHM } from './ui.js';

let map = null;
let marker = null;
let rvData = null;
let radarLayers = [];
let currentFrameIdx = 0;
let playTimer = null;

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

export function clearRadarLayers() {
    if (!map) return;
    radarLayers.forEach(item => {
        if (map.hasLayer(item.layer)) map.removeLayer(item.layer);
    });
    radarLayers = [];
}

export async function fetchRainViewer() {
    try {
        const res = await fetch('https://api.rainviewer.com/public/weather-maps.json');
        if (!res.ok) throw new Error('RainViewer HTTP ' + res.status);
        rvData = await res.json();
        if (state.activeLayerType === 'radar' || state.activeLayerType === 'sat') {
            buildRadarLayers();
        }
    } catch (err) {
        console.error('RainViewer chyba:', err);
        const tsEl = document.getElementById('radar-timestamp');
        if (tsEl && (state.activeLayerType === 'radar' || state.activeLayerType === 'sat')) {
            tsEl.textContent = 'Radar/Satelit dočasne nedostupný';
        }
    }
}

export function buildRadarLayers() {
    stopAnimation();
    clearRadarLayers();
    if (!map || !rvData) return;

    const host = rvData.host || 'https://tilecache.rainviewer.com';
    let frames = [];
    if (state.activeLayerType === 'sat') {
        frames = (rvData.satellite?.infrared || []).map(f => ({
            time: f.time,
            url: `${host}${f.path}/256/{z}/{x}/{y}/0/0_0.png`
        }));
    } else {
        const past = rvData.radar?.past || [];
        const nowcast = rvData.radar?.nowcast || [];
        frames = [...past, ...nowcast].map(f => ({
            time: f.time,
            url: `${host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`
        }));
    }

    if (!frames.length) return;

    radarLayers = frames.map(f => ({
        time: f.time,
        layer: L.tileLayer(f.url, { opacity: 0, zIndex: 250, maxNativeZoom: 7 })
    }));

    radarLayers.forEach(item => item.layer.addTo(map));

    const scrubber = document.getElementById('radar-scrubber');
    if (scrubber) {
        scrubber.max = String(Math.max(0, radarLayers.length - 1));
    }

    const defaultIdx = state.activeLayerType === 'radar'
        ? Math.max(0, (rvData.radar?.past?.length || 1) - 1)
        : radarLayers.length - 1;
    showRadarFrame(defaultIdx);
}

export function showRadarFrame(index) {
    if (!radarLayers.length) return;
    currentFrameIdx = Math.max(0, Math.min(radarLayers.length - 1, index));

    radarLayers.forEach((item, i) => {
        item.layer.setOpacity(i === currentFrameIdx ? 0.65 : 0);
    });

    const scrubber = document.getElementById('radar-scrubber');
    if (scrubber) scrubber.value = String(currentFrameIdx);

    const tsEl = document.getElementById('radar-timestamp');
    if (tsEl) {
        const dt = new Date(radarLayers[currentFrameIdx].time * 1000);
        const kind = state.activeLayerType === 'sat' ? 'IR Satelit' : 'Zrážkový radar';
        tsEl.textContent = `${kind} • ${formatTimeHM(dt)}`;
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
    if (!radarLayers.length) return;
    if (playTimer) {
        stopAnimation();
        return;
    }
    const btn = document.getElementById('btn-play');
    if (btn) btn.textContent = '⏸ Pauza';
    playTimer = setInterval(() => {
        showRadarFrame((currentFrameIdx + 1) % radarLayers.length);
    }, 650);
}
