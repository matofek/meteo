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
import { fetchWeather, fetchJetStream, refreshAstroIndexUI } from './weather.js';
import { fetchKpIndex } from './geomag.js';
import { updateTwilightCard } from './astro.js';
import { updateMoonSection } from './moon.js';
import { drawForecastChart } from './chart.js';
import { initForecastControls, drawMeteogram, renderDailyCards } from './forecast.js';

function syncAstroModeButtons() {
    const isNb = state.astroMode === 'nb';
    const lrgbBtn = document.getElementById('btn-mode-lrgb');
    const nbBtn = document.getElementById('btn-mode-nb');
    if (lrgbBtn) {
        lrgbBtn.classList.toggle('is-active', !isNb);
        lrgbBtn.setAttribute('aria-pressed', String(!isNb));
    }
    if (nbBtn) {
        nbBtn.classList.toggle('is-active', isNb);
        nbBtn.setAttribute('aria-pressed', String(isNb));
    }
}

function setAstroMode(mode) {
    const next = mode === 'nb' ? 'nb' : 'lrgb';
    if (state.astroMode === next) return;
    state.astroMode = next;
    try {
        localStorage.setItem('astrometeo_mode', next);
    } catch {
        // ignore storage errors
    }
    syncAstroModeButtons();
    refreshAstroIndexUI();
    drawForecastChart();
    renderDailyCards();
}

function syncMobileLocationLabels() {
    const name = state.currentLoc?.name || 'Košice';
    const topLoc = document.getElementById('mobile-topbar-loc');
    const heroLoc = document.getElementById('mobile-hero-loc');
    if (topLoc) topLoc.textContent = name;
    if (heroLoc) heroLoc.textContent = name;

    const metaEl = document.getElementById('mobile-sheet-meta');
    if (metaEl && Number.isFinite(state.currentLoc?.lat) && Number.isFinite(state.currentLoc?.lon)) {
        metaEl.textContent = `${state.currentLoc.lat.toFixed(2)}°N ${state.currentLoc.lon.toFixed(2)}°E • SHMÚ AWS & ALADIN 4.5 km`;
    }
}

function setLocSheetOpen(open) {
    const sheet = document.getElementById('mobile-loc-sheet');
    if (!sheet) return;
    sheet.classList.toggle('hidden', !open);
    document.body.style.overflow = open ? 'hidden' : '';
}

// HyperOS scroll-blur efekt (len CSS premenné -> GPU kompozícia bez trhania)
let scrollTicking = false;
function updateMobileScrollFX() {
    scrollTicking = false;
    const root = document.documentElement;
    if (window.innerWidth >= 1024) {
        root.style.setProperty('--scroll-p', '0');
        root.style.setProperty('--hero-fade-p', '0');
        root.style.setProperty('--topbar-title-p', '0');
        root.style.setProperty('--topbar-bg-p', '0');
        return;
    }

    const y = window.scrollY || window.pageYOffset || 0;
    const clamp01 = v => Math.max(0, Math.min(1, v));

    root.style.setProperty('--scroll-p', clamp01(y / 230).toFixed(3));
    root.style.setProperty('--hero-fade-p', clamp01(y / 145).toFixed(3));
    root.style.setProperty('--topbar-title-p', clamp01((y - 80) / 95).toFixed(3));
    root.style.setProperty('--topbar-bg-p', clamp01((y - 40) / 110).toFixed(3));
}

function requestMobileScrollFX() {
    if (scrollTicking) return;
    scrollTicking = true;
    requestAnimationFrame(updateMobileScrollFX);
}

