import { RAD, DEG, SYNODIC_MONTH, state } from './config.js';

const REF_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14, 0);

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

function renderMoonSvg(phase) {
    const r = 34;
    const cx = 44, cy = 44;
    const rx = Math.abs(Math.cos(phase * 2 * Math.PI)) * r;
    const waxing = phase <= 0.5;
    const sweepOuter = waxing ? 1 : 0;
    const gibbous = phase > 0.25 && phase < 0.75;
    const sweepInner = gibbous ? sweepOuter : (1 - sweepOuter);
    const litPath = `M ${cx} ${cy - r} A ${r} ${r} 0 0 ${sweepOuter} ${cx} ${cy + r} A ${rx.toFixed(2)} ${r} 0 0 ${sweepInner} ${cx} ${cy - r} Z`;

    return `
        <svg class="w-[88px] h-[88px] shrink-0" viewBox="0 0 88 88" aria-label="Fáza Mesiaca">
            <defs>
                <radialGradient id="moon-glow" cx="50%" cy="50%" r="50%">
                    <stop offset="55%" stop-color="#e7b18f" stop-opacity="0.22"/>
                    <stop offset="100%" stop-color="#e7b18f" stop-opacity="0"/>
                </radialGradient>
                <radialGradient id="moon-surface" cx="42%" cy="38%" r="65%">
                    <stop offset="0%" stop-color="#fff6ec"/>
                    <stop offset="52%" stop-color="#e4d4c8"/>
                    <stop offset="86%" stop-color="#b4a096"/>
                    <stop offset="100%" stop-color="#87736a"/>
                </radialGradient>
                <radialGradient id="moon-earthshine" cx="50%" cy="50%" r="60%">
                    <stop offset="0%" stop-color="#2e2929"/>
                    <stop offset="80%" stop-color="#191617"/>
                    <stop offset="100%" stop-color="#110f10"/>
                </radialGradient>
                <clipPath id="moon-clip">
                    <circle cx="${cx}" cy="${cy}" r="${r}"/>
                </clipPath>
                <filter id="terminator-blur" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="1.4"/>
                </filter>
            </defs>

            <!-- Jemná aura okolo Mesiaca -->
            <circle cx="${cx}" cy="${cy}" r="43" fill="url(#moon-glow)"/>

            <!-- Neosvetlená strana (earthshine) -->
            <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#moon-earthshine)" stroke="rgba(231,177,143,0.2)" stroke-width="0.9"/>

            <!-- Osvetlená časť s mäkkým terminátorom -->
            <g clip-path="url(#moon-clip)">
                <path d="${litPath}" fill="url(#moon-surface)" filter="url(#terminator-blur)"/>
                <!-- Jemné mesačné moria (maria) pre realistický vzhľad -->
                <g opacity="0.22" fill="#5e4c45" clip-path="url(#moon-clip)">
                    <ellipse cx="36" cy="31" rx="9" ry="7" transform="rotate(-15 36 31)"/>
                    <ellipse cx="52" cy="34" rx="7" ry="6"/>
                    <ellipse cx="48" cy="46" rx="10" ry="8" transform="rotate(18 48 46)"/>
                    <ellipse cx="32" cy="48" rx="6" ry="5"/>
                    <ellipse cx="58" cy="52" rx="5" ry="4"/>
                    <circle cx="43" cy="24" r="3.5"/>
                    <circle cx="41" cy="58" r="4"/>
                </g>
            </g>

            <!-- Jemný okrajový lesk -->
            <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,240,228,0.12)" stroke-width="1"/>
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
            impactEl.textContent = 'Ideálne pre LRGB';
            impactEl.className = 'text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200';
        } else if (illum <= 55) {
            impactEl.textContent = 'Mierny svit';
            impactEl.className = 'text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200';
        } else {
            impactEl.textContent = 'Radšej Hα / OIII';
            impactEl.className = 'text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200';
        }
    }
}
