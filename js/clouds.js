import { ALADIN_CLOUDS_URL, state } from './config.js';
import { formatTimeHM } from './ui.js';
import { getSunPosition } from './astro.js';

const SK_DAYS = ['Ne', 'Po', 'Ut', 'St', 'Št', 'Pi', 'So'];

const MODE_META = {
    total: { id: 0, label: 'Celková oblačnosť', gradient: 'linear-gradient(90deg, rgba(100,116,139,0.15) 0%, rgba(148,163,184,0.6) 40%, rgba(226,232,240,0.88) 75%, rgba(248,250,252,0.98) 100%)' },
    low:   { id: 1, label: 'Nízka (inverzia / hmla)', gradient: 'linear-gradient(90deg, rgba(244,63,94,0.15) 0%, rgba(244,63,94,0.65) 45%, rgba(251,113,133,0.88) 80%, rgba(255,228,230,0.98) 100%)' },
    mid:   { id: 2, label: 'Stredná (2 – 6 km)', gradient: 'linear-gradient(90deg, rgba(245,158,11,0.15) 0%, rgba(245,158,11,0.65) 45%, rgba(252,211,77,0.88) 80%, rgba(254,243,199,0.98) 100%)' },
    high:  { id: 3, label: 'Vysoká (cirrus odhad)', gradient: 'linear-gradient(90deg, rgba(14,165,233,0.12) 0%, rgba(56,189,248,0.6) 45%, rgba(125,211,252,0.85) 80%, rgba(224,242,254,0.96) 100%)' }
};

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_screenUv;
void main() {
    gl_Position = vec4(a_pos, 0.0, 1.0);
    v_screenUv = vec2((a_pos.x + 1.0) * 0.5, (1.0 - a_pos.y) * 0.5);
}
`;

const FRAG_SRC = `
precision highp float;

uniform sampler2D u_atlas;
uniform vec4 u_viewMerc;   // (mx_west, my_north, mx_east, my_south)
uniform vec4 u_atlasMerc;  // (mx_west, my_north, mx_east, my_south)
uniform vec2 u_gridDims;   // (cols, rows)
uniform vec2 u_tileSize;   // (tile_w, tile_h)
uniform float u_frame0;
uniform float u_frame1;
uniform float u_frac;
uniform float u_opacity;
uniform int u_mode;        // 0=total, 1=low, 2=mid, 3=high

varying vec2 v_screenUv;

vec4 sampleTileSmooth(float frameIdx, vec2 uv) {
    vec2 halfTex = 0.5 / u_tileSize;
    vec2 cuv = clamp(uv, halfTex, 1.0 - halfTex);

    // Quilez cubic smoothstep bilinear warp: organické prechody bez hranatých diamantov
    vec2 p = cuv * u_tileSize - 0.5;
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec2 suv = (i + f + 0.5) / u_tileSize;

    float col = mod(frameIdx, u_gridDims.x);
    float row = floor(frameIdx / u_gridDims.x);
    vec2 atlasUv = (vec2(col, row) + suv) / u_gridDims;
    return texture2D(u_atlas, atlasUv);
}

