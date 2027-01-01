import { RAD, DEG, state } from './config.js';
import { formatTimeHM } from './ui.js';
import { getMoonAltitudeDeg, getMoonPhaseInfo, MOON_HORIZON_DEG } from './moon.js';

function toJulianDate(date) {
    return date.getTime() / 86400000 + 2440587.5;
}

export function getSunPosition(date, lat, lon) {
    const jd = toJulianDate(date);
    const n = jd - 2451545.0;
    const L = (280.460 + 0.9856474 * n) % 360;
    const g = ((357.528 + 0.9856003 * n) % 360) * RAD;
    const lambda = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
    const epsilon = (23.439 - 0.0000004 * n) * RAD;

    const sinDec = Math.sin(epsilon) * Math.sin(lambda);
    const dec = Math.asin(sinDec);
    const ra = Math.atan2(Math.cos(epsilon) * Math.sin(lambda), Math.cos(lambda));

    const gmst = (280.46061837 + 360.98564736629 * n) % 360;
    const lmst = (gmst + lon) * RAD;
    let ha = lmst - ra;
    while (ha > Math.PI) ha -= 2 * Math.PI;
    while (ha < -Math.PI) ha += 2 * Math.PI;

    const latR = lat * RAD;
    const sinAlt = Math.sin(latR) * Math.sin(dec) + Math.cos(latR) * Math.cos(dec) * Math.cos(ha);
    const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
    const az = Math.atan2(
        Math.sin(ha),
        Math.cos(ha) * Math.sin(latR) - Math.tan(dec) * Math.cos(latR)
    );

    return {
        altitudeDeg: alt * DEG,
        azimuthDeg: ((az * DEG) + 180 + 360) % 360
    };
}

function findCrossing(startMs, endMs, thresholdDeg, goingDown, lat, lon) {
    const stepMs = 5 * 60 * 1000;
    let prevT = startMs;
    let prevAlt = getSunPosition(new Date(prevT), lat, lon).altitudeDeg;

    for (let t = startMs + stepMs; t <= endMs; t += stepMs) {
        const alt = getSunPosition(new Date(t), lat, lon).altitudeDeg;
        const crossed = goingDown
            ? (prevAlt >= thresholdDeg && alt < thresholdDeg)
            : (prevAlt <= thresholdDeg && alt > thresholdDeg);

        if (crossed) {
            let lo = prevT, hi = t;
            for (let k = 0; k < 10; k++) {
                const mid = (lo + hi) / 2;
                const mAlt = getSunPosition(new Date(mid), lat, lon).altitudeDeg;
                if (goingDown ? mAlt > thresholdDeg : mAlt < thresholdDeg) lo = mid;
                else hi = mid;
            }
            return new Date((lo + hi) / 2);
        }
        prevT = t;
        prevAlt = alt;
    }
    return null;
}

function bisectMoonHorizon(loMs, hiMs, rising, lat, lon) {
    let lo = loMs;
    let hi = hiMs;
    for (let k = 0; k < 10; k++) {
        const mid = (lo + hi) / 2;
        const alt = getMoonAltitudeDeg(new Date(mid), lat, lon);
        if (rising ? alt < MOON_HORIZON_DEG : alt > MOON_HORIZON_DEG) lo = mid;
        else hi = mid;
    }
    return (lo + hi) / 2;
}

function calcMoonlessSegments(startMs, endMs, lat, lon) {
    const stepMs = 5 * 60 * 1000;
    const segments = [];
    let prevT = startMs;
    let prevDark = getMoonAltitudeDeg(new Date(prevT), lat, lon) < MOON_HORIZON_DEG;
    let curStart = prevDark ? startMs : null;

    for (let t = startMs + stepMs; t <= endMs + stepMs - 1; t += stepMs) {
        const sampleT = Math.min(t, endMs);
        const isDark = getMoonAltitudeDeg(new Date(sampleT), lat, lon) < MOON_HORIZON_DEG;

        if (prevDark && !isDark) {
            const cross = bisectMoonHorizon(prevT, sampleT, true, lat, lon);
            if (curStart !== null && cross - curStart >= 60000) {
                segments.push([curStart, cross]);
            }
            curStart = null;
        } else if (!prevDark && isDark) {
            curStart = bisectMoonHorizon(prevT, sampleT, false, lat, lon);
        }

        prevT = sampleT;
        prevDark = isDark;
        if (sampleT >= endMs) break;
    }

    if (curStart !== null && endMs - curStart >= 60000) {
        segments.push([curStart, endMs]);
    }
    return segments;
}

function formatDurationHM(mins) {
    const m = Math.max(0, Math.round(mins));
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return `${h}h ${String(rem).padStart(2, '0')}m`;
}

