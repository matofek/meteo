import { RAD, DEG, state } from './config.js';
import { formatTimeHM } from './ui.js';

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

    // GMST v stupňoch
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
            // Bisekcia pre presnosť na sekundy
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

export function updateTwilightCard() {
    const { lat, lon } = state.currentLoc;
    const now = new Date();

    // Začneme od lokálneho poludnia príslušnej noci (ak je po polnoci pred 12:00, hľadáme noc, ktorá práve končí)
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
            const mins = Math.max(0, Math.round((astroDarkEnd - astroDarkStart) / 60000));
            const h = Math.floor(mins / 60);
            const m = mins % 60;
            durEl.textContent = `${h}h ${String(m).padStart(2, '0')}m`;
        } else {
            durEl.textContent = 'Biele noci';
        }
    }

    const sunNow = getSunPosition(now, lat, lon).altitudeDeg;
    const badgeEl = document.getElementById('twilight-badge');
    if (badgeEl) {
        if (sunNow <= -18) {
            badgeEl.textContent = 'Astro tma';
            badgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/25 border border-indigo-400/50 text-indigo-200';
        } else if (sunNow <= -12) {
            badgeEl.textContent = 'Astro súmrak';
            badgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-500/40 text-sky-300';
        } else if (sunNow <= 0) {
            badgeEl.textContent = 'Súmrak';
            badgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300';
        } else {
            badgeEl.textContent = `Deň (${sunNow.toFixed(0)}°)`;
            badgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-700/60 border border-slate-600 text-slate-300';
        }
    }
}
