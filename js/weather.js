import { ALADIN_DATA_URL, PRESETS, state } from './config.js';
import { showBanner, formatTimeHM, formatDateTimeSK, calcAstroIndex } from './ui.js';
import { WindModule, degToCardinal } from './wind.js';
import { CloudsModule } from './clouds.js';
import { drawForecastChart } from './chart.js';
import { renderForecastModule } from './forecast.js';
import { renderCloudRings } from './cloud-rings.js';
import { renderWeatherIcon, resolveWeatherState } from './weather-icons.js';
import { getMoonAltitudeDeg, getMoonPhaseInfo } from './moon.js';

const STATIONS_DATA_URL = './data/stations.json';
const MAX_STATION_AGE_MIN = 90;

// Mapovanie presetov v config.js na skutočné SHMÚ stanice (ind_kli z aws1min).
// Pre Idku zmeň primary na '11958' (Kojšovka) alebo '11947' (Moldava), ak ti vyhovuje viac.
const PRESET_STATION_MAP = {
    kosice:   { primary: '11968', fallback: '11969', approx: false },
    idka:     { primary: '11968', fallback: '11958', approx: true, note: 'údolná referencia KE-letisko' },
    kojsovka: { primary: '11958', fallback: null,    approx: false },
    presov:   { primary: '11963', fallback: null,    approx: true, note: 'Prešov nie je v aws1min → Jakubovany' },
    svidnik:  { primary: '11976', fallback: null,    approx: true, note: 'stanica Tisinec pri Svidníku' },
    poprad:   { primary: '11934', fallback: '11952', approx: false }
};

let aladinFetchPromise = null;
let stationsFetchPromise = null;
let stationsCache = null;

function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const toRad = d => d * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 +
              Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
}

function calcSolarAltitudeDeg(date, lat, lon) {
    const rad = Math.PI / 180;
    const deg = 180 / Math.PI;
    const d = (date.getTime() / 86400000 + 2440587.5) - 2451545.0;
    const g = (357.529 + 0.98560028 * d) * rad;
    const q = 280.459 + 0.98564736 * d;
    const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad;
    const e = (23.439 - 0.00000036 * d) * rad;

    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    const dec = Math.asin(Math.sin(e) * Math.sin(L));
    const gmst = (280.46061837 + 360.98564736629 * d) % 360;
    const ha = (gmst + lon) * rad - ra;
    const latR = lat * rad;
    const sinAlt = Math.sin(latR) * Math.sin(dec) + Math.cos(latR) * Math.cos(dec) * Math.cos(ha);
    return Math.asin(Math.max(-1, Math.min(1, sinAlt))) * deg;
}

function toSlovakLocalIso(utcIso) {
    const dt = new Date(utcIso);
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Bratislava',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
    }).formatToParts(dt);

    const map = {};
    for (const p of parts) map[p.type] = p.value;
    const hh = map.hour === '24' ? '00' : map.hour;
    return `${map.year}-${map.month}-${map.day}T${hh}:${map.minute}`;
}

function calcApparentTemp(tempC, rhPct, windMs) {
    if (typeof tempC !== 'number') return 0;
    const v = Math.max(0, typeof windMs === 'number' ? windMs : 0);
    const rh = Math.max(1, Math.min(100, typeof rhPct === 'number' ? rhPct : 75));

    if (tempC <= 10 && v > 1.3) {
        const vKmh = v * 3.6;
        return 13.12 + 0.6215 * tempC - 11.37 * Math.pow(vKmh, 0.16) + 0.3965 * tempC * Math.pow(vKmh, 0.16);
    }

    const e = (rh / 100) * 6.105 * Math.exp((17.27 * tempC) / (237.7 + tempC));
    return tempC + 0.33 * e - 0.70 * v - 4.00;
}

function deriveDailyWeatherCode(dayStats) {
    const { rainSum, maxCape, avgCloud, avgLowCloud, avgTemp, avgRh } = dayStats;
    if (maxCape >= 400 && rainSum >= 1.0) return 95;
    if (rainSum >= 0.4 && avgTemp <= 0.5) return 73;
    if (rainSum >= 0.4) return 61;
    if (avgRh >= 96 && avgLowCloud >= 85) return 45;
    if (avgCloud >= 80) return 3;
    if (avgCloud >= 25) return 2;
    return 0;
}

function resolveAladinLocation(locations, targetLoc) {
    if (targetLoc.key && locations[targetLoc.key]) {
        return { key: targetLoc.key, loc: locations[targetLoc.key], distKm: 0 };
    }
    let bestKey = null;
    let bestDist = Infinity;
    for (const [key, loc] of Object.entries(locations)) {
        const d = haversineKm(targetLoc.lat, targetLoc.lon, loc.lat, loc.lon);
        if (d < bestDist) {
            bestDist = d;
            bestKey = key;
        }
    }
    return { key: bestKey, loc: locations[bestKey], distKm: bestDist };
}

function findCurrentHourIndex(timesUtc) {
    if (!Array.isArray(timesUtc) || !timesUtc.length) return 0;
    const nowMs = Date.now();
    let bestIdx = 0;
    let minDiff = Infinity;
    for (let i = 0; i < timesUtc.length; i++) {
        const diff = Math.abs(new Date(timesUtc[i]).getTime() - nowMs);
        if (diff < minDiff) {
            minDiff = diff;
            bestIdx = i;
        }
    }
    return bestIdx;
}

