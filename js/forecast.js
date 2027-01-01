import { state } from './config.js';
import { calcAstroIndex } from './ui.js';
import { getSunPosition } from './astro.js';
import { getMoonAltitudeDeg, getMoonPhaseInfo } from './moon.js';

const SK_DAYS = ['Ne', 'Po', 'Ut', 'St', 'Št', 'Pi', 'So'];

let renderedPoints = [];
let hoverIndex = null;

function weatherCodeMeta(code) {
    if (code === 0) return { label: 'Jasno', icon: sunSvg('#e7b18f') };
    if (code === 1 || code === 2) return { label: 'Polojasno', icon: partlyCloudySvg() };
    if (code === 3) return { label: 'Zamračené', icon: cloudSvg('#a8a29e') };
    if (code === 45 || code === 48) return { label: 'Hmla', icon: fogSvg() };
    if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { label: 'Dážď', icon: rainSvg() };
    if ([71, 73, 75, 77, 85, 86].includes(code)) return { label: 'Sneh', icon: snowSvg() };
    if ([95, 96, 99].includes(code)) return { label: 'Búrka', icon: stormSvg() };
    return { label: 'Oblačno', icon: cloudSvg('#a8a29e') };
}

function sunSvg(color) {
    return `<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8"><circle cx="12" cy="12" r="4" fill="${color}" fill-opacity="0.22"/><path stroke-linecap="round" d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>`;
}
function cloudSvg(color) {
    return `<svg class="w-6 h-6" viewBox="0 0 24 24" fill="${color}" fill-opacity="0.2" stroke="${color}" stroke-width="1.7"><path stroke-linecap="round" stroke-linejoin="round" d="M6.5 19h11a4.5 4.5 0 00.9-8.9A6 6 0 006.7 8.4 4 4 0 006.5 19z"/></svg>`;
}
function partlyCloudySvg() {
    return `<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8" r="3" fill="#e7b18f" fill-opacity="0.3" stroke="#e7b18f" stroke-width="1.6"/><path d="M8 19h9.5a3.5 3.5 0 00.7-6.9A4.8 4.8 0 008.7 11a3.2 3.2 0 00-.7 8z" fill="#a8a29e" fill-opacity="0.25" stroke="#d6d3d1" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}
function fogSvg() {
    return `<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="#a8a29e" stroke-width="1.7" stroke-linecap="round"><path d="M5 10h14M3 14h18M6 18h12"/></svg>`;
}
function rainSvg() {
    return `<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none"><path d="M6.5 15h11a3.5 3.5 0 00.7-6.9A5 5 0 008 7.5 3.5 3.5 0 006.5 15z" fill="#78716c" fill-opacity="0.25" stroke="#a8a29e" stroke-width="1.6"/><path d="M8 18l-1 3m5-3l-1 3m5-3l-1 3" stroke="#7dd3fc" stroke-width="1.8" stroke-linecap="round"/></svg>`;
}
function snowSvg() {
    return `<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none"><path d="M6.5 14.5h11a3.5 3.5 0 00.7-6.9A5 5 0 008 7 3.5 3.5 0 006.5 14.5z" fill="#a8a29e" fill-opacity="0.2" stroke="#d6d3d1" stroke-width="1.6"/><circle cx="8.5" cy="18.5" r="1.1" fill="#e0f2fe"/><circle cx="12.5" cy="19.5" r="1.1" fill="#e0f2fe"/><circle cx="16" cy="18" r="1.1" fill="#e0f2fe"/></svg>`;
}
function stormSvg() {
    return `<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none"><path d="M6.5 14.5h11a3.5 3.5 0 00.7-6.9A5 5 0 008 7 3.5 3.5 0 006.5 14.5z" fill="#78716c" fill-opacity="0.3" stroke="#a8a29e" stroke-width="1.6"/><path d="M13 14l-2.5 4h2.5l-1.5 3.5L16 16.5h-2.5L15 14" stroke="#facc15" stroke-width="1.7" stroke-linejoin="round"/></svg>`;
}

function getLongRangeBtn() {
    return document.getElementById('btn-range-72h') || document.getElementById('btn-range-7d');
}

