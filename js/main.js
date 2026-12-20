import { PRESETS, state } from './config.js';
import { showBanner, setPresetActive } from './ui.js';
import {
    initMap, getMap, updateMapMarker, fetchRainViewer,
    clearRadarLayers, buildRadarLayers, showRadarFrame,
    toggleAnimation, stopAnimation
} from './map.js';
import { WindModule } from './wind.js';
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
        }, 100);
    } else {
        stopAnimation();
        WindModule.hide();
        tabShmu.className = 'px-3 py-1 rounded-lg font-medium bg-sky-500/20 text-sky-300 transition';
        tabRadar.className = 'px-3 py-1 rounded-lg font-medium text-slate-400 hover:text-white transition';
        viewShmu.classList.remove('hidden');
        viewRadar.classList.add('hidden');
        subcontrols.classList.add('hidden');
        timestamp.classList.add('hidden');
        showShmuFrame(getShmuIndex());
    }
}

function setSubLayerBtnStyle(activeId) {
    ['layer-radar', 'layer-sat', 'layer-wind'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.className = id === activeId
            ? 'px-2.5 py-1 rounded-lg font-medium bg-sky-500/20 text-sky-300 transition'
            : 'px-2.5 py-1 rounded-lg font-medium text-slate-400 hover:text-white transition';
    });
}

function bindEvents() {
    // Mestá (presety)
    document.querySelectorAll('.preset-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.preset;
            if (!PRESETS[key]) return;
            state.currentLoc = { ...PRESETS[key] };
            setPresetActive(key);
            onLocationChanged();
        });
    });

    // GPS poloha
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

    // Obnoviť všetko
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
        showBanner('Obnovujem dáta SHMÚ ALADIN, radar a astro výpočty...', 'info');
    });

    // Nočný červený režim
    document.getElementById('btn-night')?.addEventListener('click', e => {
        const isNight = document.body.classList.toggle('night-vision');
        e.currentTarget.className = isNight
            ? 'px-3 py-1.5 rounded-xl bg-rose-500/20 border border-rose-500/50 text-xs font-medium text-rose-200 transition flex items-center gap-1.5'
            : 'px-3 py-1.5 rounded-xl bg-slatecard border border-slateborder text-xs font-medium text-rose-300 hover:border-rose-500/50 transition flex items-center gap-1.5';
    });

    // Hlavné záložky (Radar vs SHMÚ Oblačnosť)
    document.getElementById('tab-radar')?.addEventListener('click', () => switchMainTab('radar'));
    document.getElementById('tab-shmu-obl')?.addEventListener('click', () => switchMainTab('shmu'));

    // Podvrstvy mapy
    document.getElementById('layer-radar')?.addEventListener('click', () => {
        state.activeLayerType = 'radar';
        setSubLayerBtnStyle('layer-radar');
        WindModule.hide();
        buildRadarLayers();
    });
    document.getElementById('layer-sat')?.addEventListener('click', () => {
        state.activeLayerType = 'sat';
        setSubLayerBtnStyle('layer-sat');
        WindModule.hide();
        buildRadarLayers();
    });
    document.getElementById('layer-wind')?.addEventListener('click', () => {
        state.activeLayerType = 'wind';
        setSubLayerBtnStyle('layer-wind');
        stopAnimation();
        clearRadarLayers();
        WindModule.show();
    });

    // Ovládanie RainViewer animácie
    document.getElementById('btn-play')?.addEventListener('click', toggleAnimation);
    document.getElementById('radar-scrubber')?.addEventListener('input', e => {
        stopAnimation();
        showRadarFrame(parseInt(e.target.value, 10));
    });

    // Ovládanie SHMÚ prehrávača
    bindShmuControls();

    // Responzívne prekreslenie pri zmene veľkosti okna
    window.addEventListener('resize', () => {
        drawForecastChart();
        drawMeteogram();
        getMap()?.invalidateSize();
        WindModule.handleResize();
    });
}

// Štart aplikácie
initShmuSavedUrl();
initForecastControls();
bindEvents();
setPresetActive('kosice');
const mapInstance = initMap();
WindModule.init(mapInstance);
buildShmuSequence();
updateMoonSection();
updateTwilightCard();
fetchWeather(false);
fetchRainViewer();
fetchJetStream();
fetchKpIndex();
