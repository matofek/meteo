import { formatTimeHM } from './ui.js';

const STORAGE_KEY = 'astrometeo_shmu_base_url';
const DEFAULT_BASE_URL = 'https://www.shmu.sk/data/datanwp/v2/oblacnost/';

let baseUrl = DEFAULT_BASE_URL;
let frames = [];
let currentIdx = 0;
let playTimer = null;

function pad2(n) {
    return String(n).padStart(2, '0');
}

export function initShmuSavedUrl() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) baseUrl = saved;
    } catch {
        // Ignoruj ak je localStorage blokovaný
    }
    const input = document.getElementById('shmu-url-input');
    if (input) input.value = baseUrl;
}

export function buildShmuSequence() {
    frames = [];
    const now = new Date();
    // Zaokrúhlime na celú hodinu smerom nadol v UTC
    const startUtc = new Date(Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        now.getUTCHours(),
        0, 0, 0
    ));

    const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    for (let h = 0; h < 24; h++) {
        const dt = new Date(startUtc.getTime() + h * 3600000);
        const dd = pad2(dt.getUTCDate());
        const mm = pad2(dt.getUTCMonth() + 1);
        const yyyy = dt.getUTCFullYear();
        const hh = pad2(dt.getUTCHours());
        frames.push({
            dt,
            url: `${cleanBase}bigoblacnost_${dd}${mm}${yyyy}-${hh}.png`
        });
    }

    const scrubber = document.getElementById('shmu-scrubber');
    if (scrubber) {
        scrubber.max = String(Math.max(0, frames.length - 1));
        scrubber.value = '0';
    }
    currentIdx = 0;
}

export function getShmuIndex() {
    return currentIdx;
}

export function showShmuFrame(index) {
    if (!frames.length) return;
    currentIdx = Math.max(0, Math.min(frames.length - 1, index));
    const fr = frames[currentIdx];

    const img = document.getElementById('shmu-cloud-img');
    const errBox = document.getElementById('shmu-img-error');
    const lbl = document.getElementById('shmu-timestamp');
    const scrubber = document.getElementById('shmu-scrubber');

    if (scrubber) scrubber.value = String(currentIdx);
    if (lbl) {
        const dayStr = fr.dt.toLocaleDateString('sk-SK', { timeZone: 'Europe/Bratislava', day: '2-digit', month: '2-digit' });
        lbl.textContent = `SHMÚ ALADIN Oblačnosť • ${dayStr} ${formatTimeHM(fr.dt)}`;
    }

    if (img) {
        if (errBox) errBox.classList.add('hidden');
        img.classList.remove('hidden');
        img.onerror = () => {
            if (errBox) errBox.classList.remove('hidden');
        };
        img.src = fr.url;
    }
}

export function stopShmuPlay() {
    if (playTimer) {
        clearInterval(playTimer);
        playTimer = null;
    }
    const btn = document.getElementById('btn-shmu-play');
    if (btn) btn.textContent = '▶ Prehrať';
}

export function bindShmuControls() {
    document.getElementById('btn-shmu-play')?.addEventListener('click', () => {
        if (playTimer) {
            stopShmuPlay();
            return;
        }
        const btn = document.getElementById('btn-shmu-play');
        if (btn) btn.textContent = '⏸ Pauza';
        playTimer = setInterval(() => {
            showShmuFrame((currentIdx + 1) % frames.length);
        }, 700);
    });

    document.getElementById('shmu-scrubber')?.addEventListener('input', e => {
        stopShmuPlay();
        showShmuFrame(parseInt(e.target.value, 10));
    });

    document.getElementById('btn-shmu-save-url')?.addEventListener('click', () => {
        const input = document.getElementById('shmu-url-input');
        if (!input || !input.value.trim()) return;
        baseUrl = input.value.trim();
        try {
            localStorage.setItem(STORAGE_KEY, baseUrl);
        } catch {
            // ignore
        }
        buildShmuSequence();
        showShmuFrame(0);
    });
}
