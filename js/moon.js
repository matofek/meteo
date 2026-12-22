import { RAD, DEG, SYNODIC_MONTH, state } from './config.js';

const REF_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14, 0);
const MOON_PHOTO_URL = './assets/moon-full.jpg';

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

function getMoonPhaseInfo(date) {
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

function getMoonAltitudeDeg(date, lat, lon) {
    const d = (date.getTime() / 86400000 + 2440587.5) - 2451545.0;
    const L = (218.316 + 13.176396 * d) * RAD;
    const M = (134.963 + 13.064993 * d) * RAD;
    const F = (93.272 + 13.229350 * d) * RAD;

    const lonEcl = L + 6.289 * RAD * Math.sin(M);
    const latEcl = 5.128 * RAD * Math.sin(F);
    const eps = 23.4397 * RAD;

    const ra = Math.atan2(Math.sin(lonEcl) * Math.cos(eps) - Math.tan(latEcl) * Math.sin(eps), Math.cos(lonEcl));
    const dec = Math.asin(Math.sin(latEcl) * Math.cos(eps) + Math.cos(latEcl) * Math.sin(eps) * Math.sin(lonEcl));

    const gmst = (280.46061837 + 360.98564736629 * d) % 360;
    const lmst = (gmst + lon) * RAD;
    const ha = lmst - ra;
    const latR = lat * RAD;
    const sinAlt = Math.sin(latR) * Math.sin(dec) + Math.cos(latR) * Math.cos(dec) * Math.cos(ha);
    return Math.asin(Math.max(-1, Math.min(1, sinAlt))) * DEG;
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
    // Pri 100 % splne nekreslíme žiadny tieň
    if (illum >= 99) return;

    const waxing = phase <= 0.5;
    // cosP: +1 pri nove, 0 pri štvrti, -1 pri splne
    const cosP = Math.cos(phase * 2 * Math.PI);
    const rx = Math.max(0.5, Math.abs(cosP) * r);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    // Jemnejšie zatienenie pri takmer plnom mesiaci
    const shadowAlpha = illum >= 90 ? 0.72 : 0.86;

    // Kreslíme priamo tvar neosvetlenej časti (tieň)
    const sc = document.createElement('canvas');
    sc.width = ctx.canvas.width;
    sc.height = ctx.canvas.height;
    const sctx = sc.getContext('2d');

    sctx.beginPath();
    if (waxing) {
        // Severná pologuľa, dorastajúci: tieň je vľavo, svetlo vpravo
        sctx.arc(cx, cy, r + 1, Math.PI / 2, -Math.PI / 2, false);
        // Ak cosP > 0 (kosák, <50%): elipsa sa vydúva doprava (väčší tieň)
        // Ak cosP < 0 (gibbous, >50%): elipsa sa vydúva doľava (menší tieň)
        sctx.ellipse(cx, cy, rx, r + 1, 0, -Math.PI / 2, Math.PI / 2, cosP < 0);
    } else {
        // Severná pologuľa, ubúdajúci: tieň je vpravo, svetlo vľavo
        sctx.arc(cx, cy, r + 1, -Math.PI / 2, Math.PI / 2, false);
        sctx.ellipse(cx, cy, rx, r + 1, 0, Math.PI / 2, -Math.PI / 2, cosP < 0);
    }
    sctx.closePath();
    sctx.fillStyle = `rgba(14, 12, 13, ${shadowAlpha})`;
    sctx.fill();

    // Mäkší terminátor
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

    // Subtílna aura na rovnakom 184px priemere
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
        // Fallback disk, kým nie je nahrané assets/moon-full.jpg
        const fallback = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r);
        fallback.addColorStop(0, '#ebe0d6');
        fallback.addColorStop(0.7, '#b5a297');
        fallback.addColorStop(1, '#5e504a');
        ctx.fillStyle = fallback;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }

    // Prirodzené stmavenie okraja gule (limb darkening)
    const limb = ctx.createRadialGradient(cx, cy, r * 0.48, cx, cy, r);
    limb.addColorStop(0, 'rgba(0,0,0,0)');
    limb.addColorStop(1, 'rgba(12,10,11,0.45)');
    ctx.fillStyle = limb;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    // Fázový tieň
    drawPhaseShadow(ctx, cx, cy, r, phase, illum);

    ctx.restore();

    // Jemný okrajový prstenec pre zladenie s grafom oblačnosti
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(231, 177, 143, 0.24)';
    ctx.lineWidth = 2;
    ctx.stroke();
}

    // Limb darkening (prirodzené stmavenie okraja gule)
    const limb = ctx.createRadialGradient(cx, cy, r * 0.45, cx, cy, r);
    limb.addColorStop(0, 'rgba(0,0,0,0)');
    limb.addColorStop(1, 'rgba(12,10,11,0.52)');
    ctx.fillStyle = limb;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    // Fázový tieň + jemný earthshine
    if (illum < 99) {
        drawPhaseShadow(ctx, cx, cy, r, phase);
    }

    ctx.restore();

    // Jemný okrajový prstenec pre zladenie s grafom oblačnosti
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(231, 177, 143, 0.24)';
    ctx.lineWidth = 2;
    ctx.stroke();
}

export function updateMoonSection() {
    const now = new Date();
    const { age, phase, illum, name } = getMoonPhaseInfo(now);
    const alt = getMoonAltitudeDeg(now, state.currentLoc.lat, state.currentLoc.lon);

    const wrap = document.getElementById('moon-svg-wrap');
    if (wrap) {
        const canvas = ensureMoonCanvas(wrap);
        renderMoonCanvas(canvas, phase, illum);
    }

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('val-moon-phase', name);
    setTxt('val-moon-illum', `${illum}%`);
    setTxt('val-moon-age', `Vek: ${age.toFixed(1)} d`);
    setTxt('val-moon-alt', alt >= 0 ? `Nad obzorom (${alt.toFixed(0)}°)` : `Pod obzorom (${alt.toFixed(0)}°)`);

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
