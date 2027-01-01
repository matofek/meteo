import { RAD, DEG, SYNODIC_MONTH, state } from './config.js';
import { formatTimeHM, formatDateShortSK } from './ui.js';

const REF_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14, 0);
const MOON_PHOTO_URL = './assets/moon-full.jpg';
// Geocentrický prah horného okraja Mesiaca (Jean Meeus)
export const MOON_HORIZON_DEG = 0.125;

let moonImgPromise = null;

function loadMoonPhoto() {
    if (moonImgPromise) return moonImgPromise;
    moonImgPromise = new Promise(resolve => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = MOON_PHOTO_URL;
    });
    return moonImgPromise;
}

export function getMoonPhaseInfo(date) {
    const daysSince = (date.getTime() - REF_NEW_MOON_MS) / 86400000;
    const age = ((daysSince % SYNODIC_MONTH) + SYNODIC_MONTH) % SYNODIC_MONTH;
    const phase = age / SYNODIC_MONTH;
    const illum = Math.round(((1 - Math.cos(phase * 2 * Math.PI)) / 2) * 100);

    let name = 'Nov';
    if (phase < 0.03 || phase >= 0.97) name = 'Nov';
    else if (phase < 0.22) name = 'Dorastajúci kosák';
    else if (phase < 0.28) name = 'Prvá štvrť';
    else if (phase < 0.47) name = 'Dorastajúci mesiac';
    else if (phase < 0.53) name = 'Spln';
    else if (phase < 0.72) name = 'Ubúdajúci mesiac';
    else if (phase < 0.78) name = 'Posledná štvrť';
    else name = 'Ubúdajúci kosák';

    return { age, phase, illum, name };
}

export function getMoonAltitudeDeg(date, lat, lon) {
    const d = (date.getTime() / 86400000 + 2440587.5) - 2451545.0;
    const L = (218.316 + 13.176396 * d) * RAD;
    const M = (134.963 + 13.064993 * d) * RAD;
    const F = (93.272 + 13.229350 * d) * RAD;

    const lonEcl = L + 6.289 * RAD * Math.sin(M);
    const latEcl = 5.128 * RAD * Math.sin(F);
    const eps = 23.4397 * RAD;

    const ra = Math.atan2(
        Math.sin(lonEcl) * Math.cos(eps) - Math.tan(latEcl) * Math.sin(eps),
        Math.cos(lonEcl)
    );
    const dec = Math.asin(
        Math.sin(latEcl) * Math.cos(eps) + Math.cos(latEcl) * Math.sin(eps) * Math.sin(lonEcl)
    );

    const gmst = (280.46061837 + 360.98564736629 * d) % 360;
    const lmst = (gmst + lon) * RAD;
    const ha = lmst - ra;
    const latR = lat * RAD;
    const sinAlt = Math.sin(latR) * Math.sin(dec) + Math.cos(latR) * Math.cos(dec) * Math.cos(ha);
    return Math.asin(Math.max(-1, Math.min(1, sinAlt))) * DEG;
}

// Presný termín astronomického novu (Jean Meeus, Ch. 49 — presnosť ~1 minúta)
function calcMeeusNewMoon(k) {
    const T = k / 1236.85;
    const T2 = T * T;
    const T3 = T2 * T;
    const T4 = T3 * T;

    const jde = 2451550.09766
        + 29.530588861 * k
        + 0.00015437 * T2
        - 0.000000150 * T3
        + 0.00000000073 * T4;

    const E = 1 - 0.002516 * T - 0.0000074 * T2;
    const M = (2.5534 + 29.10535670 * k - 0.0000014 * T2 - 0.00000011 * T3) * RAD;
    const Mp = (201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4) * RAD;
    const F = (160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4) * RAD;
    const Om = (124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3) * RAD;

    const corr =
        -0.40720 * Math.sin(Mp)
        + 0.17241 * E * Math.sin(M)
        + 0.01608 * Math.sin(2 * Mp)
        + 0.01039 * Math.sin(2 * F)
        + 0.00739 * E * Math.sin(Mp - M)
        - 0.00514 * E * Math.sin(Mp + M)
        + 0.00208 * E * E * Math.sin(2 * M)
        - 0.00111 * Math.sin(Mp - 2 * F)
        - 0.00057 * Math.sin(Mp + 2 * F)
        + 0.00056 * E * Math.sin(2 * Mp + M)
        - 0.00042 * Math.sin(3 * Mp)
        + 0.00042 * E * Math.sin(M + 2 * F)
        + 0.00038 * E * Math.sin(M - 2 * F)
        - 0.00024 * E * Math.sin(2 * Mp - M)
        - 0.00017 * Math.sin(Om);

    const ms = (jde + corr - 2440587.5) * 86400000 - 69000;
    return new Date(ms);
}