function calcNightStatsForDay(dayStr, nextDayStr) {
    const h = state.hourlyData;
    if (!h || !h.time || !h.time.length) return null;

    const { lat, lon } = state.currentLoc;
    const utcList = h.time_utc || h.time;
    const candidates = [];

    for (let i = 0; i < h.time.length; i++) {
        const ts = h.time[i];
        const datePart = ts.slice(0, 10);
        const hr = parseInt(ts.slice(11, 13), 10);
        const inOvernightWindow = (datePart === dayStr && hr >= 16) || (nextDayStr && datePart === nextDayStr && hr <= 8);
        if (!inOvernightWindow) continue;

        const dt = new Date(utcList[i]);
        const sunAlt = getSunPosition(dt, lat, lon).altitudeDeg;
        if (sunAlt > -12) continue;

        candidates.push({
            idx: i,
            hr,
            dt,
            sunAlt,
            cloud: h.cloud_cover?.[i] ?? 50,
            low: h.cloud_cover_low?.[i] ?? 20,
            temp: h.temperature_2m?.[i] ?? 10,
            dew: h.dew_point_2m?.[i] ?? (h.temperature_2m?.[i] ?? 10),
            wind: h.wind_speed_10m?.[i] ?? 2
        });
    }

    if (!candidates.length) return null;
    // Preferuj čistú astronomickú tmu (<= -18°); počas letných bielych nocí použi nautickú (<= -12°)
    const astroOnly = candidates.filter(c => c.sunAlt <= -18);
    const items = astroOnly.length >= 2 ? astroOnly : candidates;

    let sumCloud = 0;
    let sumAstro = 0;
    let bestStart = null;
    let bestLen = 0;
    let curStart = null;
    let curLen = 0;

    for (let k = 0; k < items.length; k++) {
        const it = items[k];
        sumCloud += it.cloud;
        const spread = Math.max(0, it.temp - it.dew);
        const moonAlt = getMoonAltitudeDeg(it.dt, lat, lon);
        const moonIllum = getMoonPhaseInfo(it.dt).illum;
        sumAstro += calcAstroIndex(it.cloud, it.low, spread, it.wind, {
            altDeg: moonAlt,
            illumPct: moonIllum,
            mode: state.astroMode
        });

        const isClear = it.cloud <= 25;
        const isConsecutive = k > 0 && items[k].idx === items[k - 1].idx + 1;
        if (isClear) {
            if (curLen === 0 || !isConsecutive) {
                curStart = it.hr;
                curLen = 1;
            } else {
                curLen++;
            }
            if (curLen > bestLen) {
                bestLen = curLen;
                bestStart = curStart;
            }
        } else {
            curLen = 0;
            curStart = null;
        }
    }

    let clearWindowLabel = 'bez okna';
    if (bestLen >= 2 && bestStart !== null) {
        const endHr = (bestStart + bestLen) % 24;
        clearWindowLabel = `${String(bestStart).padStart(2, '0')}–${String(endHr).padStart(2, '0')}h`;
    } else if (bestLen === 1 && bestStart !== null) {
        clearWindowLabel = `~1h (${String(bestStart).padStart(2, '0')}h)`;
    }

    return {
        avgCloud: Math.round(sumCloud / items.length),
        astroScore: Math.round(sumAstro / items.length),
        clearWindowLabel,
        hasClearWindow: bestLen >= 2
    };
}

function updateRangeButtons() {
    const b48 = document.getElementById('btn-range-48h');
    const b72 = getLongRangeBtn();
    if (b48) {
        b48.className = state.forecastRange === '48h'
            ? 'px-2.5 py-1 rounded-xl font-medium accent-chip transition'
            : 'px-2.5 py-1 rounded-xl font-medium text-stone-300 hover:text-white transition';
    }
    if (b72) {
        b72.textContent = '72 hodín (ALADIN)';
        b72.className = state.forecastRange === '72h'
            ? 'px-2.5 py-1 rounded-xl font-medium accent-chip transition'
            : 'px-2.5 py-1 rounded-xl font-medium text-stone-300 hover:text-white transition';
    }
}