function isStationFresh(st) {
    if (!st || !st.time_utc || typeof st.t !== 'number') return false;
    const ts = new Date(st.time_utc).getTime();
    if (Number.isNaN(ts)) return false;
    const ageMin = (Date.now() - ts) / 60000;
    return ageMin >= -10 && ageMin <= MAX_STATION_AGE_MIN;
}

function resolveLiveStation(presetKey, stationsData) {
    const all = stationsData?.stations;
    if (!all || !presetKey) return null;

    const cfg = PRESET_STATION_MAP[presetKey];
    if (!cfg) return null;

    const prim = all[cfg.primary];
    if (isStationFresh(prim)) {
        return { station: prim, approx: cfg.approx, note: cfg.note || null, usedFallback: false };
    }

    if (cfg.fallback) {
        const fb = all[cfg.fallback];
        if (isStationFresh(fb)) {
            return {
                station: fb,
                approx: true,
                note: `záložná stanica ${fb.short}`,
                usedFallback: true
            };
        }
    }

    if (prim && prim.time_utc) {
        return { station: null, staleStation: prim };
    }
    return null;
}

function updatePresetSummaries(aladinData, stationsData) {
    if (!aladinData?.locations || !Array.isArray(aladinData.times_utc)) return;
    const curIdx = findCurrentHourIndex(aladinData.times_utc);

    for (const [key, preset] of Object.entries(PRESETS)) {
        const loc = aladinData.locations[key];
        const row = loc?.hourly?.[curIdx];
        if (!row) continue;

        const resolvedSt = resolveLiveStation(key, stationsData);
        const live = resolvedSt?.station || null;
        const temp = live && typeof live.t === 'number'
            ? live.t
            : (typeof row.t === 'number' ? row.t : null);
        const cloud = typeof row.cc === 'number' ? Math.round(row.cc) : null;

        const tempTxt = temp !== null ? `${temp.toFixed(1)}°` : '--°';
        const cloudTxt = cloud !== null ? `${cloud}%` : '--%';
        const srcTag = live ? `SHMÚ ${live.short}` : 'ALADIN';
        const tooltip = `${preset.name}: ${tempTxt}C • Oblačnosť ${cloudTxt} (${srcTag})`;
        const cloudCls = cloud === null
            ? 'text-stone-400'
            : cloud <= 25
                ? 'text-emerald-300'
                : cloud <= 65
                    ? 'text-amber-300'
                    : 'text-stone-300/80';

        document.querySelectorAll(`.preset-btn[data-preset="${key}"]`).forEach(btn => {
            btn.title = tooltip;
            const metaEl = btn.querySelector('.preset-meta');
            if (metaEl) {
                const liveDot = live ? '<span class="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 mr-1 align-middle"></span>' : '';
                metaEl.innerHTML = `${liveDot}${tempTxt} · <span class="${cloudCls}">${cloudTxt}</span>`;
            }
        });
    }
}

export function refreshAstroIndexUI() {
    const c = state.latestCurrentWeather;
    const scoreEl = document.getElementById('val-astro-score');
    const labelEl = document.getElementById('val-astro-label');
    if (!c || !scoreEl || !labelEl) return;

    const temp = typeof c.temperature_2m === 'number' ? c.temperature_2m : 0;
    const dewPoint = typeof c.dew_point_2m === 'number' ? c.dew_point_2m : temp;
    const dewSpread = Math.max(0, temp - dewPoint);
    const wind = typeof c.wind_speed_10m === 'number' ? c.wind_speed_10m : 0;
    const cloudTotal = Math.round(c.cloud_cover ?? 0);
    const cloudLow = Math.round(c.cloud_cover_low ?? 0);

    const now = new Date();
    const { lat, lon } = state.currentLoc;
    const moonAlt = getMoonAltitudeDeg(now, lat, lon);
    const moonIllum = getMoonPhaseInfo(now).illum;

    const score = calcAstroIndex(cloudTotal, cloudLow, dewSpread, wind, {
        altDeg: moonAlt,
        illumPct: moonIllum,
        mode: state.astroMode
    });

    const moonHeavy = state.astroMode === 'lrgb' && moonAlt > 2 && moonIllum >= 65 && cloudTotal < 40;
    scoreEl.textContent = `${score}%`;

    if (score >= 75) {
        scoreEl.className = 'font-display text-3xl sm:text-4xl font-bold leading-none text-emerald-300';
        labelEl.textContent = state.astroMode === 'nb' ? 'Výborné pre Hα / OIII' : 'Výborné pre LRGB';
    } else if (score >= 45) {
        scoreEl.className = 'font-display text-3xl sm:text-4xl font-bold leading-none text-amber-300';
        labelEl.textContent = moonHeavy ? 'Silný svit Mesiaca' : 'Premenlivé podmienky';
    } else {
        scoreEl.className = 'font-display text-3xl sm:text-4xl font-bold leading-none text-rose-300';
        labelEl.textContent = moonHeavy ? 'Presvetlené Mesiacom' : 'Nevhodné / Zamračené';
    }
}