export function getNextNewMoon(fromDate = new Date()) {
    const yearDec = fromDate.getUTCFullYear() + (fromDate.getTime() - Date.UTC(fromDate.getUTCFullYear(), 0, 1)) / (365.25 * 86400000);
    const k0 = Math.floor((yearDec - 2000) * 12.3685) - 1;
    for (let dk = 0; dk < 5; dk++) {
        const dt = calcMeeusNewMoon(k0 + dk);
        if (dt.getTime() > fromDate.getTime()) {
            const daysUntil = (dt.getTime() - fromDate.getTime()) / 86400000;
            return { date: dt, daysUntil };
        }
    }
    return null;
}

function getLocalDayKey(date) {
    return date.toLocaleDateString('en-CA', { timeZone: 'Europe/Bratislava' });
}

export function getNextMoonRiseSet(fromDate, lat, lon) {
    const startMs = fromDate.getTime();
    const endMs = startMs + 24 * 3600 * 1000;
    const stepMs = 5 * 60 * 1000;
    const todayKey = getLocalDayKey(fromDate);

    let rise = null;
    let set = null;
    let prevT = startMs;
    let prevAlt = getMoonAltitudeDeg(new Date(prevT), lat, lon);

    for (let t = startMs + stepMs; t <= endMs; t += stepMs) {
        const alt = getMoonAltitudeDeg(new Date(t), lat, lon);

        if (!rise && prevAlt <= MOON_HORIZON_DEG && alt > MOON_HORIZON_DEG) {
            let lo = prevT, hi = t;
            for (let k = 0; k < 10; k++) {
                const mid = (lo + hi) / 2;
                if (getMoonAltitudeDeg(new Date(mid), lat, lon) < MOON_HORIZON_DEG) lo = mid;
                else hi = mid;
            }
            rise = new Date((lo + hi) / 2);
        } else if (!set && prevAlt >= MOON_HORIZON_DEG && alt < MOON_HORIZON_DEG) {
            let lo = prevT, hi = t;
            for (let k = 0; k < 10; k++) {
                const mid = (lo + hi) / 2;
                if (getMoonAltitudeDeg(new Date(mid), lat, lon) > MOON_HORIZON_DEG) lo = mid;
                else hi = mid;
            }
            set = new Date((lo + hi) / 2);
        }

        if (rise && set) break;
        prevT = t;
        prevAlt = alt;
    }

    return {
        rise,
        set,
        riseNextDay: Boolean(rise && getLocalDayKey(rise) !== todayKey),
        setNextDay: Boolean(set && getLocalDayKey(set) !== todayKey)
    };
}

function ensureMoonCanvas(wrap) {
    let canvas = wrap.querySelector('canvas');
    if (canvas) return canvas;
    canvas = document.createElement('canvas');
    canvas.width = 368;
    canvas.height = 368;
    canvas.className = 'w-[184px] h-[184px] rounded-full block';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Fáza Mesiaca');
    wrap.innerHTML = '';
    wrap.appendChild(canvas);
    return canvas;
}

function drawPhaseShadow(ctx, cx, cy, r, phase, illum) {
    if (illum >= 99) return;

    const waxing = phase <= 0.5;
    const cosP = Math.cos(phase * 2 * Math.PI);
    const rx = Math.max(0.5, Math.abs(cosP) * r);
    const shadowAlpha = illum >= 90 ? 0.68 : 0.86;

    const sc = document.createElement('canvas');
    sc.width = ctx.canvas.width;
    sc.height = ctx.canvas.height;
    const sctx = sc.getContext('2d');

    sctx.beginPath();
    if (waxing) {
        // Severná pologuľa, dorastajúci: svetlo vpravo, tieň vľavo
        sctx.arc(cx, cy, r + 1, Math.PI / 2, -Math.PI / 2, false);
        sctx.ellipse(cx, cy, rx, r + 1, 0, -Math.PI / 2, Math.PI / 2, cosP < 0);
    } else {
        // Severná pologuľa, ubúdajúci: svetlo vľavo, tieň vpravo
        sctx.arc(cx, cy, r + 1, -Math.PI / 2, Math.PI / 2, false);
        sctx.ellipse(cx, cy, rx, r + 1, 0, Math.PI / 2, -Math.PI / 2, cosP < 0);
    }
    sctx.closePath();
    sctx.fillStyle = `rgba(14, 12, 13, ${shadowAlpha})`;
    sctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.filter = 'blur(4px)';
    ctx.drawImage(sc, 0, 0);
    ctx.restore();
}

