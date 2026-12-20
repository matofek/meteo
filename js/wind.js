import { state } from './config.js';
import { formatTimeHM } from './ui.js';

const CARDINALS = ['S', 'SV', 'V', 'JV', 'J', 'JZ', 'Z', 'SZ'];
const GRID_LATS = [46.8, 47.6, 48.4, 49.2, 50.0, 50.8];
const GRID_LONS = [16.0, 17.1, 18.2, 19.3, 20.4, 21.5, 22.6, 23.7];

export function degToCardinal(deg) {
    const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
    return CARDINALS[idx];
}

function speedDirToUV(speed, dirDeg) {
    const rad = dirDeg * Math.PI / 180;
    return { u: -speed * Math.sin(rad), v: -speed * Math.cos(rad) };
}

function speedToRGBA(speed, alpha = 0.36) {
    const stops = [
        { s: 0,  r: 37,  g: 99,  b: 235 },
        { s: 3,  r: 14,  g: 165, b: 233 },
        { s: 6,  r: 16,  g: 185, b: 129 },
        { s: 10, r: 234, g: 179, b: 8   },
        { s: 15, r: 249, g: 115, b: 22  },
        { s: 22, r: 239, g: 68,  b: 68  }
    ];
    const clamped = Math.max(0, Math.min(22, speed));
    let lo = stops[0], hi = stops[stops.length - 1];
    for (let i = 0; i < stops.length - 1; i++) {
        if (clamped >= stops[i].s && clamped <= stops[i + 1].s) {
            lo = stops[i];
            hi = stops[i + 1];
            break;
        }
    }
    const t = hi.s === lo.s ? 0 : (clamped - lo.s) / (hi.s - lo.s);
    return [
        Math.round(lo.r + (hi.r - lo.r) * t),
        Math.round(lo.g + (hi.g - lo.g) * t),
        Math.round(lo.b + (hi.b - lo.b) * t),
        Math.round(alpha * 255)
    ];
}