export function updateTwilightCard() {
    const { lat, lon } = state.currentLoc;
    const now = new Date();

    const base = new Date(now);
    if (base.getHours() < 12) {
        base.setDate(base.getDate() - 1);
    }
    base.setHours(12, 0, 0, 0);

    const noon1 = base.getTime();
    const midnight = noon1 + 12 * 3600 * 1000;
    const noon2 = noon1 + 24 * 3600 * 1000;

    const sunset = findCrossing(noon1, midnight, -0.833, true, lat, lon);
    const civilEnd = findCrossing(noon1, midnight, -6, true, lat, lon);
    const nautEnd = findCrossing(noon1, midnight, -12, true, lat, lon);
    const astroDarkStart = findCrossing(noon1, midnight, -18, true, lat, lon);

    const astroDarkEnd = findCrossing(midnight, noon2, -18, false, lat, lon);
    const nautStart = findCrossing(midnight, noon2, -12, false, lat, lon);
    const sunrise = findCrossing(midnight, noon2, -0.833, false, lat, lon);

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('val-sunset', sunset ? formatTimeHM(sunset) : '--:--');
    setTxt('val-civil-end', civilEnd ? formatTimeHM(civilEnd) : '--:--');
    setTxt('val-naut-end', nautEnd ? formatTimeHM(nautEnd) : '--:--');
    setTxt('val-astro-start', astroDarkStart ? formatTimeHM(astroDarkStart) : 'Nenastáva');
    setTxt('val-astro-end', astroDarkEnd ? formatTimeHM(astroDarkEnd) : 'Nenastáva');
    setTxt('val-naut-start', nautStart ? formatTimeHM(nautStart) : '--:--');
    setTxt('val-sunrise', sunrise ? formatTimeHM(sunrise) : '--:--');

    const durEl = document.getElementById('val-dark-duration');
    if (durEl) {
        if (astroDarkStart && astroDarkEnd) {
            const mins = (astroDarkEnd - astroDarkStart) / 60000;
            durEl.textContent = formatDurationHM(mins);
        } else {
            durEl.textContent = 'Biele noci';
        }
    }

    // Okno čistej astronomickej tmy bez Mesiaca
    const moonlessEl = document.getElementById('val-moonless-window');
    if (moonlessEl) {
        if (astroDarkStart && astroDarkEnd) {
            const startMs = astroDarkStart.getTime();
            const endMs = astroDarkEnd.getTime();
            const totalMins = (endMs - startMs) / 60000;
            const segs = calcMoonlessSegments(startMs, endMs, lat, lon);
            const moonlessMins = segs.reduce((acc, [a, b]) => acc + (b - a) / 60000, 0);

            if (!segs.length || moonlessMins < 5) {
                const midMoon = getMoonPhaseInfo(new Date((startMs + endMs) / 2));
                moonlessEl.textContent = `Mesiac celú noc (${midMoon.illum}%)`;
                moonlessEl.className = midMoon.illum >= 60 ? 'text-rose-300 font-semibold' : 'text-amber-300 font-semibold';
            } else if (moonlessMins >= totalMins - 4) {
                moonlessEl.textContent = `celú noc (${formatDurationHM(totalMins)})`;
                moonlessEl.className = 'text-emerald-300 font-semibold';
            } else {
                const rangeTxt = segs
                    .map(([a, b]) => `${formatTimeHM(new Date(a))}–${formatTimeHM(new Date(b))}`)
                    .join(', ');
                moonlessEl.textContent = `${rangeTxt} (${formatDurationHM(moonlessMins)})`;
                moonlessEl.className = moonlessMins >= 180 ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold';
            }
        } else {
            moonlessEl.textContent = 'Biele noci';
            moonlessEl.className = 'text-stone-400';
        }
    }

    const sunNow = getSunPosition(now, lat, lon).altitudeDeg;
    const badgeEl = document.getElementById('twilight-badge');
    if (badgeEl) {
        if (sunNow <= -18) {
            badgeEl.textContent = 'Astro tma';
            badgeEl.className = 'text-indigo-300 font-semibold';
        } else if (sunNow <= -12) {
            badgeEl.textContent = 'Astro súmrak';
            badgeEl.className = 'text-sky-300 font-semibold';
        } else if (sunNow <= 0) {
            badgeEl.textContent = 'Súmrak';
            badgeEl.className = 'text-heartCore font-semibold';
        } else {
            badgeEl.textContent = `Deň (${sunNow.toFixed(0)}°)`;
            badgeEl.className = 'text-stone-300 font-semibold';
        }
    }
}