export async function loadAladinData(force = false) {
    if (state.aladinData && !force) return state.aladinData;
    if (aladinFetchPromise && !force) return aladinFetchPromise;

    const url = force ? `${ALADIN_DATA_URL}?t=${Date.now()}` : ALADIN_DATA_URL;
    aladinFetchPromise = fetch(url, { cache: force ? 'no-store' : 'default' })
        .then(res => {
            if (!res.ok) throw new Error(`HTTP ${res.status} pri načítaní ${ALADIN_DATA_URL}`);
            return res.json();
        })
        .then(data => {
            if (!data || !data.locations || !Array.isArray(data.times_utc)) {
                throw new Error('Neplatný formát data/aladin.json');
            }
            state.aladinData = data;
            state.aladinMeta = {
                source: data.source || 'SHMÚ ALADIN 4.5 km (CC BY 4.0)',
                dew_point_source: data.dew_point_source || '',
                run_id: data.run_id || '',
                run_utc: data.run_utc || null,
                updated_utc: data.updated_utc || null
            };
            return data;
        })
        .finally(() => {
            aladinFetchPromise = null;
        });

    return aladinFetchPromise;
}

export async function loadStationsData(force = false) {
    if (stationsCache && !force) return stationsCache;
    if (stationsFetchPromise && !force) return stationsFetchPromise;

    const url = force ? `${STATIONS_DATA_URL}?t=${Date.now()}` : STATIONS_DATA_URL;
    stationsFetchPromise = fetch(url, { cache: force ? 'no-store' : 'no-cache' })
        .then(res => {
            if (!res.ok) throw new Error(`HTTP ${res.status} pri načítaní ${STATIONS_DATA_URL}`);
            return res.json();
        })
        .then(data => {
            if (!data || typeof data.stations !== 'object') {
                throw new Error('Neplatný formát data/stations.json');
            }
            stationsCache = data;
            return data;
        })
        .catch(err => {
            console.warn('Živé stanice SHMÚ nedostupné, používam ALADIN:', err.message);
            return stationsCache;
        })
        .finally(() => {
            stationsFetchPromise = null;
        });

    return stationsFetchPromise;
}

function buildNormalizedSeries(timesUtc, rows) {
    const localTimes = timesUtc.map(toSlovakLocalIso);

    const hourly = {
        time: localTimes,
        time_utc: timesUtc,
        temperature_2m: rows.map(r => r.t),
        dew_point_2m: rows.map(r => r.dp),
        relative_humidity_2m: rows.map(r => r.rh),
        precipitation: rows.map(r => r.pr ?? 0),
        cloud_cover: rows.map(r => r.cc ?? 0),
        cloud_cover_low: rows.map(r => r.cl ?? 0),
        cloud_cover_mid: rows.map(r => r.cm ?? 0),
        cloud_cover_high: rows.map(r => r.ch ?? 0),
        wind_speed_10m: rows.map(r => r.ws ?? 0),
        wind_direction_10m: rows.map(r => r.wd ?? 0),
        wind_gusts_10m: rows.map(r => r.gust ?? r.ws ?? 0),
        surface_pressure: rows.map(r => r.p),
        cape: rows.map(r => r.cape ?? 0),
        jet_stream_250hPa: rows.map(r => r.jet),
        wind_shear: rows.map(r => r.shear),
        rh925: rows.map(r => r.rh925),
        rh500: rows.map(r => r.rh500),
        rh250: rows.map(r => r.rh250)
    };

    const dayBuckets = new Map();
    for (let i = 0; i < localTimes.length; i++) {
        const dayKey = localTimes[i].slice(0, 10);
        if (!dayBuckets.has(dayKey)) dayBuckets.set(dayKey, []);
        dayBuckets.get(dayKey).push(rows[i]);
    }

    const daily = {
        time: [],
        weather_code: [],
        temperature_2m_max: [],
        temperature_2m_min: [],
        precipitation_sum: [],
        wind_speed_10m_max: [],
        wind_gusts_10m_max: [],
        cape_max: [],
        hours_count: []
    };

    const todayLocal = toSlovakLocalIso(new Date().toISOString()).slice(0, 10);
    for (const [dayKey, items] of dayBuckets.entries()) {
        if (dayKey < todayLocal) continue;
        if (daily.time.length >= 3 && items.length < 6) continue;
        if (daily.time.length >= 4) break;

        const temps = items.map(x => x.t).filter(v => typeof v === 'number');
        const winds = items.map(x => x.ws).filter(v => typeof v === 'number');
        const gusts = items.map(x => x.gust).filter(v => typeof v === 'number');
        const clouds = items.map(x => x.cc).filter(v => typeof v === 'number');
        const lowClouds = items.map(x => x.cl).filter(v => typeof v === 'number');
        const rhs = items.map(x => x.rh).filter(v => typeof v === 'number');
        const capes = items.map(x => x.cape).filter(v => typeof v === 'number');

        const rainSum = items.reduce((acc, x) => acc + (typeof x.pr === 'number' ? x.pr : 0), 0);
        const avgCloud = clouds.length ? clouds.reduce((a, b) => a + b, 0) / clouds.length : 50;
        const avgLowCloud = lowClouds.length ? lowClouds.reduce((a, b) => a + b, 0) / lowClouds.length : 0;
        const avgTemp = temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : 5;
        const avgRh = rhs.length ? rhs.reduce((a, b) => a + b, 0) / rhs.length : 70;
        const maxCape = capes.length ? Math.max(...capes) : 0;

        daily.time.push(dayKey);
        daily.temperature_2m_max.push(temps.length ? Math.max(...temps) : null);
        daily.temperature_2m_min.push(temps.length ? Math.min(...temps) : null);
        daily.precipitation_sum.push(Number(rainSum.toFixed(1)));
        daily.wind_speed_10m_max.push(winds.length ? Math.max(...winds) : null);
        daily.wind_gusts_10m_max.push(gusts.length ? Math.max(...gusts) : null);
        daily.cape_max.push(maxCape);
        daily.hours_count.push(items.length);
        daily.weather_code.push(deriveDailyWeatherCode({
            rainSum, maxCape, avgCloud, avgLowCloud, avgTemp, avgRh
        }));
    }

    return { hourly, daily };
}

