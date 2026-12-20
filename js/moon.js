import { RAD, DEG, SYNODIC_MONTH, state } from './config.js';
import { formatTimeHM, formatDateShort } from './ui.js';
import { toDaysJ2000, getSunPosition } from './astro.js';

export function getMoonPosition(date, lat, lon) {
    const d = toDaysJ2000(date);
    const L = (218.316 + 13.176396 * d) * RAD;
    const M = (134.963 + 13.064993 * d) * RAD;
    const F = (93.272 + 13.229350 * d) * RAD;

    const eclLon = L + 6.289 * RAD * Math.sin(M);
    const eclLat = 5.128 * RAD * Math.sin(F);
    const eps = 23.4397 * RAD;

    const dec = Math.asin(Math.sin(eclLat) * Math.cos(eps) + Math.cos(eclLat) * Math.sin(eps) * Math.sin(eclLon));
    const ra = Math.atan2(Math.sin(eclLon) * Math.cos(eps) - Math.tan(eclLat) * Math.sin(eps), Math.cos(eclLon));
    const gmst = (280.16 + 360.9856235 * d) * RAD;
    const H = gmst + lon * RAD - ra;
    const phi = lat * RAD;

    const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
    return { altitudeDeg: alt * DEG, eclipticLonRad: eclLon };
}

export function getMoonPhaseInfo(date) {
    const sun = getSunPosition(date, 0, 0);
    const moon = getMoonPosition(date, 0, 0);
    let diff = (moon.eclipticLonRad - sun.eclipticLonRad) % (2 * Math.PI);
    if (diff < 0) diff += 2 * Math.PI;

    const phase = diff / (2 * Math.PI);
    const illumination = (1 - Math.cos(diff)) / 2;
    const ageDays = phase * SYNODIC_MONTH;

    let name = 'Nov';
    if (phase < 0.03 || phase >= 0.97) name = 'Nov';
    else if (phase < 0.22) name = 'Dorastajúci kosáčik';
    else if (phase < 0.28) name = 'Prvá štvrť';
    else if (phase < 0.47) name = 'Dorastajúci Mesiac';
    else if (phase < 0.53) name = 'Spln';
    else if (phase < 0.72) name = 'Ubúdajúci Mesiac';
    else if (phase < 0.78) name = 'Posledná štvrť';
    else name = 'Ubúdajúci kosáčik';

    return { phase, illumination, ageDays, name };
}

function findNextLunarPhase(fromDate, targetPhase) {
    const cur = getMoonPhaseInfo(fromDate).phase;
    let deltaPhase = targetPhase - cur;
    if (deltaPhase <= 0.002) deltaPhase += 1;

    let estMs = fromDate.getTime() + deltaPhase * SYNODIC_MONTH * 86400000;
    for (let i = 0; i < 6; i++) {
        const p = getMoonPhaseInfo(new Date(estMs)).phase;
        let err = targetPhase - p;
        if (err > 0.5) err -= 1;
        if (err < -0.5) err += 1;
        estMs += err * SYNODIC_MONTH * 86400000;
    }
    return new Date(estMs);
}

function findMoonRiseSet(date, lat, lon) {
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    const startMs = start.getTime();
    const endMs = startMs + 24 * 3600000;
    const stepMs = 10 * 60 * 1000;
    const horizonDeg = 0.133;

    let rise = null, set = null;
    let prevT = startMs;
    let prevAlt = getMoonPosition(new Date(prevT), lat, lon).altitudeDeg - horizonDeg;

    for (let t = startMs + stepMs; t <= endMs; t += stepMs) {
        const curAlt = getMoonPosition(new Date(t), lat, lon).altitudeDeg - horizonDeg;
        if (prevAlt < 0 && curAlt >= 0 && !rise) {
            rise = new Date(prevT + (-prevAlt / (curAlt - prevAlt)) * stepMs);
        } else if (prevAlt > 0 && curAlt <= 0 && !set) {
            set = new Date(prevT + (prevAlt / (prevAlt - curAlt)) * stepMs);
        }
        prevT = t;
        prevAlt = curAlt;
    }
    return { rise, set };
}

