import { formatTimeHM } from './ui.js';

const STORAGE_KEY = 'astrometeo_shmu_base_url_v2';
const DEFAULT_BASE_URL = 'https://www.shmu.sk/data/datanwp/bigoblacnost/';
const SHMU_USE_UTC = false; // Ak čas v hlavičke SHMÚ PNG nesedí o 1h (2h v lete), prepni na true

let baseUrl = DEFAULT_BASE_URL;
let frames = [];
let currentIdx = 0;
let playTimer = null;

function formatPartsForShmu(date, useUtc) {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: useUtc ? 'UTC' : 'Europe/Bratislava',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        hourCycle: 'h23'
    }).formatToParts(date);

    const map = {};
    for (const p of parts) map[p.type] = p.value;
    const hh = map.hour === '24' ? '00' : map.hour;
    return {
        dd: map.day,
        mm: map.month,
        yyyy: map.year,
        hh
    };
}

export function initShmuSavedUrl() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved && saved.trim()) baseUrl = saved.trim();
    } catch {
        // Ignoruj, ak je localStorage blokovaný
    }
    const input = document.getElementById('shmu-url-input');
    if (input) input.value = baseUrl;
}

export function buildShmuSequence() {
    frames = [];
    const now = new Date();
    // Zaokrúhlenie na začiatok aktuálnej hodiny
    const startMs = Math.floor(now.getTime() / 3600000) * 3600000;
    // Cache-buster obnovovaný každých 10 minút (ako na shmu.sk)
    const cacheBucket = Math.floor(now.getTime() / 600000) * 600;

    const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    for (let h = 0; h < 24; h++) {
        const dt = new Date(startMs + h * 3600000);
        const { dd, mm, yyyy, hh } = formatPartsForShmu(dt, SHMU_USE_UTC);
        frames.push({
            dt,
            url: `${cleanBase}bigoblacnost_${dd}${mm}${yyyy}-${hh}.png?t=${cacheBucket}`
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
        const dayStr = fr.dt.toLocaleDateString('sk-SK', {
            timeZone: 'Europe/Bratislava',
            day: '2-digit',
            month: '2-digit'
        });
        lbl.textContent = `SHMÚ ALADIN Oblačnosť • ${dayStr} ${formatTimeHM(fr.dt)}`;
    }

    if (img) {
        img.onload = () => {
            if (errBox) errBox.classList.add('hidden');
            img.classList.remove('hidden');
        };
        img.onerror = () => {
            img.classList.add('hidden');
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
            // Ignoruj
        }
        buildShmuSequence();
        showShmuFrame(0);
    });
}
