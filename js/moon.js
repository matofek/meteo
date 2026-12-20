import { RAD, DEG, SYNODIC_MONTH, state } from './config.js';

// Referenčný nov: 6. január 2000 18:14 UTC
const REF_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14, 0);

function getMoonPhaseInfo(date) {
    const daysSince = (date.getTime() - REF_NEW_MOON_MS) / 86400000;
    const age = ((daysSince % SYNODIC_MONTH) + SYNODIC_MONTH) % SYNODIC_MONTH;
    const phase = age / SYNODIC_MONTH; // 0 = nov, 0.5 = spln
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
    // Kompaktná geocentrická poloha Mesiaca (presnosť ~1-2°, dostatočná na indikáciu nad/pod obzorom)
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

function renderMoonSvg(phase) {
    const r = 20;
    const cx = 24, cy = 24;
    const rx = Math.abs(Math.cos(phase * 2 * Math.PI)) * r;
    const waxing = phase <= 0.5;
    const litRight = waxing;
    const sweepOuter = litRight ? 1 : 0;
    const gibbous = phase > 0.25 && phase < 0.75;
    const sweepInner = gibbous ? sweepOuter : (1 - sweepOuter);

    const pathD = `M ${cx} ${cy - r} A ${r} ${r} 0 0 ${sweepOuter} ${cx} ${cy + r} A ${rx.toFixed(2)} ${r} 0 0 ${sweepInner} ${cx} ${cy - r} Z`;

    return `
        <svg class="w-12 h-12 shrink-0" viewBox="0 0 48 48">
            <circle cx="${cx}" cy="${cy}" r="${r}" fill="#0f172a" stroke="#334155" stroke-width="1.5"/>
            <path d="${pathD}" fill="#fef08a" fill-opacity="0.92"/>
        </svg>
    `;
}

export function updateMoonSection() {
    const now = new Date();
    const { age, phase, illum, name } = getMoonPhaseInfo(now);
    const alt = getMoonAltitudeDeg(now, state.currentLoc.lat, state.currentLoc.lon);

    const svgWrap = document.getElementById('moon-svg-wrap');
    if (svgWrap) svgWrap.innerHTML = renderMoonSvg(phase);

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('val-moon-phase', name);
    setTxt('val-moon-illum', `${illum}%`);
    setTxt('val-moon-age', `Vek: ${age.toFixed(1)} d`);
    setTxt('val-moon-alt', alt >= 0 ? `Nad obzorom (${alt.toFixed(0)}°)` : `Pod obzorom (${alt.toFixed(0)}°)`);

    const impactEl = document.getElementById('val-moon-impact');
    if (impactEl) {
        if (alt < -2 || illum <= 15) {
            impactEl.textContent = 'Ideálne pre LRGB / galaxie';
            impactEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300';
        } else if (illum <= 55) {
            impactEl.textContent = 'Mierny svit (OK s filtrami)';
            impactEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300';
        } else {
            impactEl.textContent = 'Silný svit – radšej Hα / OIII';
            impactEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300';
        }
    }
}