void main() {
    float mx = mix(u_viewMerc.x, u_viewMerc.z, v_screenUv.x);
    float my = mix(u_viewMerc.y, u_viewMerc.w, v_screenUv.y);

    vec2 uv = vec2(
        (mx - u_atlasMerc.x) / (u_atlasMerc.z - u_atlasMerc.x),
        (my - u_atlasMerc.y) / (u_atlasMerc.w - u_atlasMerc.y)
    );

    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        discard;
    }

    vec4 s0 = sampleTileSmooth(u_frame0, uv);
    vec4 s1 = sampleTileSmooth(u_frame1, uv);
    vec4 s = mix(s0, s1, u_frac);

    float mask = smoothstep(0.12, 0.88, s.a);
    if (mask < 0.01) discard;

    // R=low, G=mid, B=total
    float v = s.b;
    if (u_mode == 1) {
        v = s.r;
    } else if (u_mode == 2) {
        v = s.g;
    } else if (u_mode == 3) {
        v = max(0.0, s.b - max(s.r, s.g));
    }

    float cloudAlpha = smoothstep(0.05, 0.22, v) * mix(0.28, 0.88, smoothstep(0.15, 0.96, v));
    float finalAlpha = cloudAlpha * mask * u_opacity;
    if (finalAlpha < 0.01) discard;

    vec3 col;
    if (u_mode == 1) {
        vec3 c1 = vec3(0.88, 0.22, 0.40);
        vec3 c2 = vec3(0.98, 0.45, 0.54);
        vec3 c3 = vec3(1.00, 0.86, 0.90);
        col = v < 0.6
            ? mix(c1, c2, smoothstep(0.1, 0.6, v))
            : mix(c2, c3, smoothstep(0.6, 1.0, v));
    } else if (u_mode == 2) {
        vec3 c1 = vec3(0.85, 0.52, 0.06);
        vec3 c2 = vec3(0.98, 0.78, 0.28);
        vec3 c3 = vec3(1.00, 0.94, 0.78);
        col = v < 0.6
            ? mix(c1, c2, smoothstep(0.1, 0.6, v))
            : mix(c2, c3, smoothstep(0.6, 1.0, v));
    } else if (u_mode == 3) {
        vec3 c1 = vec3(0.06, 0.58, 0.86);
        vec3 c2 = vec3(0.35, 0.78, 0.98);
        vec3 c3 = vec3(0.85, 0.95, 1.00);
        col = v < 0.55
            ? mix(c1, c2, smoothstep(0.08, 0.55, v))
            : mix(c2, c3, smoothstep(0.55, 1.0, v));
    } else {
        vec3 c1 = vec3(0.45, 0.56, 0.70);
        vec3 c2 = vec3(0.76, 0.83, 0.90);
        vec3 c3 = vec3(0.96, 0.98, 1.00);
        col = v < 0.55
            ? mix(c1, c2, smoothstep(0.08, 0.55, v))
            : mix(c2, c3, smoothstep(0.55, 1.0, v));
    }

    gl_FragColor = vec4(col, finalAlpha);
}
`;

function lonToMx(lon) {
    return (lon + 180.0) / 360.0;
}

function latToMy(lat) {
    const rad = Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI / 180.0;
    return (1.0 - Math.log(Math.tan(rad) + 1.0 / Math.cos(rad)) / Math.PI) / 2.0;
}

export const CloudsModule = (() => {
    let mapRef = null;
    let canvas = null;
    let gl = null;
    let program = null;
    let texture = null;
    let uniforms = {};

    let active = false;
    let ready = false;
    let loading = false;
    let loadedRunId = null;

    let atlasMeta = null;
    let timesUtc = [];
    let mode = 'total';
    let opacity = 0.82;
    let frameFloat = 0;

    let playing = false;
    let playRafId = null;
    let lastTickMs = 0;
    let clickPopup = null;

    let cpuPixels = null;
    let cpuW = 0;
    let cpuH = 0;

    function compileShader(type, src) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
            console.error('WebGL shader chyba:', gl.getShaderInfoLog(sh));
            gl.deleteShader(sh);
            return null;
        }
        return sh;
    }

    function initWebGL() {
        canvas = document.createElement('canvas');
        canvas.id = 'cloud-webgl-canvas';
        canvas.className = 'leaflet-zoom-animated';
        canvas.style.position = 'absolute';
        canvas.style.top = '0';
        canvas.style.left = '0';
        canvas.style.pointerEvents = 'none';
        canvas.style.display = 'none';

        mapRef.getPanes().overlayPane.appendChild(canvas);

        gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: false }) ||
             canvas.getContext('experimental-webgl', { alpha: true, antialias: false, premultipliedAlpha: false });
        if (!gl) {
            console.error('Prehliadač nepodporuje WebGL.');
            return false;
        }

        const vs = compileShader(gl.VERTEX_SHADER, VERT_SRC);
        const fs = compileShader(gl.FRAGMENT_SHADER, FRAG_SRC);
        if (!vs || !fs) return false;

        program = gl.createProgram();
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            console.error('WebGL link chyba:', gl.getProgramInfoLog(program));
            return false;
        }

        gl.useProgram(program);

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
            -1, -1,
             1, -1,
            -1,  1,
             1,  1
        ]), gl.STATIC_DRAW);

        const aPos = gl.getAttribLocation(program, 'a_pos');
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

        uniforms = {
            u_atlas:     gl.getUniformLocation(program, 'u_atlas'),
            u_viewMerc:  gl.getUniformLocation(program, 'u_viewMerc'),
            u_atlasMerc: gl.getUniformLocation(program, 'u_atlasMerc'),
            u_gridDims:  gl.getUniformLocation(program, 'u_gridDims'),
            u_tileSize:  gl.getUniformLocation(program, 'u_tileSize'),
            u_frame0:    gl.getUniformLocation(program, 'u_frame0'),
            u_frame1:    gl.getUniformLocation(program, 'u_frame1'),
            u_frac:      gl.getUniformLocation(program, 'u_frac'),
            u_opacity:   gl.getUniformLocation(program, 'u_opacity'),
            u_mode:      gl.getUniformLocation(program, 'u_mode')
        };

        texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        return true;
    }

    function setStatus(text, isWarn = false) {
        const el = document.getElementById('clouds-status');
        if (!el) return;
        el.textContent = text;
        el.className = isWarn
            ? 'text-[11px] font-mono text-amber-300'
            : 'text-[11px] font-mono text-slate-400';
    }

    function updateLegendStyle() {
        const bar = document.getElementById('clouds-legend-bar');
        if (bar && MODE_META[mode]) {
            bar.style.background = MODE_META[mode].gradient;
        }
        document.querySelectorAll('.cloud-mode-btn').forEach(btn => {
            const isAct = btn.dataset.cloudMode === mode;
            btn.className = isAct
                ? 'cloud-mode-btn px-2 py-1 rounded-lg text-[11px] font-medium bg-sky-500/20 border border-sky-400/50 text-sky-200 transition'
                : 'cloud-mode-btn px-2 py-1 rounded-lg text-[11px] font-medium bg-obsidian/70 border border-slateborder text-slate-400 hover:text-white transition';
        });
    }

    function findInitialFrameIndex() {
        if (!timesUtc.length) return 0;
        const nowMs = Date.now();
        let best = 0, minDiff = Infinity;
        for (let i = 0; i < timesUtc.length; i++) {
            const d = Math.abs(new Date(timesUtc[i]).getTime() - nowMs);
            if (d < minDiff) {
                minDiff = d;
                best = i;
            }
        }
        return Math.min(best, (atlasMeta?.frames || timesUtc.length) - 1);
    }

    function getInterpolatedDate(fFloat) {
        if (!timesUtc.length) return new Date();
        const maxIdx = Math.min(timesUtc.length - 1, (atlasMeta?.frames || timesUtc.length) - 1);
        const f0 = Math.max(0, Math.min(maxIdx, Math.floor(fFloat)));
        const f1 = Math.min(maxIdx, f0 + 1);
        const frac = Math.max(0, Math.min(1, fFloat - f0));
        const t0 = new Date(timesUtc[f0]).getTime();
        const t1 = new Date(timesUtc[f1]).getTime();
        return new Date(t0 + (t1 - t0) * frac);
    }

    function sampleCpuCloudAt(lat, lon, fFloat) {
        if (!cpuPixels || !atlasMeta) return null;
        const m = atlasMeta.bounds_mercator;
        const mx = lonToMx(lon);
        const my = latToMy(lat);
        const u = (mx - m.west) / (m.east - m.west);
        const v = (my - m.north) / (m.south - m.north);
        if (u < 0 || u > 1 || v < 0 || v > 1) return null;

        const maxIdx = Math.max(0, atlasMeta.frames - 1);
        const f0 = Math.max(0, Math.min(maxIdx, Math.floor(fFloat)));
        const f1 = Math.min(maxIdx, f0 + 1);
        const frac = Math.max(0, Math.min(1, fFloat - f0));

        const readFrame = fIdx => {
            const col = fIdx % atlasMeta.cols;
            const row = Math.floor(fIdx / atlasMeta.cols);
            const px = Math.min(atlasMeta.tile_w - 1, Math.max(0, Math.round(u * (atlasMeta.tile_w - 1))));
            const py = Math.min(atlasMeta.tile_h - 1, Math.max(0, Math.round(v * (atlasMeta.tile_h - 1))));
            const ax = col * atlasMeta.tile_w + px;
            const ay = row * atlasMeta.tile_h + py;
            const off = (ay * cpuW + ax) * 4;
            return {
                r: cpuPixels[off] / 255,
                g: cpuPixels[off + 1] / 255,
                b: cpuPixels[off + 2] / 255,
                a: cpuPixels[off + 3] / 255
            };
        };

        const p0 = readFrame(f0);
        const p1 = readFrame(f1);
        const a = p0.a * (1 - frac) + p1.a * frac;
        if (a < 0.5) return null;

        const low = Math.round((p0.r * (1 - frac) + p1.r * frac) * 100);
        const mid = Math.round((p0.g * (1 - frac) + p1.g * frac) * 100);
        const total = Math.round((p0.b * (1 - frac) + p1.b * frac) * 100);
        const high = Math.max(0, total - Math.max(low, mid));
        return { total, low, mid, high };
    }

    function updateTimeReadoutAndHud() {
        const dt = getInterpolatedDate(frameFloat);
        const dayStr = `${SK_DAYS[dt.getDay()]} ${dt.getDate()}.${dt.getMonth() + 1}.`;
        const hm = formatTimeHM(dt);
        const sunAlt = getSunPosition(dt, state.currentLoc.lat, state.currentLoc.lon).altitudeDeg;

        let skyPhase = 'Deň';
        let phaseCls = 'text-slate-400';
        if (sunAlt <= -18) {
            skyPhase = '★ Astro tma';
            phaseCls = 'text-indigo-300 font-semibold';
        } else if (sunAlt <= -6) {
            skyPhase = 'Súmrak';
            phaseCls = 'text-sky-300';
        } else if (sunAlt <= 0) {
            skyPhase = 'Západ/Východ';
            phaseCls = 'text-amber-300';
        }

        const pill = document.getElementById('clouds-time-pill');
        if (pill) {
            pill.innerHTML = `<span class="text-white font-semibold">${dayStr} ${hm}</span> <span class="${phaseCls}">• ${skyPhase}</span>`;
        }

        if (active) {
            const tsEl = document.getElementById('radar-timestamp');
            if (tsEl) {
                tsEl.textContent = `ALADIN ${MODE_META[mode].label} • ${dayStr} ${hm}`;
            }
        }

        const hudLayer = document.getElementById('cloud-hud-layer');
        const hudTime = document.getElementById('cloud-hud-time');
        const hudVals = document.getElementById('cloud-hud-vals');
        if (hudLayer) hudLayer.textContent = MODE_META[mode].label;
        if (hudTime) hudTime.textContent = `${state.currentLoc.name} • ${hm}`;

        if (hudVals) {
            const sample = sampleCpuCloudAt(state.currentLoc.lat, state.currentLoc.lon, frameFloat);
            if (sample) {
                hudVals.innerHTML = `
                    <div class="flex justify-between"><span class="text-slate-300">Celková:</span><strong class="text-white">${sample.total}%</strong></div>
                    <div class="flex justify-between"><span class="text-rose-300">Nízka:</span><strong>${sample.low}%</strong></div>
                    <div class="flex justify-between"><span class="text-amber-300">Stredná:</span><strong>${sample.mid}%</strong></div>
                    <div class="flex justify-between"><span class="text-sky-300">Vysoká:</span><strong>${sample.high}%</strong></div>
                `;
            } else {
                hudVals.innerHTML = '<span class="text-slate-400">Čakám na textúru ALADIN...</span>';
            }
        }
    }

    function resizeAndPosition() {
        if (!canvas || !mapRef || !gl) return;
        const size = mapRef.getSize();
        const w = Math.max(1, size.x);
        const h = Math.max(1, size.y);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
            canvas.style.width = `${w}px`;
            canvas.style.height = `${h}px`;
            gl.viewport(0, 0, canvas.width, canvas.height);
        }

        const topLeft = mapRef.containerPointToLayerPoint([0, 0]);
        L.DomUtil.setPosition(canvas, topLeft);
    }

    function render() {
        if (!active || !ready || !gl || !mapRef || !atlasMeta) return;

        resizeAndPosition();

        const size = mapRef.getSize();
        const tl = mapRef.containerPointToLatLng([0, 0]);
        const br = mapRef.containerPointToLatLng([size.x, size.y]);

        const maxIdx = Math.max(0, atlasMeta.frames - 1);
        const clampedF = Math.max(0, Math.min(maxIdx, frameFloat));
        const f0 = Math.floor(clampedF);
        const f1 = Math.min(maxIdx, f0 + 1);
        const frac = clampedF - f0;

        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        gl.useProgram(program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform1i(uniforms.u_atlas, 0);

        gl.uniform4f(uniforms.u_viewMerc, lonToMx(tl.lng), latToMy(tl.lat), lonToMx(br.lng), latToMy(br.lat));
        const am = atlasMeta.bounds_mercator;
        gl.uniform4f(uniforms.u_atlasMerc, am.west, am.north, am.east, am.south);
        gl.uniform2f(uniforms.u_gridDims, atlasMeta.cols, atlasMeta.rows);
        gl.uniform2f(uniforms.u_tileSize, atlasMeta.tile_w, atlasMeta.tile_h);
        gl.uniform1f(uniforms.u_frame0, f0);
        gl.uniform1f(uniforms.u_frame1, f1);
        gl.uniform1f(uniforms.u_frac, frac);
        gl.uniform1f(uniforms.u_opacity, opacity);
        gl.uniform1i(uniforms.u_mode, MODE_META[mode].id);

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    async function loadAtlasImage(url) {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();

        if (typeof createImageBitmap === 'function') {
            try {
                return await createImageBitmap(blob, {
                    premultiplyAlpha: 'none',
                    colorSpaceConversion: 'none'
                });
            } catch {
                // Fallback
            }
        }

        return await new Promise((resolve, reject) => {
            const objUrl = URL.createObjectURL(blob);
            const img = new Image();
            img.onload = () => { URL.revokeObjectURL(objUrl); resolve(img); };
            img.onerror = e => { URL.revokeObjectURL(objUrl); reject(e); };
            img.src = objUrl;
        });
    }

    function extractCpuPixels(imgSource) {
        const off = document.createElement('canvas');
        cpuW = imgSource.width;
        cpuH = imgSource.height;
        off.width = cpuW;
        off.height = cpuH;
        const ctx = off.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(imgSource, 0, 0);
        cpuPixels = ctx.getImageData(0, 0, cpuW, cpuH).data;
    }

    async function syncFromAladin(aladinJson, force = false) {
        if (!aladinJson) return;
        const meta = aladinJson.cloud_atlas;
        timesUtc = aladinJson.times_utc || [];

        if (!meta || !meta.bounds_mercator) {
            ready = false;
            setStatus('Chýba cloud_atlas v data/aladin.json — spustite na GitHube Actions → Stiahnut SHMU ALADIN 4.5km (v6).', true);
            return;
        }

        if (!force && ready && loadedRunId === aladinJson.run_id) {
            updateTimeReadoutAndHud();
            if (active) render();
            return;
        }

        if (loading) return;
        loading = true;
        atlasMeta = meta;
        setStatus('Načítavam WebGL textúru oblačnosti SHMÚ ALADIN...');

        try {
            const baseImgUrl = meta.url || ALADIN_CLOUDS_URL;
            const imgUrl = `${baseImgUrl}?v=${encodeURIComponent(aladinJson.run_id || Date.now())}`;
            const imgSource = await loadAtlasImage(imgUrl);

            if (!gl) throw new Error('WebGL kontext nie je dostupný');

            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            try {
                gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
            } catch {
                // ignore
            }
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imgSource);

            extractCpuPixels(imgSource);
            if (typeof imgSource.close === 'function') imgSource.close();

            loadedRunId = aladinJson.run_id || 'loaded';
            ready = true;

            const scrubber = document.getElementById('clouds-scrubber');
            if (scrubber) {
                scrubber.min = '0';
                scrubber.max = String(Math.max(0, meta.frames - 1));
                scrubber.step = '0.25';
            }

            frameFloat = findInitialFrameIndex();
            if (scrubber) scrubber.value = String(frameFloat);

            setStatus(`SHMÚ ALADIN 4.5 km WebGL • ${meta.frames} hodín (kliknite na mapu)`);
            updateLegendStyle();
            updateTimeReadoutAndHud();
            if (active) render();
        } catch (err) {
            console.error('Chyba načítania WebGL oblačnosti:', err);
            ready = false;
            setStatus('Chýba data/aladin_clouds.png — spustite na GitHube Actions → Stiahnut SHMU ALADIN 4.5km (v6).', true);
        } finally {
            loading = false;
        }
    }

    function stepPlayback(ts) {
        if (!playing || !active || !ready) {
            playRafId = null;
            return;
        }
        if (!lastTickMs) lastTickMs = ts;
        const dtSec = Math.min(0.1, (ts - lastTickMs) / 1000);
        lastTickMs = ts;

        const maxIdx = Math.max(0, (atlasMeta?.frames || 1) - 1);
        frameFloat += dtSec * 3.2;
        if (frameFloat > maxIdx) frameFloat = 0;

        const scrubber = document.getElementById('clouds-scrubber');
        if (scrubber) scrubber.value = frameFloat.toFixed(2);

        render();
        updateTimeReadoutAndHud();
        playRafId = requestAnimationFrame(stepPlayback);
    }

    function stopPlay() {
        playing = false;
        if (playRafId) {
            cancelAnimationFrame(playRafId);
            playRafId = null;
        }
        const btn = document.getElementById('btn-clouds-play');
        if (btn) btn.textContent = '▶ Prehrať';
    }

    function togglePlay() {
        if (!ready) return;
        if (playing) {
            stopPlay();
            return;
        }
        playing = true;
        lastTickMs = 0;
        const btn = document.getElementById('btn-clouds-play');
        if (btn) btn.textContent = '⏸ Pauza';
        playRafId = requestAnimationFrame(stepPlayback);
    }

    function show() {
        active = true;
        if (canvas) canvas.style.display = 'block';
        document.getElementById('cloud-hud-overlay')?.classList.remove('hidden');
        document.getElementById('clouds-controls-bar')?.classList.remove('hidden');
        document.getElementById('radar-controls-bar')?.classList.add('hidden');
        document.getElementById('wind-controls-bar')?.classList.add('hidden');

        updateLegendStyle();
        if (!ready && state.aladinData) {
            syncFromAladin(state.aladinData, false);
        }
        if (ready) {
            render();
            updateTimeReadoutAndHud();
        } else {
            const tsEl = document.getElementById('radar-timestamp');
            if (tsEl) tsEl.textContent = 'ALADIN Oblačnosť (WebGL) • Načítavam...';
        }
    }

    function hide() {
        active = false;
        stopPlay();
        if (canvas) canvas.style.display = 'none';
        document.getElementById('cloud-hud-overlay')?.classList.add('hidden');
        document.getElementById('clouds-controls-bar')?.classList.add('hidden');
        if (clickPopup && mapRef) {
            mapRef.closePopup(clickPopup);
            clickPopup = null;
        }
    }

    function handleResize() {
        if (!active || !ready) return;
        resizeAndPosition();
        render();
    }

    function init(leafletMap) {
        mapRef = leafletMap;
        if (!mapRef) return;
        initWebGL();

        mapRef.on('move zoom moveend zoomend resize', () => {
            if (!active || !ready) return;
            render();
        });

        mapRef.on('click', e => {
            if (!active || !ready) return;
            const sample = sampleCpuCloudAt(e.latlng.lat, e.latlng.lng, frameFloat);
            const dt = getInterpolatedDate(frameFloat);
            const dayStr = `${SK_DAYS[dt.getDay()]} ${dt.getDate()}.${dt.getMonth() + 1}. ${formatTimeHM(dt)}`;

            let html;
            if (!sample) {
                html = `<div style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #0f172a;">
                    <strong>Mimo masky SHMÚ ALADIN</strong><br>
                    Kliknite do územia Slovenska.
                </div>`;
            } else {
                html = `
                    <div style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #0f172a; line-height: 1.5; min-width: 155px;">
                        <div style="font-weight:700; border-bottom:1px solid #cbd5e1; padding-bottom:2px; margin-bottom:4px;">ALADIN • ${dayStr}</div>
                        <div style="display:flex; justify-content:space-between;"><span>Celková:</span><strong>${sample.total}%</strong></div>
                        <div style="display:flex; justify-content:space-between; color:#be123c;"><span>Nízka (inv.):</span><strong>${sample.low}%</strong></div>
                        <div style="display:flex; justify-content:space-between; color:#b45309;"><span>Stredná:</span><strong>${sample.mid}%</strong></div>
                        <div style="display:flex; justify-content:space-between; color:#0369a1;"><span>Vysoká:</span><strong>${sample.high}%</strong></div>
                    </div>
                `;
            }

            clickPopup = L.popup({ closeButton: true, offset: [0, -4] })
                .setLatLng(e.latlng)
                .setContent(html)
                .openOn(mapRef);
        });

        document.getElementById('btn-clouds-play')?.addEventListener('click', togglePlay);
        document.getElementById('clouds-scrubber')?.addEventListener('input', e => {
            stopPlay();
            frameFloat = parseFloat(e.target.value) || 0;
            render();
            updateTimeReadoutAndHud();
        });

        document.querySelectorAll('.cloud-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const m = btn.dataset.cloudMode;
                if (!MODE_META[m]) return;
                mode = m;
                updateLegendStyle();
                render();
                updateTimeReadoutAndHud();
            });
        });

        document.getElementById('clouds-opacity')?.addEventListener('input', e => {
            opacity = Math.max(0.2, Math.min(1.0, parseInt(e.target.value, 10) / 100));
            const lbl = document.getElementById('clouds-opacity-val');
            if (lbl) lbl.textContent = `${Math.round(opacity * 100)}%`;
            render();
        });

        updateLegendStyle();
    }

    return {
        init,
        show,
        hide,
        stopPlay,
        syncFromAladin,
        handleResize,
        updateHud: updateTimeReadoutAndHud
    };
})();