export async function fetchWeather(force = false) {
    const locLabel = document.getElementById('current-location-label');
    if (locLabel) locLabel.textContent = `${state.currentLoc.name} • Načítavam SHMÚ dáta...`;

    try {
        const [aladinRes, stationsRes] = await Promise.allSettled([
            loadAladinData(force),
            loadStationsData(force)
        ]);

        if (aladinRes.status !== 'fulfilled') {
            throw aladinRes.reason || new Error('Nepodarilo sa načítať data/aladin.json');
        }

        const data = aladinRes.value;
        const stationsData = stationsRes.status === 'fulfilled' ? stationsRes.value : null;

        updatePresetSummaries(data, stationsData);

        const { key, loc, distKm } = resolveAladinLocation(data.locations, state.currentLoc);
        if (!loc || !Array.isArray(loc.hourly) || !loc.hourly.length) {
            throw new Error('V data/aladin.json chýbajú dáta pre vybranú lokalitu.');
        }

        state.resolvedLocKey = key;
        state.resolvedLocDistanceKm = distKm;

        const { hourly, daily } = buildNormalizedSeries(data.times_utc, loc.hourly);
        const curIdx = findCurrentHourIndex(data.times_utc);
        const row = loc.hourly[curIdx];

        const aladinTemp = typeof row.t === 'number' ? row.t : 0;
        const aladinRh = typeof row.rh === 'number' ? row.rh : null;
        const aladinDp = typeof row.dp === 'number' ? row.dp : aladinTemp;
        const aladinWs = typeof row.ws === 'number' ? row.ws : 0;
        const aladinGust = typeof row.gust === 'number' ? row.gust : aladinWs;

        const resolvedStation = resolveLiveStation(key, stationsData);
        const live = resolvedStation?.station || null;

        const temp = live && typeof live.t === 'number' ? live.t : aladinTemp;
        const rh = live && typeof live.rh === 'number' ? live.rh : aladinRh;
        const dp = live && typeof live.dp === 'number' ? live.dp : aladinDp;
        const ws = live && typeof live.ws === 'number' ? live.ws : aladinWs;
        const gust = live && typeof live.gust === 'number' ? live.gust : (live ? ws : aladinGust);
        const wd = live ? (typeof live.ws === 'number' ? live.wd : row.wd) : row.wd;
        const hasLivePressure = Boolean(live && typeof live.p_msl === 'number');
        const pressure = hasLivePressure ? live.p_msl : row.p;
        const visibilityM = live && typeof live.dohl_m === 'number' ? live.dohl_m : null;

        const currentObj = {
            time_utc: live?.time_utc || data.times_utc[curIdx],
            is_live_station: Boolean(live),
            station_id: live?.id || null,
            station_name: live?.name || null,
            station_short: live?.short || null,
            station_elev_m: live?.elev_m ?? null,
            station_note: resolvedStation?.note || null,
            station_approx: Boolean(resolvedStation?.approx),
            stale_station: resolvedStation?.staleStation || null,
            pressure_is_live: hasLivePressure,
            pressure_qfe: live?.p_qfe ?? null,
            aladin_temp: aladinTemp,
            ground_temp_5cm: live && typeof live.tprz === 'number' ? live.tprz : null,
            visibility_m: visibilityM,
            precip_5m: live && typeof live.pr_5m === 'number' ? live.pr_5m : null,
            snow_cm: live && typeof live.snow_cm === 'number' ? live.snow_cm : null,
            temperature_2m: temp,
            apparent_temperature: Number(calcApparentTemp(temp, rh, ws).toFixed(1)),
            dew_point_2m: dp,
            relative_humidity_2m: rh,
            precipitation: row.pr ?? 0,
            cloud_cover: row.cc ?? 0,
            cloud_cover_low: row.cl ?? 0,
            cloud_cover_mid: row.cm ?? 0,
            cloud_cover_high: row.ch ?? 0,
            surface_pressure: pressure,
            wind_speed_10m: ws,
            wind_gusts_10m: gust,
            wind_direction_10m: wd,
            cape: row.cape ?? 0,
            jet_stream_250hPa: row.jet,
            wind_shear: row.shear,
            rh925: row.rh925,
            rh500: row.rh500,
            rh250: row.rh250
        };

        state.latestCurrentWeather = currentObj;
        state.latestJetStreamMs = typeof row.jet === 'number' ? row.jet : null;
        state.latestWindShearMs = typeof row.shear === 'number' ? row.shear : null;
        state.hourlyData = hourly;
        state.dailyData = daily;

        renderCurrentWeather(currentObj, stationsData);
        updateTransparencyCard(currentObj);
        updateSeeingCard();
        drawForecastChart();
        renderForecastModule();

        if (locLabel) {
            const coords = `${state.currentLoc.lat.toFixed(2)}°N ${state.currentLoc.lon.toFixed(2)}°E`;
            const gpsNote = distKm > 2 ? ` (ALADIN bod: ${loc.name}, ${distKm.toFixed(0)} km)` : '';
            const stNote = live ? ` • Stanica: ${live.name}` : '';
            locLabel.textContent = `${state.currentLoc.name}${gpsNote}${stNote} • ${coords}`;
        }

        const updatedEl = document.getElementById('val-updated');
        if (updatedEl) {
            const runDt = data.run_utc ? new Date(data.run_utc) : null;
            const stDt = live?.time_utc ? new Date(live.time_utc) : null;
            if (stDt && runDt) {
                updatedEl.textContent = `Stanica: ${formatTimeHM(stDt)} • ALADIN: ${formatDateTimeSK(runDt)}`;
            } else if (runDt) {
                updatedEl.textContent = `ALADIN beh: ${formatDateTimeSK(runDt)}`;
            } else {
                updatedEl.textContent = `Aktualizované: ${formatDateTimeSK(new Date())}`;
            }

            const updParts = [];
            if (stDt) updParts.push(`AWS meranie: ${formatDateTimeSK(stDt)} (${live.id} ${live.name})`);
            if (data.updated_utc) updParts.push(`ALADIN zber: ${formatDateTimeSK(new Date(data.updated_utc))}`);
            if (data.dew_point_source) updParts.push(`Predikcia rosného bodu: ${data.dew_point_source}`);
            updatedEl.title = updParts.join(' | ');
        }

        const badgeEl = document.getElementById('data-source-badge');
        if (badgeEl) {
            badgeEl.textContent = live ? 'SHMÚ Stanice + ALADIN' : 'SHMÚ ALADIN 4.5 km';
            badgeEl.title = live
                ? `Aktuálne: SHMÚ AWS 1-min (${live.name}, CC BY 4.0)\nPredpoveď & oblaky: ${data.source || 'SHMÚ ALADIN 4.5 km'}`
                : `${data.source || 'SHMÚ ALADIN 4.5 km (CC BY 4.0)'}\nRosný bod: ${data.dew_point_source || 'ALADIN + RH'}`;
        }

        WindModule.syncFromAladin(data);
        CloudsModule.syncFromAladin(data, force);
    } catch (err) {
        console.error('Chyba načítania SHMÚ dát:', err);
        if (locLabel) {
            locLabel.textContent = `${state.currentLoc.name} • ${state.currentLoc.lat.toFixed(2)}°N ${state.currentLoc.lon.toFixed(2)}°E`;
        }
        showBanner('Nepodarilo sa načítať data/aladin.json. Skontrolujte, či v repozitári prebehol GitHub Action zber SHMÚ ALADIN.', 'error');
    }
}

