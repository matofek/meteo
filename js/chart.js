import { state } from './config.js';
import { getSunPosition } from './astro.js';
import { calcAstroIndex } from './ui.js';

export function drawForecastChart() {
    const canvas = document.getElementById('cloud-chart');
    const h = state.hourlyData;
    if (!canvas || !h || !h.time || !h.time.length) return;

    const nowMs = Date.now();
    const utcList = h.time_utc || h.time;
    let start = utcList.findIndex(t => new Date(t).getTime() >= nowMs - 1800000);
    if (start < 0) start = 0;
    const count = Math.min(24, h.time.length - start);
    if (count < 2) return;

    const dpr = window.devicePixelRatio || 1;
    const cssWidth = Math.max(540, canvas.parentElement.clientWidth || 540);
    const cssHeight = 195;
    canvas.width = cssWidth * dpr;
    canvas.height = cssHeight * dpr;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const padL = 34, padR = 14, padT = 16, padB = 34;
    const plotW = cssWidth - padL - padR;
    const plotH = cssHeight - padT - padB;
    const stepX = plotW / (count - 1);

    const yPct = v => padT + plotH - (Math.max(0, Math.min(100, v)) / 100) * plotH;

    // 1. Pásmo noci a astronomickej tmy
    for (let i = 0; i < count; i++) {
        const idx = start + i;
        const dt = new Date(utcList[idx]);
        const sunAlt = getSunPosition(dt, state.currentLoc.lat, state.currentLoc.lon).altitudeDeg;
        if (sunAlt <= 0) {
            const x = padL + i * stepX;
            const bx = Math.max(padL, x - stepX / 2);
            const bw = Math.min(stepX + 0.5, padL + plotW - bx);
            ctx.fillStyle = sunAlt <= -18 ? 'rgba(99, 102, 241, 0.18)' : 'rgba(30, 41, 59, 0.25)';
            ctx.fillRect(bx, padT, bw, plotH);
        }
    }

    // 2. Vodorovná mriežka 0..100 %
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.font = '10px "JetBrains Mono", monospace';
    for (const pct of [0, 25, 50, 75, 100]) {
        const y = yPct(pct);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'right';
        ctx.fillText(`${pct}%`, padL - 5, y + 3);
    }

    // 3. Stĺpce nízkej oblačnosti (najkritickejšia)
    const barW = Math.max(3, Math.min(14, stepX * 0.55));
    for (let i = 0; i < count; i++) {
        const idx = start + i;
        const low = h.cloud_cover_low?.[idx] ?? 0;
        if (low > 0) {
            const x = padL + i * stepX;
            const y = yPct(low);
            ctx.fillStyle = 'rgba(244, 63, 94, 0.35)';
            ctx.fillRect(x - barW / 2, y, barW, padT + plotH - y);
        }
    }

    // 4. Krivka strednej oblačnosti
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
        const x = padL + i * stepX;
        const y = yPct(h.cloud_cover_mid?.[start + i] ?? 0);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 5. Krivka vysokej oblačnosti (cirrus)
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
        const x = padL + i * stepX;
        const y = yPct(h.cloud_cover_high?.[start + i] ?? 0);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.restore();

    // 6. Krivka celkovej oblačnosti
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
        const x = padL + i * stepX;
        const y = yPct(h.cloud_cover?.[start + i] ?? 0);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // 7. Spodný farebný prúžok Astro Indexu + popisy hodín
    const stripY = padT + plotH + 6;
    ctx.textAlign = 'center';
    for (let i = 0; i < count; i++) {
        const idx = start + i;
        const x = padL + i * stepX;
        const t = h.temperature_2m?.[idx] ?? 5;
        const dp = h.dew_point_2m?.[idx] ?? t;
        const astro = calcAstroIndex(
            h.cloud_cover?.[idx] ?? 0,
            h.cloud_cover_low?.[idx] ?? 0,
            Math.max(0, t - dp),
            h.wind_speed_10m?.[idx] ?? 0
        );

        const bx = Math.max(padL, x - stepX / 2);
        const bw = Math.min(stepX - 1, padL + plotW - bx);
        ctx.fillStyle = astro >= 75 ? '#10b981' : astro >= 45 ? '#f59e0b' : '#f43f5e';
        ctx.fillRect(bx, stripY, Math.max(2, bw), 5);

        if (i % 3 === 0 || i === count - 1) {
            const hh = h.time[idx].slice(11, 16);
            ctx.fillStyle = '#94a3b8';
            ctx.fillText(hh, x, cssHeight - 5);
        }
    }
}