export function renderDailyCards() {
    const grid = document.getElementById('daily-forecast-grid');
    const d = state.dailyData;
    if (!grid || !d || !d.time) return;

    grid.innerHTML = '';
    const count = Math.min(4, d.time.length);
    const modeTag = state.astroMode === 'nb' ? 'Hα' : 'LRGB';

    for (let i = 0; i < count; i++) {
        const dayStr = d.time[i];
        const nextDayStr = d.time[i + 1] || null;
        const dt = new Date(`${dayStr}T12:00:00`);
        const dayLabel = i === 0 ? 'Dnes' : i === 1 ? 'Zajtra' : SK_DAYS[dt.getDay()];
        const dateShort = `${dt.getDate()}.${dt.getMonth() + 1}.`;

        const meta = weatherCodeMeta(d.weather_code?.[i] ?? 3);
        const tMax = typeof d.temperature_2m_max?.[i] === 'number' ? Math.round(d.temperature_2m_max[i]) : '--';
        const tMin = typeof d.temperature_2m_min?.[i] === 'number' ? Math.round(d.temperature_2m_min[i]) : '--';
        const rainMm = typeof d.precipitation_sum?.[i] === 'number' ? d.precipitation_sum[i] : 0;
        const windMax = typeof d.wind_speed_10m_max?.[i] === 'number' ? d.wind_speed_10m_max[i].toFixed(1) : '--';
        const gustMax = typeof d.wind_gusts_10m_max?.[i] === 'number' ? d.wind_gusts_10m_max[i].toFixed(0) : null;
        const night = calcNightStatsForDay(dayStr, nextDayStr);

        let astroCls = 'bg-white/5 text-stone-400 border-white/10';
        if (night) {
            if (night.astroScore >= 75) astroCls = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
            else if (night.astroScore >= 45) astroCls = 'bg-amber-500/15 text-amber-300 border-amber-500/35';
            else astroCls = 'bg-rose-500/15 text-rose-300 border-rose-500/35';
        }

        const nightLineHtml = night
            ? `<div class="text-[10px] font-mono text-stone-300/90 flex items-center justify-between gap-1 pt-1 border-t border-white/10">
                   <span>Noc: <strong class="${night.avgCloud <= 25 ? 'text-emerald-300' : night.avgCloud <= 60 ? 'text-amber-300' : 'text-stone-300'}">${night.avgCloud}%</strong></span>
                   <span class="${night.hasClearWindow ? 'text-heartCore font-semibold' : 'text-stone-400'}">${night.clearWindowLabel}</span>
               </div>`
            : `<div class="text-[10px] font-mono text-stone-500 pt-1 border-t border-white/10 text-center">Noc mimo 72h okna</div>`;

        const isSelected = state.forecastRange === `day:${i}`;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = isSelected
            ? 'text-left p-3 rounded-2xl accent-chip transition flex flex-col justify-between gap-2'
            : 'text-left p-3 rounded-2xl bg-black/25 border border-white/10 hover:border-[#e7b18f]/35 transition flex flex-col justify-between gap-2';

        card.innerHTML = `
            <div class="flex items-center justify-between gap-1">
                <div>
                    <span class="text-xs font-bold text-white block leading-tight">${dayLabel}</span>
                    <span class="text-[10px] font-mono text-stone-400">${dateShort} • ${meta.label}</span>
                </div>
                ${meta.icon}
            </div>
            <div class="flex items-baseline justify-between font-mono">
                <span class="text-base font-bold text-heartCore">${tMax}°</span>
                <span class="text-xs text-stone-300/80">${tMin}°</span>
            </div>
            <div class="text-[10px] font-mono text-stone-400 flex items-center justify-between">
                <span class="${rainMm > 0.2 ? 'text-sky-300' : 'text-stone-500'}">${rainMm.toFixed(1)} mm</span>
                <span>${windMax}${gustMax ? `/${gustMax}` : ''} m/s</span>
            </div>
            ${nightLineHtml}
            <div class="px-1.5 py-0.5 rounded-lg border text-[10px] font-mono text-center ${astroCls}">
                ${modeTag}: ${night ? night.astroScore + '%' : '--'}
            </div>
        `;

        card.addEventListener('click', () => {
            state.forecastRange = state.forecastRange === `day:${i}` ? '48h' : `day:${i}`;
            hoverIndex = null;
            updateRangeButtons();
            renderDailyCards();
            drawMeteogram();
        });
        grid.appendChild(card);
    }
}

