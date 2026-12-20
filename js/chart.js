import { state } from './config.js';
import { getSunPosition } from './astro.js';

export function drawForecastChart() {
    const canvas = document.getElementById('forecast-canvas');
    const hourlyData = state.hourlyData;
    if (!canvas || !hourlyData || !hourlyData.time) return;

    const dpr = window.devicePixelRatio || 1;
    const cssWidth = Math.max(600, canvas.parentElement.clientWidth || 600);
    const cssHeight = 175;
    canvas.width = cssWidth * dpr;
    canvas.height = cssHeight * dpr;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const times = hourlyData.time;
    const nowMs = Date.now();
    let startIdx = 0;
    for (let i = 0; i < times.length; i++) {
        if (new Date(times[i]).getTime() >= nowMs - 1800000) {
            startIdx = i;
            break;
        }
    }

    const count = Math.min(24, times.length - startIdx);
    if (count < 2) return;

    const padL = 32, padR = 14, padT = 14, padB = 26;
    const plotW = cssWidth - padL - padR;
    const plotH = cssHeight - padT - padB;
    const stepX = plotW / (count - 1);
    const xAt = i => padL + i * stepX;
    const yAt = pct => padT + plotH - (Math.max(0, Math.min(100, pct)) / 100) * plotH;

    // 1. Zvýraznenie astronomickej tmy (Slnko <= -18°)
    for (let i = 0; i < count; i++) {
        const dt = new Date(times[startIdx + i]);
        const sunAlt = getSunPosition(dt, state.currentLoc.lat, state.currentLoc.lon).altitudeDeg;
        if (sunAlt <= -18) {
            const bx = xAt(i) - stepX / 2;
            ctx.fillStyle = 'rgba(99, 102, 241, 0.16)';
            ctx.fillRect(Math.max(padL, bx), padT, Math.min(stepX, padL + plotW - Math.max(padL, bx)), plotH);
        }
    }

    // 2. Vodorovná mriežka
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'right';
    [0, 50, 100].forEach(val => {
        const y = yAt(val);
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
        ctx.fillText(`${val}`, padL - 6, y + 3);
    });

    // 3. Stĺpce zrážok
    const precipArr = hourlyData.precipitation_probability || [];
    const barW = Math.max(4, stepX * 0.42);
    for (let i = 0; i < count; i++) {
        const p = precipArr[startIdx + i] ?? 0;
        if (p > 0) {
            const y = yAt(p);
            ctx.fillStyle = 'rgba(59, 130, 246, 0.52)';
            ctx.fillRect(xAt(i) - barW / 2, y, barW, padT + plotH - y);
        }
    }

    // 4. Celková oblačnosť
    const cloudArr = hourlyData.cloud_cover || [];
    ctx.beginPath();
    ctx.moveTo(xAt(0), yAt(0));
    for (let i = 0; i < count; i++) ctx.lineTo(xAt(i), yAt(cloudArr[startIdx + i] ?? 0));
    ctx.lineTo(xAt(count - 1), yAt(0));
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i < count; i++) {
        const x = xAt(i), y = yAt(cloudArr[startIdx + i] ?? 0);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 5. Nízka oblačnosť
    const lowArr = hourlyData.cloud_cover_low || [];
    ctx.beginPath();
    ctx.setLineDash([4, 3]);
    for (let i = 0; i < count; i++) {
        const x = xAt(i), y = yAt(lowArr[startIdx + i] ?? 0);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.setLineDash([]);

    // 6. Popisy hodín + riziko rosenia
    const tempArr = hourlyData.temperature_2m || [];
    const dewArr = hourlyData.dew_point_2m || [];
    ctx.textAlign = 'center';
    for (let i = 0; i < count; i++) {
        const idx = startIdx + i;
        const x = xAt(i);
        const tVal = tempArr[idx], dVal = dewArr[idx];
        if (typeof tVal === 'number' && typeof dVal === 'number' && (tVal - dVal) <= 2.0) {
            ctx.beginPath();
            ctx.arc(x, padT + plotH + 5, 2.5, 0, Math.PI * 2);
            ctx.fillStyle = '#f43f5e';
            ctx.fill();
        }
        if (i % 3 === 0 || i === count - 1) {
            const dt = new Date(times[idx]);
            ctx.fillStyle = '#94a3b8';
            ctx.fillText(`${String(dt.getHours()).padStart(2, '0')}:00`, x, cssHeight - 5);
        }
    }
}