function renderMoonSVG(phase) {
    const svg = document.getElementById('moon-svg');
    if (!svg) return;
    const r = 42, cx = 50, cy = 50;
    const waxing = phase <= 0.5;
    const rx = Math.abs(Math.cos(phase * 2 * Math.PI)) * r;

    let litPath = '';
    if (phase < 0.015 || phase > 0.985) {
        litPath = '';
    } else if (Math.abs(phase - 0.5) < 0.015) {
        litPath = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#e2e8f0" />`;
    } else if (waxing) {
        const sweepTerm = phase < 0.25 ? 0 : 1;
        litPath = `<path d="M ${cx} ${cy - r} A ${r} ${r} 0 0 1 ${cx} ${cy + r} A ${rx.toFixed(2)} ${r} 0 0 ${sweepTerm} ${cx} ${cy - r} Z" fill="#e2e8f0" />`;
    } else {
        const sweepTerm = phase < 0.75 ? 0 : 1;
        litPath = `<path d="M ${cx} ${cy - r} A ${r} ${r} 0 0 0 ${cx} ${cy + r} A ${rx.toFixed(2)} ${r} 0 0 ${sweepTerm} ${cx} ${cy - r} Z" fill="#e2e8f0" />`;
    }

    svg.innerHTML = `
        <defs><clipPath id="moon-clip"><circle cx="${cx}" cy="${cy}" r="${r}" /></clipPath></defs>
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="#141c2b" stroke="#334155" stroke-width="1.5" />
        <g clip-path="url(#moon-clip)">
            ${litPath}
            <circle cx="38" cy="36" r="8" fill="#0f172a" fill-opacity="0.14" />
            <circle cx="62" cy="48" r="10" fill="#0f172a" fill-opacity="0.12" />
            <circle cx="46" cy="64" r="6" fill="#0f172a" fill-opacity="0.13" />
            <circle cx="58" cy="30" r="5" fill="#0f172a" fill-opacity="0.1" />
        </g>
    `;
}

export function updateMoonSection() {
    const now = new Date();
    const { name, lat, lon } = state.currentLoc;
    const info = getMoonPhaseInfo(now);
    const pos = getMoonPosition(now, lat, lon);
    const { rise, set } = findMoonRiseSet(now, lat, lon);

    renderMoonSVG(info.phase);
    document.getElementById('moon-subtitle').textContent = `${name} • ${lat.toFixed(2)}°N ${lon.toFixed(2)}°E`;
    document.getElementById('moon-phase-name').textContent = info.name;
    document.getElementById('moon-illum').textContent = `${Math.round(info.illumination * 100)}%`;
    document.getElementById('moon-age').textContent = info.ageDays.toFixed(1);
    document.getElementById('moon-alt').textContent = `${pos.altitudeDeg.toFixed(1)}°`;
    document.getElementById('moon-rise').textContent = rise ? formatTimeHM(rise) : 'Nevychádza';
    document.getElementById('moon-set').textContent = set ? formatTimeHM(set) : 'Nezapadá';

    const badge = document.getElementById('moon-horizon-badge');
    if (pos.altitudeDeg > 0) {
        badge.textContent = 'Nad obzorom';
        badge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300';
    } else {
        badge.textContent = 'Pod obzorom';
        badge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300';
    }

    document.getElementById('phase-date-new').textContent = formatDateShort(findNextLunarPhase(now, 0));
    document.getElementById('phase-date-first').textContent = formatDateShort(findNextLunarPhase(now, 0.25));
    document.getElementById('phase-date-full').textContent = formatDateShort(findNextLunarPhase(now, 0.5));
    document.getElementById('phase-date-last').textContent = formatDateShort(findNextLunarPhase(now, 0.75));
}