async function renderMoonCanvas(canvas, phase, illum) {
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.455;

    ctx.clearRect(0, 0, size, size);

    const aura = ctx.createRadialGradient(cx, cy, r * 0.88, cx, cy, size * 0.5);
    aura.addColorStop(0, `rgba(231, 177, 143, ${0.06 + (illum / 100) * 0.14})`);
    aura.addColorStop(1, 'rgba(231, 177, 143, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    const img = await loadMoonPhoto();
    if (img) {
        ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
    } else {
        const fallback = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r);
        fallback.addColorStop(0, '#ebe0d6');
        fallback.addColorStop(0.7, '#b5a297');
        fallback.addColorStop(1, '#5e504a');
        ctx.fillStyle = fallback;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }

    const limb = ctx.createRadialGradient(cx, cy, r * 0.48, cx, cy, r);
    limb.addColorStop(0, 'rgba(0,0,0,0)');
    limb.addColorStop(1, 'rgba(12,10,11,0.45)');
    ctx.fillStyle = limb;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    drawPhaseShadow(ctx, cx, cy, r, phase, illum);

    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(231, 177, 143, 0.24)';
    ctx.lineWidth = 2;
    ctx.stroke();
}

export function updateMoonSection() {
    const now = new Date();
    const { lat, lon } = state.currentLoc;
    const { age, phase, illum, name } = getMoonPhaseInfo(now);
    const alt = getMoonAltitudeDeg(now, lat, lon);
    const rs = getNextMoonRiseSet(now, lat, lon);
    const nextNm = getNextNewMoon(now);

    const wrap = document.getElementById('moon-svg-wrap');
    if (wrap) {
        const canvas = ensureMoonCanvas(wrap);
        renderMoonCanvas(canvas, phase, illum);
    }

    const setTxt = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.textContent = v;
    };
    setTxt('val-moon-phase', name);
    setTxt('val-moon-illum', `${illum}%`);
    setTxt('val-moon-age', `Vek: ${age.toFixed(1)} d`);
    setTxt('val-moon-alt', alt >= 0 ? `Nad obzorom (${alt.toFixed(0)}°)` : `Pod obzorom (${alt.toFixed(0)}°)`);

    setTxt('val-moon-rise', rs.rise ? `${formatTimeHM(rs.rise)}${rs.riseNextDay ? ' (+1d)' : ''}` : '--:--');
    setTxt('val-moon-set', rs.set ? `${formatTimeHM(rs.set)}${rs.setNextDay ? ' (+1d)' : ''}` : '--:--');

    const nmEl = document.getElementById('val-moon-newmoon');
    if (nmEl) {
        if (nextNm) {
            const daysRounded = Math.max(0, Math.round(nextNm.daysUntil));
            const dayTag = daysRounded === 0 ? 'dnes' : `o ${daysRounded} d`;
            nmEl.textContent = `${formatDateShortSK(nextNm.date)} (${dayTag})`;
            nmEl.title = `Presný astronomický nov: ${formatDateShortSK(nextNm.date)} ${formatTimeHM(nextNm.date)} SEČ/SELČ`;
        } else {
            nmEl.textContent = '--';
        }
    }

    const impactEl = document.getElementById('val-moon-impact');
    if (impactEl) {
        if (alt < -2 || illum <= 15) {
            impactEl.textContent = 'Ideálne pre LRGB';
            impactEl.className = 'text-[10px] font-mono text-emerald-300';
        } else if (illum <= 55) {
            impactEl.textContent = 'Mierny svit';
            impactEl.className = 'text-[10px] font-mono text-amber-300';
        } else {
            impactEl.textContent = 'Radšej Hα / OIII';
            impactEl.className = 'text-[10px] font-mono text-rose-300';
        }
    }
}
