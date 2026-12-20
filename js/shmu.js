import { formatTimeHM, showBanner } from './ui.js';

const SHMU_STORAGE_KEY = 'astrometeo_shmu_custom_url';
let shmuFrames = [];
let shmuIndex = 0;
let shmuPlaying = false;
let shmuTimer = null;
let shmuCustomMode = false;

export function getShmuIndex() {
    return shmuIndex;
}

export function initShmuSavedUrl() {
    try {
        const savedUrl = localStorage.getItem(SHMU_STORAGE_KEY);
        if (savedUrl) {
            const input = document.getElementById('shmu-img-url');
            if (input) input.value = savedUrl;
        }
    } catch (_) {}
}

export function buildShmuSequence() {
    const now = new Date();
    now.setUTCMinutes(0, 0, 0);
    const cacheBust = Math.floor(Date.now() / 600000);
    const frames = [];

    for (let offset = 0; offset < 24; offset++) {
        const d = new Date(now.getTime() + offset * 3600000);
        const dd = String(d.getUTCDate()).padStart(2, '0');
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const yyyy = d.getUTCFullYear();
        const hh = String(d.getUTCHours()).padStart(2, '0');

        const url = `https://www.shmu.sk/data/datanwp/bigoblacnost/bigoblacnost_${dd}${mm}${yyyy}-${hh}.png?t=${cacheBust}`;
        const localDay = String(d.getDate()).padStart(2, '0');
        const localMon = String(d.getMonth() + 1).padStart(2, '0');
        const localTime = formatTimeHM(d);

        frames.push({
            url,
            localLabel: `${localDay}.${localMon}. ${localTime}`,
            utcLabel: `${hh}:00 UTC`,
            offset
        });
    }

    shmuFrames = frames;
    const scrubber = document.getElementById('shmu-scrubber');
    if (scrubber) {
        scrubber.max = Math.max(0, shmuFrames.length - 1);
        scrubber.value = 0;
    }
}

function loadShmuImage(url) {
    const img = document.getElementById('shmu-obl-img');
    const fallback = document.getElementById('shmu-obl-fallback');
    const titleEl = document.getElementById('shmu-fallback-title');

    img.onload = () => {
        img.classList.remove('hidden');
        fallback.classList.add('hidden');
    };
    img.onerror = () => {
        img.classList.add('hidden');
        fallback.classList.remove('hidden');
        titleEl.textContent = 'Obrázok pre túto hodinu zatiaľ nie je na SHMÚ dostupný';
    };
    img.src = url;
}

export function showShmuFrame(idx) {
    const stepInfo = document.getElementById('shmu-step-info');
    const frameLabel = document.getElementById('shmu-frame-label');
    const scrubber = document.getElementById('shmu-scrubber');

    if (shmuCustomMode) {
        const customUrl = document.getElementById('shmu-img-url').value.trim();
        if (!customUrl) {
            shmuCustomMode = false;
        } else {
            frameLabel.textContent = 'Vlastná URL snímka';
            stepInfo.textContent = 'Vlastný obrázok';
            loadShmuImage(customUrl);
            return;
        }
    }

    if (!shmuFrames.length) buildShmuSequence();
    const safeIdx = ((idx % shmuFrames.length) + shmuFrames.length) % shmuFrames.length;
    shmuIndex = safeIdx;
    scrubber.value = safeIdx;

    const f = shmuFrames[safeIdx];
    frameLabel.textContent = `SHMÚ: ${f.localLabel} (${f.utcLabel})`;
    stepInfo.textContent = `+${f.offset}h • ${f.localLabel}`;
    loadShmuImage(f.url);
}

export function startShmuPlay() {
    if (shmuCustomMode) {
        shmuCustomMode = false;
        document.getElementById('shmu-img-url').value = '';
    }
    if (!shmuFrames.length) buildShmuSequence();
    shmuPlaying = true;
    document.getElementById('shmu-icon-play').classList.add('hidden');
    document.getElementById('shmu-icon-pause').classList.remove('hidden');
    shmuTimer = setInterval(() => showShmuFrame(shmuIndex + 1), 900);
}

export function stopShmuPlay() {
    shmuPlaying = false;
    if (shmuTimer) clearInterval(shmuTimer);
    shmuTimer = null;
    document.getElementById('shmu-icon-play')?.classList.remove('hidden');
    document.getElementById('shmu-icon-pause')?.classList.add('hidden');
}

export function toggleShmuPlay() {
    if (shmuPlaying) stopShmuPlay();
    else startShmuPlay();
}

export function bindShmuControls() {
    document.getElementById('shmu-btn-play')?.addEventListener('click', toggleShmuPlay);
    document.getElementById('shmu-btn-prev')?.addEventListener('click', () => {
        stopShmuPlay(); shmuCustomMode = false; showShmuFrame(shmuIndex - 1);
    });
    document.getElementById('shmu-btn-next')?.addEventListener('click', () => {
        stopShmuPlay(); shmuCustomMode = false; showShmuFrame(shmuIndex + 1);
    });
    document.getElementById('shmu-scrubber')?.addEventListener('input', e => {
        stopShmuPlay(); shmuCustomMode = false; showShmuFrame(parseInt(e.target.value, 10));
    });
    document.getElementById('btn-shmu-load')?.addEventListener('click', () => {
        const url = document.getElementById('shmu-img-url').value.trim();
        if (!url) {
            showBanner('Zadajte priamu URL obrázka alebo použite Auto 24h.', 'info');
            return;
        }
        stopShmuPlay();
        shmuCustomMode = true;
        try { localStorage.setItem(SHMU_STORAGE_KEY, url); } catch (_) {}
        showShmuFrame(0);
    });
    document.getElementById('btn-shmu-clear')?.addEventListener('click', () => {
        stopShmuPlay();
        shmuCustomMode = false;
        document.getElementById('shmu-img-url').value = '';
        try { localStorage.removeItem(SHMU_STORAGE_KEY); } catch (_) {}
        buildShmuSequence();
        showShmuFrame(0);
    });
}