function updateStationMetaBox(c, stationsData) {
    const dewBox = document.getElementById('dew-warning');
    if (!dewBox || !dewBox.parentNode) return;

    let metaBox = document.getElementById('station-live-meta');
    if (!metaBox) {
        metaBox = document.createElement('div');
        metaBox.id = 'station-live-meta';
        dewBox.parentNode.insertBefore(metaBox, dewBox.nextSibling);
    }

    if (!c.is_live_station) {
        metaBox.className = 'pt-1.5 border-t border-white/10 text-[10px] font-mono text-stone-400';
        if (c.stale_station) {
            const staleDt = new Date(c.stale_station.time_utc);
            metaBox.textContent = `Stanica ${c.stale_station.short} je neaktuálna (${formatDateTimeSK(staleDt)}) • zobrazený model ALADIN`;
        } else {
            metaBox.textContent = 'Zobrazená hodinová predpoveď modelu SHMÚ ALADIN (živé merania staníc nie sú k dispozícii).';
        }
        return;
    }

    const stTime = formatTimeHM(new Date(c.time_utc));
    const delta = c.temperature_2m - c.aladin_temp;
    const deltaSign = delta >= 0 ? '+' : '';
    const parts = [];

    if (typeof c.ground_temp_5cm === 'number') {
        const gRisk = typeof c.dew_point_2m === 'number' && (c.ground_temp_5cm - c.dew_point_2m) <= 1.5;
        const gFreeze = c.ground_temp_5cm <= 0.0;
        const gCls = gRisk || gFreeze ? 'text-rose-300 font-semibold' : 'text-stone-200';
        const gTag = gFreeze ? ' (mráz)' : (gRisk ? ' (rosa!)' : '');
        parts.push(`<span>5 cm: <strong class="${gCls}">${c.ground_temp_5cm.toFixed(1)}°C${gTag}</strong></span>`);
    }

    if (typeof c.visibility_m === 'number') {
        const visTxt = c.visibility_m >= 1000 ? `${(c.visibility_m / 1000).toFixed(1)} km` : `${Math.round(c.visibility_m)} m`;
        const visCls = c.visibility_m < 1500 ? 'text-rose-300 font-semibold' : c.visibility_m >= 20000 ? 'text-emerald-300' : 'text-amber-300';
        parts.push(`<span>Dohľ.: <strong class="${visCls}">${visTxt}</strong></span>`);
    }

    parts.push(`<span class="text-stone-400">ALADIN: ${c.aladin_temp.toFixed(1)}°C (${deltaSign}${delta.toFixed(1)}°)</span>`);

    let inversionHtml = '';
    if (['kosice', 'idka', 'kojsovka'].includes(state.resolvedLocKey) && stationsData?.stations) {
        const ke = stationsData.stations['11968'];
        const kj = stationsData.stations['11958'];
        if (isStationFresh(ke) && isStationFresh(kj)) {
            const diff = kj.t - ke.t;
            const dSign = diff >= 0 ? '+' : '';
            const invTag = diff > 0.5
                ? '<span class="text-amber-300 font-semibold">INVERZIA!</span> '
                : '';
            const kjVis = typeof kj.dohl_m === 'number'
                ? ` • dohľ. ${kj.dohl_m >= 1000 ? (kj.dohl_m / 1000).toFixed(1) + ' km' : kj.dohl_m + ' m'}`
                : '';
            inversionHtml = `<div class="mt-0.5 text-stone-400">${invTag}KE ${ke.t.toFixed(1)}°C ↔ Kojšovka ${kj.t.toFixed(1)}°C (Δ${dSign}${diff.toFixed(1)}°${kjVis})</div>`;
        }
    }

    const noteHtml = c.station_note ? ` • ${c.station_note}` : '';
    metaBox.className = 'pt-1.5 border-t border-white/10 text-[10px] font-mono text-stone-300/90 leading-relaxed';
    metaBox.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-stone-400">
            <span><span class="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 mr-1 align-middle"></span>Živé meranie SHMÚ (${stTime})${noteHtml}</span>
            <span class="text-stone-500">#${c.station_id}</span>
        </div>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5">${parts.join('')}</div>
        ${inversionHtml}
    `;
}

function renderCurrentWeather(c, stationsData) {
    if (!c) return;
    const temp = typeof c.temperature_2m === 'number' ? c.temperature_2m : 0;
    const apparent = typeof c.apparent_temperature === 'number' ? c.apparent_temperature : temp;
    const dewPoint = typeof c.dew_point_2m === 'number' ? c.dew_point_2m : temp;
    const dewSpread = Math.max(0, temp - dewPoint);
    const humidity = typeof c.relative_humidity_2m === 'number' ? Math.round(c.relative_humidity_2m) : null;
    const wind = typeof c.wind_speed_10m === 'number' ? c.wind_speed_10m : 0;
    const pressure = typeof c.surface_pressure === 'number' ? Math.round(c.surface_pressure) : null;

    const cloudTotal = Math.round(c.cloud_cover ?? 0);
    const cloudLow = Math.round(c.cloud_cover_low ?? 0);
    const cloudMid = Math.round(c.cloud_cover_mid ?? 0);
    const cloudHigh = Math.round(c.cloud_cover_high ?? 0);

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    renderCloudRings(cloudTotal, cloudLow, cloudMid, cloudHigh);

    const tempEl = document.getElementById('val-temp');
    const cardTitle = tempEl?.closest('.hero-nebula')?.querySelector('span.uppercase')
        || tempEl?.closest('.flex.items-start')?.querySelector('span.uppercase');
    if (cardTitle) {
        cardTitle.textContent = c.is_live_station
            ? `Aktuálne • Stanica SHMÚ (${c.station_short})`
            : 'Aktuálne (SHMÚ ALADIN)';
    }

    setTxt('val-temp', `${temp.toFixed(1)}°C`);
    setTxt('val-apparent', `Pocit. ${apparent.toFixed(1)}°C`);
    setTxt('val-dewpoint', `${dewPoint.toFixed(1)}°C`);
    setTxt('val-dew-spread', dewSpread.toFixed(1));
    setTxt('val-humidity', humidity !== null ? `${humidity}%` : '--%');
    setTxt('val-wind', `${wind.toFixed(1)} m/s`);

    // Monochromatická ikona a popis aktuálneho počasia vedľa teploty
    const lat = Number(state.currentLoc?.lat);
    const lon = Number(state.currentLoc?.lon);
    const isDay = Number.isFinite(lat) && Number.isFinite(lon)
        ? calcSolarAltitudeDeg(new Date(), lat, lon) > -0.833
        : true;
    const livePrecipRate = typeof c.precip_5m === 'number' ? c.precip_5m * 12 : null;
    const precipMm = livePrecipRate !== null && livePrecipRate > 0
        ? livePrecipRate
        : (typeof c.precipitation === 'number' ? c.precipitation : 0);
    const isFreezingRain = precipMm >= 0.1 && temp > 0 && temp <= 2.5
        && typeof c.ground_temp_5cm === 'number' && c.ground_temp_5cm <= 0.0;

    const wx = resolveWeatherState({
        cloudTotal,
        cloudLow,
        precipMm,
        tempC: temp,
        dewSpread,
        visibilityM: typeof c.visibility_m === 'number' ? c.visibility_m : null,
        isDay,
        isThunder: (c.cape ?? 0) >= 400 && precipMm >= 1.0,
        isFreezing: isFreezingRain
    });

    const wxIconEl = document.getElementById('val-weather-icon');
    if (wxIconEl) wxIconEl.innerHTML = renderWeatherIcon(wx.icon, 'w-9 h-9');
    const wxLabelEl = document.getElementById('val-weather-label');
    if (wxLabelEl) wxLabelEl.textContent = wx.label;

    const pEl = document.getElementById('val-pressure');
    if (pEl) {
        pEl.textContent = pressure !== null ? `${pressure} hPa` : '-- hPa';
        if (c.pressure_is_live) {
            pEl.title = `Prepočítané z QFE ${c.pressure_qfe} hPa pre odhad. výšku ~${c.station_elev_m} m n. m.`;
        } else {
            pEl.title = 'Tlak MSL z modelu SHMÚ ALADIN (stanica nemá barometer).';
        }
    }

    const windDirEl = document.getElementById('val-wind-dir');
    if (windDirEl) {
        const dirDeg = typeof c.wind_direction_10m === 'number' ? c.wind_direction_10m : null;
        if (wind < 0.1 && c.is_live_station) {
            windDirEl.textContent = 'BEZV';
        } else if (dirDeg !== null) {
            const card = degToCardinal(dirDeg);
            const flowRot = Math.round((dirDeg + 180) % 360);
            windDirEl.innerHTML = `<svg class="w-2.5 h-2.5 inline-block" style="transform: rotate(${flowRot}deg)" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2L19 21l-7-4-7 4 7-19z"/></svg><span>${card} ${Math.round(dirDeg)}°</span>`;
        } else {
            windDirEl.textContent = '--';
        }
    }
    WindModule.updateHudFromCurrent(c);

    setTxt('val-cloud-total', `${cloudTotal}%`);
    setTxt('val-cloud-low', `${cloudLow}%`);
    setTxt('val-cloud-mid', `${cloudMid}%`);
    setTxt('val-cloud-high', `${cloudHigh}%`);

    const dewBox = document.getElementById('dew-warning');
    const dewDot = document.getElementById('dew-dot');
    const dewText = document.getElementById('dew-status-text');
    if (dewBox && dewDot && dewText) {
        dewBox.className = 'flex items-center justify-between gap-3';
        if (dewSpread <= 1.5) {
            dewDot.className = 'w-2 h-2 rounded-full bg-rose-500 animate-pulse';
            dewText.className = 'font-medium tracking-wider text-[11px] text-rose-300';
            dewText.textContent = 'RIZIKO ROSY';
        } else if (dewSpread <= 3.0) {
            dewDot.className = 'w-2 h-2 rounded-full bg-amber-400';
            dewText.className = 'font-medium tracking-wider text-[11px] text-amber-300';
            dewText.textContent = 'POZOR NA ROSU';
        } else {
            dewDot.className = 'w-2 h-2 rounded-full bg-emerald-400';
            dewText.className = 'font-medium tracking-wider text-[11px] text-emerald-300';
            dewText.textContent = 'OPTIKA SUCHÁ';
        }
    }

    updateStationMetaBox(c, stationsData);
    refreshAstroIndexUI();
}