function getSliceRange() {
    const h = state.hourlyData;
    if (!h || !h.time || !h.time.length) return { start: 0, end: 0 };

    if (state.forecastRange.startsWith('day:')) {
        const dayIdx = parseInt(state.forecastRange.split(':')[1], 10);
        const targetDate = state.dailyData?.time?.[dayIdx];
        if (targetDate) {
            const start = h.time.findIndex(t => t.startsWith(targetDate));
            if (start >= 0) {
                let end = start;
                while (end < h.time.length && h.time[end].startsWith(targetDate)) end++;
                return { start, end: Math.min(h.time.length, Math.max(end, start + 2)) };
            }
        }
    }

    const nowMs = Date.now();
    const utcList = h.time_utc || h.time;
    let start = utcList.findIndex(t => new Date(t).getTime() >= nowMs - 1800000);
    if (start < 0) start = 0;

    if (state.forecastRange === '48h') {
        return { start, end: Math.min(h.time.length, start + 48) };
    }
    return { start, end: h.time.length };
}

function updateReadout(point) {
    const el = document.getElementById('meteogram-readout');
    if (!el) return;

    if (!point) {
        if (!renderedPoints.length) {
            el.textContent = 'Načítavam predikciu SHMÚ ALADIN...';
            return;
        }
        let minT = Infinity, maxT = -Infinity, sumRain = 0;
        renderedPoints.forEach(p => {
            if (p.temp < minT) minT = p.temp;
            if (p.temp > maxT) maxT = p.temp;
            sumRain += p.rain;
        });
        const label = state.forecastRange === '48h'
            ? 'ALADIN 48h'
            : state.forecastRange === '72h'
                ? 'ALADIN 72h (celý beh)'
                : `${renderedPoints[0].dayShort} ${renderedPoints[0].dateLabel}`;
        el.innerHTML = `<span class="text-heartCore font-semibold">${label}:</span> ` +
            `Teplota <span class="text-orange-300">${minT.toFixed(1)}°..${maxT.toFixed(1)}°C</span> • ` +
            `Úhrn zrážok <span class="text-sky-300">${sumRain.toFixed(1)} mm</span> ` +
            `<span class="text-stone-400 hidden sm:inline">• (prejdite po grafe pre detail)</span>`;
        return;
    }

    const spread = Math.max(0, point.temp - point.dew);
    const dewWarn = spread <= 2.0 ? ' <span class="text-rose-400 font-bold">ROSA!</span>' : '';
    const jetTxt = typeof point.jet === 'number' ? ` • Jet <span class="text-violet-300">${point.jet.toFixed(0)} m/s</span>` : '';
    el.innerHTML = `<span class="text-white font-semibold">${point.dayShort} ${point.dateLabel} ${point.hourLabel}</span> • ` +
        `T <span class="text-orange-300 font-semibold">${point.temp.toFixed(1)}°C</span> • ` +
        `Ros.bod <span class="text-cyan-300">${point.dew.toFixed(1)}°C</span> (Δ${spread.toFixed(1)}°)${dewWarn} • ` +
        `Obl. <span class="text-stone-200">${Math.round(point.cloud)}%</span> (nízka ${Math.round(point.cloudLow)}%) • ` +
        `Zrážky <span class="text-sky-300">${point.rain.toFixed(1)} mm</span> • ` +
        `Vietor <span class="text-emerald-300">${point.wind.toFixed(1)}/${point.gust.toFixed(0)} m/s</span>${jetTxt}`;
}

