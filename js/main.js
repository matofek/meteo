import { PRESETS, state } from './config.js';
import { showBanner, setPresetActive } from './ui.js';
import {
    initMap, getMap, updateMapMarker, fetchRainViewer,
    clearRadarLayers, buildRadarLayers, showRadarFrame,
    toggleAnimation, stopAnimation
} from './map.js';
import { WindModule } from './wind.js';
import { CloudsModule } from './clouds.js';
import {
    initShmuSavedUrl, buildShmuSequence, showShmuFrame,
    stopShmuPlay, bindShmuControls, getShmuIndex
} from './shmu.js';
import { fetchWeather, fetchJetStream } from './weather.js';
import { fetchKpIndex } from './geomag.js';
import { updateTwilightCard } from './astro.js';
import { updateMoonSection } from './moon.js';
import { drawForecastChart } from './chart.js';
import { initForecastControls, drawMeteogram } from './forecast.js';

function onLocationChanged() {
    updateMapMarker();
    updateMoonSection();
    updateTwilightCard();
    fetchWeather(false);
    WindModule.updateHudFromCurrent(state.latestCurrentWeather);
    CloudsModule.updateHud();
}

function setSubLayerBtnStyle(activeId) {
    ['layer-clouds', 'layer-radar', 'layer-sat', 'layer-wind'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.className = id === activeId
            ? 'px-2.5 py-1 rounded-lg font-medium bg-sky-500/20 text-sky-300 transition'
            : 'px-2.5 py-1 rounded-lg font-medium text-slate-400 hover:text-white transition';
    });
}

function activateSubLayer(type) {
    state.activeLayerType = type;

    if (type === 'clouds') {
        setSubLayerBtnStyle('layer-clouds');
        stopAnimation();
        clearRadarLayers();
        WindModule.hide();
        CloudsModule.show();
    } else if (type === 'wind') {
        setSubLayerBtnStyle('layer-wind');
        stopAnimation();
        clearRadarLayers();
        CloudsModule.hide();
        WindModule.show();
    } else {
        setSubLayerBtnStyle(type === 'sat' ? 'layer-sat' : 'layer-radar');
        CloudsModule.hide();
        WindModule.hide();
        document.getElementById('radar-controls-bar')?.classList.remove('hidden');
        buildRadarLayers();
    }
}

function switchMainTab(tab) {
    const tabRadar = document.getElementById('tab-radar');
    const tabShmu = document.getElementById('tab-shmu-obl');
    const viewRadar = document.getElementById('view-radar');
    const viewShmu = document.getElementById('view-shmu-obl');
    const subcontrols = document.getElementById('radar-subcontrols');
    const timestamp = document.getElementById('radar-timestamp');

    if (tab === 'radar') {
        stopShmuPlay();
        tabRadar.className = 'px-3 py-1 rounded-lg font-medium bg-sky-500/20 text-sky-300 transition';
        tabShmu.className = 'px-3 py-1 rounded-lg font-medium text-slate-400 hover:text-white transition';
        viewRadar.classList.remove('hidden');
        viewShmu.classList.add('hidden');
        subcontrols.classList.remove('hidden');
        timestamp.classList.remove('hidden');
        setTimeout(() => {
            getMap()?.invalidateSize();
            if (state.activeLayerType === 'wind') WindModule.show();
            else if (state.activeLayerType === 'clouds') CloudsModule.show();
        }, 100);
    } else {
        stopAnimation();
        WindModule.hide();
        CloudsModule.hide();
        tabShmu.className = 'px-3 py-1 rounded-lg font-medium bg-sky-500/20 text-sky-300 transition';
        tabRadar.className = 'px-3 py-1 rounded-lg font-medium text-slate-400 hover:text-white transition';
        viewShmu.classList.remove('hidden');
        viewRadar.classList.add('hidden');
        subcontrols.classList.add('hidden');
        timestamp.classList.add('hidden');
        showShmuFrame(getShmuIndex());
    }
}

function bindEvents() {
    document.querySelectorAll('.preset-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.preset;
            if (!PRESETS[key]) return;
            state.currentLoc = { ...PRESETS[key] };
            setPresetActive(key);
            onLocationChanged();
        });
    });

    document.getElementById('btn-gps')?.addEventListener('click', () => {
        if (!navigator.geolocation) {
            showBanner('Prehliadač nepodporuje geolokáciu.', 'error');
            return;
        }
        showBanner('Zisťujem GPS polohu...', 'info');
        navigator.geolocation.getCurrentPosition(
            pos => {
                state.currentLoc = {
                    key: null,
                    name: 'Moja poloha',
                    lat: pos.coords.latitude,
                    lon: pos.coords.longitude
                };
                setPresetActive(null);
                onLocationChanged();
                showBanner('Poloha bola aktualizovaná (použitý najbližší bod ALADIN).', 'success');
            },
            () => showBanner('Nepodarilo sa získať GPS polohu (povoľte oprávnenie).', 'error'),
            { timeout: 8000 }
        );
    });

    document.getElementById('btn-refresh')?.addEventListener('click', () => {
        buildShmuSequence();
        updateMoonSection();
        updateTwilightCard();
        fetchWeather(true);
        fetchRainViewer();
        fetchKpIndex();
        if (!document.getElementById('view-shmu-obl').classList.contains('hidden')) {
            showShmuFrame(getShmuIndex());
        }
        showBanner('Obnovujem dáta SHMÚ ALADIN, WebGL oblačnosť, radar a astro výpočty...', 'info');
    });

    document.getElementById('btn-night')?.addEventListener('click', e => {
        const isNight = document.body.classList.toggle('night-vision');
        e.currentTarget.className = isNight
            ? 'px-3 py-1.5 rounded-xl bg-rose-500/20 border border-rose-500/50 text-xs font-medium text-rose-200 transition flex items-center gap-1.5'
            : 'px-3 py-1.5 rounded-xl bg-slatecard border border-slateborder text-xs font-medium text-rose-300 hover:border-rose-500/50 transition flex items-center gap-1.5';
    });

    document.getElementById('tab-radar')?.addEventListener('click', () => switchMainTab('radar'));
    document.getElementById('tab-shmu-obl')?.addEventListener('click', () => switchMainTab('shmu'));

    document.getElementById('layer-clouds')?.addEventListener('click', () => activateSubLayer('clouds'));
    document.getElementById('layer-radar')?.addEventListener('click', () => activateSubLayer('radar'));
    document.getElementById('layer-sat')?.addEventListener('click', () => activateSubLayer('sat'));
    document.getElementById('layer-wind')?.addEventListener('click', () => activateSubLayer('wind'));

    document.getElementById('btn-play')?.addEventListener('click', toggleAnimation);
    document.getElementById('radar-scrubber')?.addEventListener('input', e => {
        stopAnimation();
        showRadarFrame(parseInt(e.target.value, 10));
    });

    bindShmuControls();

    window.addEventListener('resize', () => {
        drawForecastChart();
        drawMeteogram();
        getMap()?.invalidateSize();
        WindModule.handleResize();
        CloudsModule.handleResize();
    });
}

// Štart aplikácie
initShmuSavedUrl();
initForecastControls();
bindEvents();
setPresetActive('kosice');
const mapInstance = initMap();
WindModule.init(mapInstance);
CloudsModule.init(mapInstance);
activateSubLayer(state.activeLayerType);
buildShmuSequence();
updateMoonSection();
updateTwilightCard();
fetchWeather(false);
fetchRainViewer();
fetchJetStream();
fetchKpIndex();