export async function fetchJetStream() {
    if (!state.aladinData) {
        try {
            await loadAladinData(false);
        } catch {
            // Chybu už reportuje fetchWeather
        }
    }
    updateSeeingCard();
}

export function updateSeeingCard() {
    const jetEl = document.getElementById('val-jetstream');
    const kmhEl = document.getElementById('val-jetstream-kmh');
    const arcsecEl = document.getElementById('val-seeing-arcsec');
    const gustsEl = document.getElementById('val-gusts');
    const shearEl = document.getElementById('val-wind-shear');
    const badgeEl = document.getElementById('seeing-badge');
    const barEl = document.getElementById('bar-jetstream');

    const gusts = state.latestCurrentWeather?.wind_gusts_10m;
    if (gustsEl) {
        gustsEl.textContent = typeof gusts === 'number' ? `${gusts.toFixed(1)} m/s` : '-- m/s';
        gustsEl.title = state.latestCurrentWeather?.is_live_station
            ? 'Maximum za posledných ~5 min zo stanice SHMÚ.'
            : 'Nárazy vetra z modelu SHMÚ ALADIN.';
    }

    const shear = state.latestWindShearMs;
    if (shearEl) shearEl.textContent = typeof shear === 'number' ? `${shear.toFixed(1)} m/s` : '-- m/s';

    if (state.latestJetStreamMs === null) {
        if (jetEl) jetEl.textContent = '-- m/s';
        if (kmhEl) kmhEl.textContent = '(-- km/h)';
        if (arcsecEl) arcsecEl.textContent = '~--″';
        if (badgeEl) badgeEl.textContent = 'Nedostupné';
        return;
    }

    const jet = state.latestJetStreamMs;
    if (jetEl) jetEl.textContent = `${jet.toFixed(1)} m/s`;
    if (kmhEl) kmhEl.textContent = `(${Math.round(jet * 3.6)} km/h)`;

    const shearFactor = typeof shear === 'number' ? shear / 32 : jet / 35;
    const gustPenalty = typeof gusts === 'number' ? Math.max(0, (gusts - 5) * 0.06) : 0;
    const seeing = Math.max(0.7, Math.min(4.5, 0.65 + (jet / 28) + (shearFactor * 0.45) + gustPenalty));
    if (arcsecEl) arcsecEl.textContent = `~${seeing.toFixed(1)}″`;

    const stabilityPct = Math.max(8, Math.min(100, Math.round(100 - ((jet * 0.7 + (shear ?? jet) * 0.3) / 55) * 100)));
    if (barEl) barEl.style.width = `${stabilityPct}%`;

    if (badgeEl && barEl) {
        if (jet < 20 && (shear ?? 0) < 18) {
            badgeEl.textContent = 'Výborný seeing';
            badgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300';
            barEl.className = 'h-full bg-emerald-400 rounded-full transition-all';
        } else if (jet < 35) {
            badgeEl.textContent = 'Dobrý seeing';
            badgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-500/40 text-sky-300';
            barEl.className = 'h-full bg-sky-400 rounded-full transition-all';
        } else if (jet < 50) {
            badgeEl.textContent = 'Priemerný';
            badgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300';
            barEl.className = 'h-full bg-amber-400 rounded-full transition-all';
        } else {
            badgeEl.textContent = 'Turbulentný';
            badgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300';
            barEl.className = 'h-full bg-rose-500 rounded-full transition-all';
        }
    }
}