export const WindModule = (() => {
    let mapRef = null;
    let active = false;
    let animateParticles = true;
    let rafId = null;
    let gridReady = false;
    let gridLoading = false;
    let gridU = null;
    let gridV = null;
    let particles = [];
    let width = 0;
    let height = 0;
    let clickPopup = null;

    function sampleWind(lat, lon) {
        if (gridReady && gridU && gridV) {
            const latMin = GRID_LATS[0], latMax = GRID_LATS[GRID_LATS.length - 1];
            const lonMin = GRID_LONS[0], lonMax = GRID_LONS[GRID_LONS.length - 1];
            const cLat = Math.max(latMin, Math.min(latMax, lat));
            const cLon = Math.max(lonMin, Math.min(lonMax, lon));

            const fy = ((cLat - latMin) / (latMax - latMin)) * (GRID_LATS.length - 1);
            const fx = ((cLon - lonMin) / (lonMax - lonMin)) * (GRID_LONS.length - 1);
            const y0 = Math.floor(fy), y1 = Math.min(GRID_LATS.length - 1, y0 + 1);
            const x0 = Math.floor(fx), x1 = Math.min(GRID_LONS.length - 1, x0 + 1);
            const dy = fy - y0, dx = fx - x0;

            const u = (1 - dy) * ((1 - dx) * gridU[y0][x0] + dx * gridU[y0][x1]) + dy * ((1 - dx) * gridU[y1][x0] + dx * gridU[y1][x1]);
            const v = (1 - dy) * ((1 - dx) * gridV[y0][x0] + dx * gridV[y0][x1]) + dy * ((1 - dx) * gridV[y1][x0] + dx * gridV[y1][x1]);
            const speed = Math.hypot(u, v);
            const dirDeg = (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360;
            return { u, v, speed, dirDeg };
        }

        const fallbackSpd = typeof state.latestCurrentWeather?.wind_speed_10m === 'number' ? state.latestCurrentWeather.wind_speed_10m : 2.5;
        const fallbackDir = typeof state.latestCurrentWeather?.wind_direction_10m === 'number' ? state.latestCurrentWeather.wind_direction_10m : 270;
        const { u, v } = speedDirToUV(fallbackSpd, fallbackDir);
        return { u, v, speed: fallbackSpd, dirDeg: fallbackDir };
    }

    async function fetchGrid(force = false) {
        if (gridLoading || (gridReady && !force)) return;
        gridLoading = true;
        const statusEl = document.getElementById('wind-grid-status');
        if (statusEl) statusEl.textContent = 'Načítavam veterné pole...';

        const lats = [], lons = [];
        for (const la of GRID_LATS) {
            for (const lo of GRID_LONS) {
                lats.push(la.toFixed(2));
                lons.push(lo.toFixed(2));
            }
        }

        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats.join(',')}&longitude=${lons.join(',')}&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms`;

        try {
            const res = await fetch(url);
            if (!res.ok) throw new Error('Wind grid HTTP ' + res.status);
            const data = await res.json();
            const list = Array.isArray(data) ? data : [data];

            const uArr = [], vArr = [];
            let idx = 0;
            for (let r = 0; r < GRID_LATS.length; r++) {
                uArr[r] = [];
                vArr[r] = [];
                for (let c = 0; c < GRID_LONS.length; c++) {
                    const item = list[idx++]?.current || {};
                    const spd = typeof item.wind_speed_10m === 'number' ? item.wind_speed_10m : 0;
                    const dir = typeof item.wind_direction_10m === 'number' ? item.wind_direction_10m : 0;
                    const { u, v } = speedDirToUV(spd, dir);
                    uArr[r][c] = u;
                    vArr[r][c] = v;
                }
            }
            gridU = uArr;
            gridV = vArr;
            gridReady = true;
            if (statusEl) statusEl.textContent = `Prízemný vietor (10 m) • ${formatTimeHM(new Date())}`;
            if (active) {
                drawHeatmap();
                spawnParticles();
            }
        } catch (err) {
            console.error('Chyba načítania veterného poľa:', err);
            if (statusEl) statusEl.textContent = 'Vietor 10 m (lokálny odhad)';
            if (active) {
                drawHeatmap();
                spawnParticles();
            }
        } finally {
            gridLoading = false;
        }
    }

    function resizeCanvases() {
        const heat = document.getElementById('wind-heat-canvas');
        const part = document.getElementById('wind-particle-canvas');
        if (!heat || !part || !mapRef) return;
        const size = mapRef.getSize();
        width = Math.max(1, size.x);
        height = Math.max(1, size.y);
        heat.width = width;
        heat.height = height;
        part.width = width;
        part.height = height;
    }

    function drawHeatmap() {
        const heat = document.getElementById('wind-heat-canvas');
        if (!heat || !mapRef || !active || width < 2 || height < 2) return;
        const ctx = heat.getContext('2d');
        ctx.clearRect(0, 0, width, height);

        const step = 8;
        const sw = Math.ceil(width / step);
        const sh = Math.ceil(height / step);
        const off = document.createElement('canvas');
        off.width = sw;
        off.height = sh;
        const octx = off.getContext('2d');
        const img = octx.createImageData(sw, sh);
        const buf = img.data;

        for (let py = 0; py < sh; py++) {
            const cy = py * step + step * 0.5;
            for (let px = 0; px < sw; px++) {
                const cx = px * step + step * 0.5;
                const ll = mapRef.containerPointToLatLng([cx, cy]);
                const { speed } = sampleWind(ll.lat, ll.lng);
                const [r, g, b, a] = speedToRGBA(speed, 0.36);
                const i = (py * sw + px) * 4;
                buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = a;
            }
        }
        octx.putImageData(img, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(off, 0, 0, width, height);
    }

    function createParticle() {
        return {
            x: Math.random() * width,
            y: Math.random() * height,
            age: Math.floor(Math.random() * 65),
            maxAge: 55 + Math.floor(Math.random() * 45)
        };
    }

    function spawnParticles() {
        const count = Math.min(260, Math.max(110, Math.floor((width * height) / 1400)));
        particles = Array.from({ length: count }, createParticle);
        const part = document.getElementById('wind-particle-canvas');
        if (part) part.getContext('2d').clearRect(0, 0, width, height);
    }

    function stepParticles() {
        if (!active || !animateParticles || !mapRef) {
            rafId = null;
            return;
        }
        const part = document.getElementById('wind-particle-canvas');
        if (!part) return;
        const ctx = part.getContext('2d');

        ctx.globalCompositeOperation = 'destination-in';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.89)';
        ctx.fillRect(0, 0, width, height);
        ctx.globalCompositeOperation = 'source-over';

        ctx.lineWidth = 1.45;
        ctx.lineCap = 'round';
        const zoomScale = 0.28 + Math.max(0, (mapRef.getZoom() - 5) * 0.05);

        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            if (p.age > p.maxAge || p.x < 0 || p.x > width || p.y < 0 || p.y > height) {
                particles[i] = createParticle();
                particles[i].age = 0;
                continue;
            }
            const ll = mapRef.containerPointToLatLng([p.x, p.y]);
            const { u, v, speed } = sampleWind(ll.lat, ll.lng);
            const nx = p.x + u * zoomScale;
            const ny = p.y - v * zoomScale;

            const alpha = Math.min(0.92, 0.35 + speed / 14);
            ctx.strokeStyle = speed >= 12 ? `rgba(254, 240, 138, ${alpha})` : `rgba(224, 242, 254, ${alpha})`;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(nx, ny);
            ctx.stroke();

            p.x = nx; p.y = ny; p.age++;
        }
        rafId = requestAnimationFrame(stepParticles);
    }

    function startLoop() {
        if (rafId) cancelAnimationFrame(rafId);
        if (active && animateParticles) rafId = requestAnimationFrame(stepParticles);
    }

    function stopLoop() {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = null;
    }

    function updateHudFromCurrent(c) {
        if (!c) return;
        const spd = typeof c.wind_speed_10m === 'number' ? c.wind_speed_10m : 0;
        const dir = typeof c.wind_direction_10m === 'number' ? c.wind_direction_10m : 0;
        const gust = typeof c.wind_gusts_10m === 'number' ? c.wind_gusts_10m : spd;
        const card = degToCardinal(dir);
        const flowRot = Math.round((dir + 180) % 360);

        const arrowEl = document.getElementById('wind-hud-arrow');
        if (arrowEl) arrowEl.style.transform = `rotate(${flowRot}deg)`;
        const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        setTxt('wind-hud-speed', `${spd.toFixed(1)} m/s`);
        setTxt('wind-hud-kmh', `(${Math.round(spd * 3.6)} km/h)`);
        setTxt('wind-hud-dir', `${card} (${Math.round(dir)}°)`);
        setTxt('wind-hud-gust', `Nárazy ${gust.toFixed(1)}`);

        const mountEl = document.getElementById('wind-hud-mount');
        if (mountEl) {
            if (gust <= 4) {
                mountEl.textContent = 'Montáž: Výborné bezvetrie • klik na mapu';
                mountEl.className = 'text-[10px] text-emerald-300 mt-1 pt-1 border-t border-slateborder/80';
            } else if (gust <= 8) {
                mountEl.textContent = 'Montáž: Mierny vánok (OK pre kratšie ohniská)';
                mountEl.className = 'text-[10px] text-amber-300 mt-1 pt-1 border-t border-slateborder/80';
            } else {
                mountEl.textContent = 'Montáž: Silný vietor – riziko roztrasenia';
                mountEl.className = 'text-[10px] text-rose-300 mt-1 pt-1 border-t border-slateborder/80';
            }
        }
    }

    function show() {
        active = true;
        document.getElementById('wind-heat-canvas')?.classList.remove('hidden');
        document.getElementById('wind-particle-canvas')?.classList.remove('hidden');
        document.getElementById('wind-hud-overlay')?.classList.remove('hidden');
        document.getElementById('radar-controls-bar')?.classList.add('hidden');
        document.getElementById('wind-controls-bar')?.classList.remove('hidden');
        document.getElementById('radar-timestamp').textContent = 'Vietor (10 m) • Smer & sila prúdenia';

        resizeCanvases();
        updateHudFromCurrent(state.latestCurrentWeather);
        if (!gridReady) fetchGrid(false);
        drawHeatmap();
        spawnParticles();
        startLoop();
    }

    function hide() {
        active = false;
        stopLoop();
        document.getElementById('wind-heat-canvas')?.classList.add('hidden');
        document.getElementById('wind-particle-canvas')?.classList.add('hidden');
        document.getElementById('wind-hud-overlay')?.classList.add('hidden');
        document.getElementById('wind-controls-bar')?.classList.add('hidden');
        document.getElementById('radar-controls-bar')?.classList.remove('hidden');
        if (clickPopup && mapRef) {
            mapRef.closePopup(clickPopup);
            clickPopup = null;
        }
    }

    function toggleParticles() {
        animateParticles = !animateParticles;
        const btn = document.getElementById('btn-wind-anim');
        if (btn) {
            btn.textContent = animateParticles ? 'Častice: Zap' : 'Častice: Vyp';
            btn.className = animateParticles
                ? 'px-2.5 py-1 rounded-lg bg-sky-500/20 border border-sky-500/40 text-sky-300 text-xs font-medium hover:bg-sky-500/30 transition'
                : 'px-2.5 py-1 rounded-lg bg-slatecard border border-slateborder text-slate-400 text-xs font-medium hover:text-white transition';
        }
        if (animateParticles && active) {
            spawnParticles();
            startLoop();
        } else {
            stopLoop();
            const part = document.getElementById('wind-particle-canvas');
            if (part) part.getContext('2d').clearRect(0, 0, width, height);
        }
    }

    function init(leafletMap) {
        mapRef = leafletMap;
        if (!mapRef) return;

        mapRef.on('movestart zoomstart', () => {
            if (!active) return;
            stopLoop();
            const part = document.getElementById('wind-particle-canvas');
            if (part) part.getContext('2d').clearRect(0, 0, width, height);
        });

        mapRef.on('moveend zoomend', () => {
            if (!active) return;
            resizeCanvases();
            drawHeatmap();
            spawnParticles();
            startLoop();
        });

        mapRef.on('click', e => {
            if (!active) return;
            const { speed, dirDeg } = sampleWind(e.latlng.lat, e.latlng.lng);
            const card = degToCardinal(dirDeg);
            const flowRot = Math.round((dirDeg + 180) % 360);
            const html = `
                <div style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #0f172a; line-height: 1.4;">
                    <strong>Vietor (10 m)</strong><br>
                    ${speed.toFixed(1)} m/s (${Math.round(speed * 3.6)} km/h)<br>
                    Smer: <strong>${card} ${Math.round(dirDeg)}°</strong>
                    <span style="display:inline-block; transform: rotate(${flowRot}deg); margin-left: 4px;">▲</span>
                </div>
            `;
            clickPopup = L.popup({ closeButton: true, offset: [0, -4] })
                .setLatLng(e.latlng)
                .setContent(html)
                .openOn(mapRef);
        });

        document.getElementById('btn-wind-anim')?.addEventListener('click', toggleParticles);
    }

    function handleResize() {
        if (!active) return;
        resizeCanvases();
        drawHeatmap();
        spawnParticles();
    }

    return { init, show, hide, fetchGrid, handleResize, updateHudFromCurrent };
})();