export function drawMeteogram() {
    const canvas = document.getElementById('meteogram-canvas');
    const h = state.hourlyData;
    if (!canvas || !h || !h.time) return;

    const { start, end } = getSliceRange();
    const count = end - start;
    if (count < 2) return;

    const dpr = window.devicePixelRatio || 1;
    const cssWidth = Math.max(640, canvas.parentElement.clientWidth || 640);
    const cssHeight = 230;
    canvas.width = cssWidth * dpr;
    canvas.height = cssHeight * dpr;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const padL = 38, padR = 38, padT = 26, padB = 28;
    const plotW = cssWidth - padL - padR;
    const plotH = cssHeight - padT - padB;
    const stepX = plotW / (count - 1);

    const pts = [];
    let minT = Infinity, maxT = -Infinity, maxRain = 2.0;

    for (let i = 0; i < count; i++) {
        const idx = start + i;
        const localStr = h.time[idx];
        const utcStr = h.time_utc?.[idx] || localStr;
        const dt = new Date(utcStr);
        const dayParts = localStr.slice(0, 10).split('-').map(Number);
        const localHr = parseInt(localStr.slice(11, 13), 10);
        const localDayObj = new Date(dayParts[0], dayParts[1] - 1, dayParts[2], 12, 0, 0);

        const temp = typeof h.temperature_2m?.[idx] === 'number' ? h.temperature_2m[idx] : 0;
        const dew = typeof h.dew_point_2m?.[idx] === 'number' ? h.dew_point_2m[idx] : temp;
        const rain = typeof h.precipitation?.[idx] === 'number' ? h.precipitation[idx] : 0;
        const cloud = typeof h.cloud_cover?.[idx] === 'number' ? h.cloud_cover[idx] : 0;
        const cloudLow = typeof h.cloud_cover_low?.[idx] === 'number' ? h.cloud_cover_low[idx] : 0;
        const wind = typeof h.wind_speed_10m?.[idx] === 'number' ? h.wind_speed_10m[idx] : 0;
        const gust = typeof h.wind_gusts_10m?.[idx] === 'number' ? h.wind_gusts_10m[idx] : wind;
        const jet = typeof h.jet_stream_250hPa?.[idx] === 'number' ? h.jet_stream_250hPa[idx] : null;
        const sunAlt = getSunPosition(dt, state.currentLoc.lat, state.currentLoc.lon).altitudeDeg;

        minT = Math.min(minT, temp, dew);
        maxT = Math.max(maxT, temp, dew);
        maxRain = Math.max(maxRain, rain);

        pts.push({
            x: padL + i * stepX,
            dt,
            localHr,
            temp,
            dew,
            rain,
            cloud,
            cloudLow,
            wind,
            gust,
            jet,
            sunAlt,
            dayShort: SK_DAYS[localDayObj.getDay()],
            dateLabel: `${dayParts[2]}.${dayParts[1]}.`,
            hourLabel: `${String(localHr).padStart(2, '0')}:00`
        });
    }

    const tMinAxis = Math.floor((minT - 2) / 2) * 2;
    const tMaxAxis = Math.ceil((maxT + 2) / 2) * 2;
    const tSpan = Math.max(4, tMaxAxis - tMinAxis);
    const rainAxisMax = Math.max(2, Math.ceil(maxRain * 1.25));

    const yTemp = v => padT + plotH - ((v - tMinAxis) / tSpan) * plotH;
    const yRain = v => padT + plotH - (Math.min(v, rainAxisMax) / rainAxisMax) * (plotH * 0.45);

    pts.forEach(p => {
        p.yT = yTemp(p.temp);
        p.yD = yTemp(p.dew);
    });
    renderedPoints = pts;

    for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (p.sunAlt <= 0) {
            const bx = Math.max(padL, p.x - stepX / 2);
            const bw = Math.min(stepX + 0.5, padL + plotW - bx);
            ctx.fillStyle = p.sunAlt <= -18 ? 'rgba(99, 102, 241, 0.17)' : 'rgba(30, 41, 59, 0.25)';
            ctx.fillRect(bx, padT, bw, plotH);
        }
    }

    const cloudBandH = 14;
    for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const alpha = (p.cloud / 100) * 0.58;
        if (alpha > 0.03) {
            const bx = Math.max(padL, p.x - stepX / 2);
            const bw = Math.min(stepX + 0.6, padL + plotW - bx);
            ctx.fillStyle = `rgba(148, 163, 184, ${alpha.toFixed(2)})`;
            ctx.fillRect(bx, 6, bw, cloudBandH);
        }
    }
    ctx.font = '9px "JetBrains Mono", monospace';
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'right';
    ctx.fillText('Obl.', padL - 6, 16);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.13)';
    ctx.lineWidth = 1;
    ctx.font = '10px "JetBrains Mono", monospace';
    const gridSteps = 4;
    for (let g = 0; g <= gridSteps; g++) {
        const val = tMinAxis + (tSpan * g) / gridSteps;
        const y = yTemp(val);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'right';
        ctx.fillText(`${Math.round(val)}°`, padL - 6, y + 3);
    }

    if (tMinAxis < 0 && tMaxAxis > 0) {
        const y0 = yTemp(0);
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(padL, y0);
        ctx.lineTo(padL + plotW, y0);
        ctx.stroke();
        ctx.restore();
    }

    ctx.fillStyle = '#60a5fa';
    ctx.textAlign = 'left';
    ctx.fillText(`${rainAxisMax}mm`, padL + plotW + 5, yRain(rainAxisMax) + 3);
    ctx.fillText('0mm', padL + plotW + 5, padT + plotH + 3);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    for (let i = 1; i < pts.length; i++) {
        if (pts[i].localHr === 0) {
            ctx.beginPath();
            ctx.moveTo(pts[i].x, padT);
            ctx.lineTo(pts[i].x, padT + plotH);
            ctx.stroke();
        }
    }

    const barW = Math.max(2, Math.min(12, stepX * 0.62));
    for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (p.rain > 0) {
            const y = yRain(p.rain);
            ctx.fillStyle = 'rgba(59, 130, 246, 0.72)';
            ctx.fillRect(p.x - barW / 2, y, barW, padT + plotH - y);
        }
    }

    for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        if ((a.temp - a.dew) <= 2.0 && (b.temp - b.dew) <= 2.0) {
            ctx.beginPath();
            ctx.moveTo(a.x, a.yT);
            ctx.lineTo(b.x, b.yT);
            ctx.lineTo(b.x, b.yD);
            ctx.lineTo(a.x, a.yD);
            ctx.closePath();
            ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
            ctx.fill();
        }
    }

    ctx.save();
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.yD) : ctx.lineTo(p.x, p.yD)));
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.yT) : ctx.lineTo(p.x, p.yT)));
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = '10px "JetBrains Mono", monospace';
    const stepLbl = state.forecastRange === '72h' ? 8 : state.forecastRange === '48h' ? 6 : 3;
    for (let i = 0; i < pts.length; i++) {
        if (i % stepLbl === 0 || i === pts.length - 1) {
            const hr = pts[i].localHr;
            ctx.fillStyle = hr === 0 ? '#e7b18f' : '#94a3b8';
            const txt = hr === 0 ? `${pts[i].dayShort} ${pts[i].dateLabel}` : pts[i].hourLabel;
            ctx.fillText(txt, pts[i].x, cssHeight - 7);
        }
    }

    if (hoverIndex !== null && pts[hoverIndex]) {
        const hp = pts[hoverIndex];
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hp.x, padT);
        ctx.lineTo(hp.x, padT + plotH);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(hp.x, hp.yT, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#fb923c';
        ctx.fill();
        ctx.strokeStyle = '#080b10';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(hp.x, hp.yD, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#22d3ee';
        ctx.fill();

        updateReadout(hp);
    } else {
        updateReadout(null);
    }
}