function onLocationChanged() {
    syncMobileLocationLabels();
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
            ? 'px-2.5 py-1 rounded-xl font-medium accent-chip transition'
            : 'px-2.5 py-1 rounded-xl font-medium text-stone-300 hover:text-white transition';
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
        tabRadar.className = 'px-3 py-1 rounded-xl font-medium accent-chip transition';
        tabShmu.className = 'px-3 py-1 rounded-xl font-medium text-stone-300 hover:text-white transition';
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
        tabShmu.className = 'px-3 py-1 rounded-xl font-medium accent-chip transition';
        tabRadar.className = 'px-3 py-1 rounded-xl font-medium text-stone-300 hover:text-white transition';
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
            setLocSheetOpen(false);
            onLocationChanged();
        });
    });

    document.getElementById('btn-mode-lrgb')?.addEventListener('click', () => setAstroMode('lrgb'));
    document.getElementById('btn-mode-nb')?.addEventListener('click', () => setAstroMode('nb'));

    document.getElementById('mobile-topbar-loc-btn')?.addEventListener('click', () => setLocSheetOpen(true));
    document.getElementById('mobile-hero-loc-btn')?.addEventListener('click', () => setLocSheetOpen(true));
    document.getElementById('btn-open-loc-sheet')?.addEventListener('click', () => setLocSheetOpen(true));
    document.getElementById('btn-close-loc-sheet')?.addEventListener('click', () => setLocSheetOpen(false));
    document.querySelector('#mobile-loc-sheet [data-close-sheet]')?.addEventListener('click', () => setLocSheetOpen(false));

    document.getElementById('mobile-gps-trigger')?.addEventListener('click', () => {
        setLocSheetOpen(false);
        document.getElementById('btn-gps')?.click();
    });

    document.getElementById('mobile-refresh-trigger')?.addEventListener('click', e => {
        const btn = e.currentTarget;
        btn.classList.remove('is-spinning');
        void btn.offsetWidth;
        btn.classList.add('is-spinning');
        document.getElementById('btn-refresh')?.click();
    });

    document.getElementById('mobile-night-trigger')?.addEventListener('click', () => {
        document.getElementById('btn-night')?.click();
    });

    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') setLocSheetOpen(false);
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
        if (!document.getElementById('view-shmu-obl')?.classList.contains('hidden')) {
            showShmuFrame(getShmuIndex());
        }
        showBanner('Obnovujem dáta SHMÚ ALADIN, WebGL oblačnosť, radar a astro výpočty...', 'info');
    });

    document.getElementById('btn-night')?.addEventListener('click', e => {
        const isNight = document.body.classList.toggle('night-vision');
        e.currentTarget.className = isNight
            ? 'text-rose-200 font-semibold transition flex items-center gap-1.5'
            : 'text-rose-200/90 hover:text-rose-100 transition flex items-center gap-1.5';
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

    window.addEventListener('scroll', requestMobileScrollFX, { passive: true });
    window.addEventListener('resize', () => {
        requestMobileScrollFX();
        drawForecastChart();
        drawMeteogram();
        getMap()?.invalidateSize();
        WindModule.handleResize();
        CloudsModule.handleResize();
    });
}

// --- PWA: Service Worker + inštalačný dialóg (Android/Chrome) ---
let deferredInstallPrompt = null;

function isStandaloneMode() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function initPwa() {
    const installBtn = document.getElementById('btn-install-pwa');

    window.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        deferredInstallPrompt = event;
        if (installBtn && !isStandaloneMode()) {
            installBtn.classList.remove('hidden');
        }
    });

    installBtn?.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        installBtn.classList.add('hidden');
    });

    window.addEventListener('appinstalled', () => {
        deferredInstallPrompt = null;
        installBtn?.classList.add('hidden');
    });

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('./sw.js', {
                scope: './',
                updateViaCache: 'none'
            }).then(reg => {
                document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState === 'visible') {
                        reg.update().catch(() => {});
                    }
                });
            }).catch(err => {
                console.warn('Service Worker registrácia zlyhala:', err);
            });
        });
    }
}

// Štart aplikácie
initShmuSavedUrl();
initForecastControls();
bindEvents();
setPresetActive('kosice');
syncAstroModeButtons();
syncMobileLocationLabels();
updateMobileScrollFX();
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
initPwa();
