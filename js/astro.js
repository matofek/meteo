import { RAD, DEG, state } from './config.js';
import { formatTimeHM } from './ui.js';

export function toDaysJ2000(date) {
    return (date.getTime() / 86400000) - 0.5 + 2440588 - 2451545;
}

export function getSunPosition(date, lat, lon) {
    const d = toDaysJ2000(date);
    const M = (357.5291 + 0.98560028 * d) * RAD;
    const C = (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) * RAD;
    const L = M + C + 102.9372 * RAD + Math.PI;
    const eps = 23.4397 * RAD;

    const dec = Math.asin(Math.sin(eps) * Math.sin(L));
    const ra = Math.atan2(Math.sin(L) * Math.cos(eps), Math.cos(L));
    const gmst = (280.16 + 360.9856235 * d) * RAD;
    const H = gmst + lon * RAD - ra;
    const phi = lat * RAD;

    const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
    return { altitudeDeg: alt * DEG, eclipticLonRad: L };
}

export function findSunCrossing(startMs, endMs, lat, lon, targetAltDeg, rising) {
    const stepMs = 10 * 60 * 1000;
    let prevT = startMs;
    let prevAlt = getSunPosition(new Date(prevT), lat, lon).altitudeDeg - targetAltDeg;

    for (let t = startMs + stepMs; t <= endMs; t += stepMs) {
        const curAlt = getSunPosition(new Date(t), lat, lon).altitudeDeg - targetAltDeg;
        const crossed = rising ? (prevAlt < 0 && curAlt >= 0) : (prevAlt > 0 && curAlt <= 0);
        if (crossed) {
            let lo = prevT, hi = t;
            for (let i = 0; i < 8; i++) {
                const mid = (lo + hi) / 2;
                const midAlt = getSunPosition(new Date(mid), lat, lon).altitudeDeg - targetAltDeg;
                if (rising ? (midAlt < 0) : (midAlt > 0)) lo = mid;
                else hi = mid;
            }
            return new Date((lo + hi) / 2);
        }
        prevT = t;
        prevAlt = curAlt;
    }
    return null;
}

export function updateTwilightCard() {
    const now = new Date();
    const { lat, lon } = state.currentLoc;
    const altDeg = getSunPosition(now, lat, lon).altitudeDeg;
    document.getElementById('sun-altitude').textContent = `${altDeg.toFixed(1)}°`;

    const badge = document.getElementById('twilight-status-badge');
    if (altDeg > 0) {
        badge.textContent = 'Deň';
        badge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300';
    } else if (altDeg > -6) {
        badge.textContent = 'Občiansky súmrak';
        badge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-orange-500/20 border border-orange-500/40 text-orange-300';
    } else if (altDeg > -12) {
        badge.textContent = 'Nautický súmrak';
        badge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-500/40 text-sky-300';
    } else if (altDeg > -18) {
        badge.textContent = 'Astro súmrak';
        badge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300';
    } else {
        badge.textContent = 'Astronomická tma';
        badge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-violet-500/25 border border-violet-400/50 text-violet-200';
    }

    const noon = new Date(now);
    if (now.getHours() < 12) noon.setDate(noon.getDate() - 1);
    noon.setHours(12, 0, 0, 0);
    const nextNoonMs = noon.getTime() + 24 * 3600000;

    const sunset = findSunCrossing(noon.getTime(), nextNoonMs, lat, lon, -0.833, false);
    const sunrise = findSunCrossing(noon.getTime(), nextNoonMs, lat, lon, -0.833, true);
    const darkStart = findSunCrossing(noon.getTime(), nextNoonMs, lat, lon, -18, false);
    const darkEnd = findSunCrossing(noon.getTime(), nextNoonMs, lat, lon, -18, true);

    document.getElementById('sun-sunset').textContent = formatTimeHM(sunset);
    document.getElementById('sun-sunrise').textContent = formatTimeHM(sunrise);

    if (darkStart && darkEnd && darkEnd > darkStart) {
        document.getElementById('astro-dark-window').textContent = `${formatTimeHM(darkStart)} – ${formatTimeHM(darkEnd)}`;
        const diffMin = Math.round((darkEnd.getTime() - darkStart.getTime()) / 60000);
        document.getElementById('astro-dark-duration').textContent = `${Math.floor(diffMin / 60)}h ${String(diffMin % 60).padStart(2, '0')}m`;
    } else {
        document.getElementById('astro-dark-window').textContent = 'Bez plnej tmy';
        document.getElementById('astro-dark-duration').textContent = 'Biele noci';
    }
}