function handlePointer(clientX) {
    const canvas = document.getElementById('meteogram-canvas');
    if (!canvas || !renderedPoints.length) return;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    let best = 0, bestDist = Infinity;
    for (let i = 0; i < renderedPoints.length; i++) {
        const dist = Math.abs(renderedPoints[i].x - x);
        if (dist < bestDist) {
            bestDist = dist;
            best = i;
        }
    }
    if (hoverIndex !== best) {
        hoverIndex = best;
        drawMeteogram();
    }
}

export function initForecastControls() {
    document.getElementById('btn-range-48h')?.addEventListener('click', () => {
        state.forecastRange = '48h';
        hoverIndex = null;
        updateRangeButtons();
        renderDailyCards();
        drawMeteogram();
    });
    getLongRangeBtn()?.addEventListener('click', () => {
        state.forecastRange = '72h';
        hoverIndex = null;
        updateRangeButtons();
        renderDailyCards();
        drawMeteogram();
    });

    const canvas = document.getElementById('meteogram-canvas');
    if (canvas) {
        canvas.addEventListener('mousemove', e => handlePointer(e.clientX));
        canvas.addEventListener('mouseleave', () => {
            hoverIndex = null;
            drawMeteogram();
        });
        canvas.addEventListener('touchstart', e => {
            if (e.touches[0]) handlePointer(e.touches[0].clientX);
        }, { passive: true });
        canvas.addEventListener('touchmove', e => {
            if (e.touches[0]) handlePointer(e.touches[0].clientX);
        }, { passive: true });
    }
}

export function renderForecastModule() {
    hoverIndex = null;
    updateRangeButtons();
    renderDailyCards();
    drawMeteogram();
}
