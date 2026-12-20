import { state } from './config.js';
import { showBanner, formatTimeHM } from './ui.js';

let map = null;
let marker = null;
let rainViewerData = null;
let radarFrames = [];
let radarLayers = [];
let currentFrameIndex = 0;
let isPlaying = false;
let playTimer = null;

export function getMap() {
    return map;
}

export function initMap() {
    try {
        if (typeof L === 'undefined') {
            showBanner('Leaflet knižnica sa nenačítala – skontrolujte internetové pripojenie.', 'error');
            return null;
        }
        map = L.map('map', {
            center: [state.currentLoc.lat, state.currentLoc.lon],
            zoom: 8,
            zoomControl: true
        });

        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
            attribution: 'Tiles &copy; Esri',
            maxZoom: 16
        }).addTo(map);

        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {
            maxZoom: 16,
            zIndex: 5
        }).addTo(map);

        marker = L.circleMarker([state.currentLoc.lat, state.currentLoc.lon], {
            radius: 6,
            fillColor: '#38bdf8',
            color: '#ffffff',
            weight: 2,
            opacity: 1,
            fillOpacity: 0.9
        }).addTo(map).bindPopup(state.currentLoc.name);

        return map;
    } catch (err) {
        console.error('Chyba mapy:', err);
        return null;
    }
}

export function updateMapMarker() {
    if (map && marker) {
        map.setView([state.currentLoc.lat, state.currentLoc.lon], 8, { animate: true });
        marker.setLatLng([state.currentLoc.lat, state.currentLoc.lon]).bindPopup(state.currentLoc.name);
    }
}

export async function fetchRainViewer() {
    try {
        const res = await fetch('https://api.rainviewer.com/public/weather-maps.json');
        if (!res.ok) throw new Error('RainViewer HTTP ' + res.status);
        rainViewerData = await res.json();
        if (state.activeLayerType !== 'wind') {
            buildRadarLayers();
        }
    } catch (err) {
        console.error(err);
        const ts = document.getElementById('radar-timestamp');
        if (ts) ts.textContent = 'Radar dočasne nedostupný';
    }
}

export function clearRadarLayers() {
    if (!map) return;
    radarLayers.forEach(l => {
        if (map.hasLayer(l)) map.removeLayer(l);
    });
    radarLayers = [];
}

export function buildRadarLayers() {
    if (!rainViewerData || !map) return;
    stopAnimation();
    clearRadarLayers();

    if (state.activeLayerType === 'radar') {
        const past = rainViewerData.radar?.past || [];
        const nowcast = rainViewerData.radar?.nowcast || [];
        radarFrames = [
            ...past.map(f => ({ ...f, type: 'Minulosť / Aktuálne' })),
            ...nowcast.map(f => ({ ...f, type: 'Predpoveď' }))
        ];
    } else {
        const ir = rainViewerData.satellite?.infrared || [];
        radarFrames = ir.map(f => ({ ...f, type: 'Satelit (IR)' }));
    }

    if (radarFrames.length === 0) {
        document.getElementById('radar-timestamp').textContent = 'Žiadne dostupné snímky';
        return;
    }

    const host = rainViewerData.host || 'https://tilecache.rainviewer.com';
    radarFrames.forEach(frame => {
        const url = state.activeLayerType === 'radar'
            ? `${host}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`
            : `${host}${frame.path}/256/{z}/{x}/{y}/0/0_0.png`;
        const layer = L.tileLayer(url, {
            opacity: 0.72,
            zIndex: 10,
            maxNativeZoom: 7,
            maxZoom: 18
        });
        radarLayers.push(layer);
    });

    const scrubber = document.getElementById('radar-scrubber');
    scrubber.max = Math.max(0, radarFrames.length - 1);

    let startIdx = radarFrames.length - 1;
    if (state.activeLayerType === 'radar' && rainViewerData.radar?.past?.length) {
        startIdx = rainViewerData.radar.past.length - 1;
    }
    showRadarFrame(startIdx);
}

export function showRadarFrame(idx) {
    if (!radarLayers.length || !map) return;
    const safeIdx = Math.max(0, Math.min(radarLayers.length - 1, idx));
    radarLayers.forEach((l, i) => {
        if (i === safeIdx) {
            if (!map.hasLayer(l)) l.addTo(map);
        } else {
            if (map.hasLayer(l)) map.removeLayer(l);
        }
    });
    currentFrameIndex = safeIdx;
    document.getElementById('radar-scrubber').value = safeIdx;

    const frame = radarFrames[safeIdx];
    const dt = new Date(frame.time * 1000);
    const timeStr = formatTimeHM(dt);
    document.getElementById('radar-timestamp').textContent = `${frame.type} • ${timeStr}`;
    document.getElementById('radar-frame-type').textContent = timeStr;
}

export function toggleAnimation() {
    if (isPlaying) stopAnimation();
    else startAnimation();
}

export function startAnimation() {
    if (!radarLayers.length) return;
    isPlaying = true;
    document.getElementById('icon-play').classList.add('hidden');
    document.getElementById('icon-pause').classList.remove('hidden');
    playTimer = setInterval(() => {
        let next = currentFrameIndex + 1;
        if (next >= radarFrames.length) next = 0;
        showRadarFrame(next);
    }, 650);
}

export function stopAnimation() {
    isPlaying = false;
    if (playTimer) clearInterval(playTimer);
    playTimer = null;
    document.getElementById('icon-play')?.classList.remove('hidden');
    document.getElementById('icon-pause')?.classList.add('hidden');
}