function updateTransparencyCard(c) {
    if (!c) return;
    const rh925 = typeof c.rh925 === 'number' ? Math.round(c.rh925) : null;
    const rh500 = typeof c.rh500 === 'number' ? Math.round(c.rh500) : null;
    const rh250 = typeof c.rh250 === 'number' ? Math.round(c.rh250) : null;
    const cirrus = Math.round(c.cloud_cover_high ?? 0);
    const lowCloud = Math.round(c.cloud_cover_low ?? 0);
    const hum = typeof c.relative_humidity_2m === 'number' ? Math.round(c.relative_humidity_2m) : (rh925 ?? 75);
    const visM = typeof c.visibility_m === 'number' ? c.visibility_m : null;

    const visEl = document.getElementById('val-visibility');
    if (visEl) {
        visEl.textContent = (rh925 !== null && rh500 !== null) ? `${rh925}% / ${rh500}%` : '--';
    }
    const cirEl = document.getElementById('val-cirrus');
    if (cirEl) {
        cirEl.textContent = rh250 !== null ? `${cirrus}% (RH250 ${rh250}%)` : `${cirrus}%`;
    }

    let score = 100;
    score -= cirrus * 0.50;
    score -= lowCloud * 0.45;
    if (rh925 !== null && rh925 > 65) score -= (rh925 - 65) * 0.9;
    if (rh500 !== null && rh500 > 55) score -= (rh500 - 55) * 0.5;
    if (hum > 85) score -= (hum - 85) * 1.1;

    if (visM !== null) {
        if (visM < 1000) score = Math.min(score, 15);
        else if (visM < 5000) score -= 22;
        else if (visM < 10000) score -= 10;
    }

    score = Math.max(5, Math.min(100, Math.round(score)));

    const bar = document.getElementById('bar-transp');
    const badge = document.getElementById('transp-badge');
    const detail = document.getElementById('transp-detail');
    if (!bar || !badge || !detail) return;

    bar.style.width = `${score}%`;
    const morNote = visM !== null
        ? ` • Meraná dohľ. ${visM >= 1000 ? (visM / 1000).toFixed(1) + ' km' : Math.round(visM) + ' m'}`
        : '';

    if (score >= 75) {
        badge.textContent = 'Výborná';
        badge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300';
        bar.className = 'h-full bg-emerald-400 rounded-full transition-all';
        detail.textContent = `Suchý stĺpec vzduchu, výborný kontrast na DSO${morNote}.`;
    } else if (score >= 45) {
        badge.textContent = 'Priemerná';
        badge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300';
        bar.className = 'h-full bg-amber-400 rounded-full transition-all';
        detail.textContent = (cirrus > 30
            ? 'Mierny vysoký zákal (cirrus / vlhkosť v 250 hPa)'
            : 'Vyššia vlhkosť v spodnej vrstve (925 hPa) mierne znižuje kontrast') + morNote + '.';
    } else {
        badge.textContent = 'Slabá / Zákal';
        badge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300';
        bar.className = 'h-full bg-rose-500 rounded-full transition-all';
        detail.textContent = (visM !== null && visM < 1500
            ? 'Hmla priamo na stanici SHMÚ'
            : lowCloud >= 70 || (rh925 ?? 0) >= 95
                ? 'Vysoká vlhkosť v hraničnej vrstve / nízka inverzia'
                : 'Hustá riasa a vlhký vzduch tlmia slabé objekty') + morNote + '.';
    }
}
