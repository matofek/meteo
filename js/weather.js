import { state } from './config.js';
import { showBanner, formatTimeHM, calcAstroIndex } from './ui.js';
import { WindModule, degToCardinal } from './wind.js';
import { drawForecastChart } from './chart.js';
import { renderForecastModule } from './forecast.js';

export async function fetchWeather() {
    document.getElementById('current-location-label').textContent = `${state.currentLoc.name} • Načítavam...`;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${state.currentLoc.lat}&longitude=${state.currentLoc.lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,dew_point_2m,precipitation,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,surface_pressure,wind_speed_10m,wind_gusts_10m,wind_direction_10m,visibility&hourly=temperature_2m,dew_point_2m,precipitation_probability,precipitation,cloud_cover,cloud_cover_low,cloud_cover_high,wind_speed_10m,surface_pressure,visibility&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,sunrise,sunset&wind_speed_unit=ms&timezone=Europe%2FBratislava&forecast_days=7`;

    try {
        const res = await fetch(url);
        if (!res.ok) throw new Error('Open-Meteo HTTP ' + res.status);
        const data = await res.json();
        state.latestCurrentWeather = data.current;
        state.hourlyData = data.hourly;
        state.dailyData = data.daily;

        renderCurrentWeather(data.current);
        updateTransparencyCard(data.current);
        updateSeeingCard();
        drawForecastChart();
        renderForecastModule();

        document.getElementById('current-location-label').textContent = `${state.currentLoc.name} • ${state.currentLoc.lat.toFixed(2)}°N ${state.currentLoc.lon.toFixed(2)}°E`;
        document.getElementById('val-updated').textContent = `Aktualizované: ${formatTimeHM(new Date())}`;
        document.getElementById('data-source-badge').textContent = 'Open-Meteo';
    } catch (err) {
        console.error(err);
        document.getElementById('current-location-label').textContent = `${state.currentLoc.name} • ${state.currentLoc.lat.toFixed(2)}°N ${state.currentLoc.lon.toFixed(2)}°E`;
        showBanner('Nepodarilo sa načítať aktuálne počasie. Skontrolujte pripojenie.', 'error');
    }
}

function renderCurrentWeather(c) {
    if (!c) return;
    const temp = typeof c.temperature_2m === 'number' ? c.temperature_2m : 0;
    const apparent = typeof c.apparent_temperature === 'number' ? c.apparent_temperature : temp;
    const dewPoint = typeof c.dew_point_2m === 'number' ? c.dew_point_2m : temp;
    const dewSpread = Math.max(0, temp - dewPoint);
    const humidity = typeof c.relative_humidity_2m === 'number' ? Math.round(c.relative_humidity_2m) : 0;
    const wind = typeof c.wind_speed_10m === 'number' ? c.wind_speed_10m : 0;
    const pressure = typeof c.surface_pressure === 'number' ? Math.round(c.surface_pressure) : 0;

    const cloudTotal = Math.round(c.cloud_cover ?? 0);
    const cloudLow = Math.round(c.cloud_cover_low ?? 0);
    const cloudMid = Math.round(c.cloud_cover_mid ?? 0);
    const cloudHigh = Math.round(c.cloud_cover_high ?? 0);

    document.getElementById('val-temp').textContent = `${temp.toFixed(1)}°C`;
    document.getElementById('val-apparent').textContent = `Pocit. ${apparent.toFixed(1)}°C`;
    document.getElementById('val-dewpoint').textContent = `${dewPoint.toFixed(1)}°C`;
    document.getElementById('val-dew-spread').textContent = dewSpread.toFixed(1);
    document.getElementById('val-humidity').textContent = `${humidity}%`;
    document.getElementById('val-wind').textContent = `${wind.toFixed(1)} m/s`;
    document.getElementById('val-pressure').textContent = `${pressure} hPa`;

    const windDirEl = document.getElementById('val-wind-dir');
    if (windDirEl) {
        const dirDeg = typeof c.wind_direction_10m === 'number' ? c.wind_direction_10m : null;
        if (dirDeg !== null) {
            const card = degToCardinal(dirDeg);
            const flowRot = Math.round((dirDeg + 180) % 360);
            windDirEl.innerHTML = `<svg class="w-2.5 h-2.5 inline-block" style="transform: rotate(${flowRot}deg)" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2L19 21l-7-4-7 4 7-19z"/></svg><span>${card} ${Math.round(dirDeg)}°</span>`;
        } else {
            windDirEl.textContent = '--';
        }
    }
    WindModule.updateHudFromCurrent(c);

    document.getElementById('val-cloud-total-badge').textContent = `${cloudTotal}%`;
    document.getElementById('val-cloud-total').textContent = `${cloudTotal}%`;
    document.getElementById('bar-cloud-total').style.width = `${cloudTotal}%`;
    document.getElementById('val-cloud-low').textContent = `${cloudLow}%`;
    document.getElementById('bar-cloud-low').style.width = `${cloudLow}%`;
    document.getElementById('val-cloud-mid').textContent = `${cloudMid}%`;
    document.getElementById('bar-cloud-mid').style.width = `${cloudMid}%`;
    document.getElementById('val-cloud-high').textContent = `${cloudHigh}%`;
    document.getElementById('bar-cloud-high').style.width = `${cloudHigh}%`;

    const dewBox = document.getElementById('dew-warning');
    const dewDot = document.getElementById('dew-dot');
    const dewText = document.getElementById('dew-status-text');
    if (dewSpread <= 1.5) {
        dewBox.className = 'mt-2.5 px-3 py-1.5 rounded-xl border border-rose-500/40 bg-rose-950/35 flex items-center justify-between text-xs';
        dewDot.className = 'w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse';
        dewText.className = 'font-semibold text-[11px] text-rose-300';
        dewText.textContent = 'RIZIKO ROSY';
    } else if (dewSpread <= 3.0) {
        dewBox.className = 'mt-2.5 px-3 py-1.5 rounded-xl border border-amber-500/40 bg-amber-950/30 flex items-center justify-between text-xs';
        dewDot.className = 'w-2.5 h-2.5 rounded-full bg-amber-400';
        dewText.className = 'font-semibold text-[11px] text-amber-300';
        dewText.textContent = 'POZOR NA ROSU';
    } else {
        dewBox.className = 'mt-2.5 px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-950/20 flex items-center justify-between text-xs';
        dewDot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-400';
        dewText.className = 'font-semibold text-[11px] text-emerald-300';
        dewText.textContent = 'OPTIKA SUCHÁ';
    }

    const score = calcAstroIndex(cloudTotal, cloudLow, dewSpread, wind);
    const scoreEl = document.getElementById('val-astro-score');
    const labelEl = document.getElementById('val-astro-label');
    scoreEl.textContent = `${score}%`;

    if (score >= 75) {
        scoreEl.className = 'mt-0.5 inline-flex items-center px-2.5 py-0.5 rounded-full text-sm font-bold font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';
        labelEl.textContent = 'Výborné na pozorovanie';
    } else if (score >= 45) {
        scoreEl.className = 'mt-0.5 inline-flex items-center px-2.5 py-0.5 rounded-full text-sm font-bold font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40';
        labelEl.textContent = 'Premenlivé podmienky';
    } else {
        scoreEl.className = 'mt-0.5 inline-flex items-center px-2.5 py-0.5 rounded-full text-sm font-bold font-mono bg-rose-500/20 text-rose-300 border border-rose-500/40';
        labelEl.textContent = 'Nevhodné / Zamračené';
    }
}

export async function fetchJetStream() {
    const url = `https://api.open-meteo.com/v1/gfs?latitude=${state.currentLoc.lat}&longitude=${state.currentLoc.lon}&hourly=wind_speed_250hPa&wind_speed_unit=ms&timezone=Europe%2FBratislava&forecast_days=1`;
    try {
        const res = await fetch(url);
        if (!res.ok) throw new Error('GFS HTTP ' + res.status);
        const data = await res.json();
        const times = data.hourly?.time || [];
        const speeds = data.hourly?.wind_speed_250hPa || [];
        const nowMs = Date.now();
        let bestIdx = 0, minDiff = Infinity;
        times.forEach((t, i) => {
            const diff = Math.abs(new Date(t).getTime() - nowMs);
            if (diff < minDiff && typeof speeds[i] === 'number') {
                minDiff = diff; bestIdx = i;
            }
        });
        state.latestJetStreamMs = typeof speeds[bestIdx] === 'number' ? speeds[bestIdx] : null;
        updateSeeingCard();
    } catch (err) {
        console.error('Jet stream chyba:', err);
        state.latestJetStreamMs = null;
        updateSeeingCard();
    }
}

export function updateSeeingCard() {
    const jetEl = document.getElementById('val-jetstream');
    const kmhEl = document.getElementById('val-jetstream-kmh');
    const arcsecEl = document.getElementById('val-seeing-arcsec');
    const gustsEl = document.getElementById('val-gusts');
    const badgeEl = document.getElementById('seeing-badge');
    const barEl = document.getElementById('bar-jetstream');

    const gusts = state.latestCurrentWeather?.wind_gusts_10m;
    gustsEl.textContent = typeof gusts === 'number' ? `${gusts.toFixed(1)} m/s` : '-- m/s';

    if (state.latestJetStreamMs === null) {
        jetEl.textContent = '-- m/s';
        kmhEl.textContent = '(-- km/h)';
        arcsecEl.textContent = '~--″';
        badgeEl.textContent = 'Nedostupné';
        return;
    }

    const jet = state.latestJetStreamMs;
    jetEl.textContent = `${jet.toFixed(1)} m/s`;
    kmhEl.textContent = `(${Math.round(jet * 3.6)} km/h)`;

    const gustPenalty = typeof gusts === 'number' ? Math.max(0, (gusts - 5) * 0.06) : 0;
    const seeing = Math.max(0.7, Math.min(4.0, 0.75 + (jet / 22) + gustPenalty));
    arcsecEl.textContent = `~${seeing.toFixed(1)}″`;

    const stabilityPct = Math.max(8, Math.min(100, Math.round(100 - (jet / 60) * 100)));
    barEl.style.width = `${stabilityPct}%`;

    if (jet < 20) {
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

function updateTransparencyCard(c) {
    if (!c) return;
    const visMeters = typeof c.visibility === 'number' ? c.visibility : 10000;
    const visKm = visMeters / 1000;
    const cirrus = Math.round(c.cloud_cover_high ?? 0);
    const hum = Math.round(c.relative_humidity_2m ?? 70);

    document.getElementById('val-visibility').textContent = visKm >= 24 ? '>24 km' : `${visKm.toFixed(1)} km`;
    document.getElementById('val-cirrus').textContent = `${cirrus}%`;

    let score = Math.min(100, (visKm / 24) * 100) - cirrus * 0.45;
    if (hum > 85) score -= (hum - 85) * 1.2;
    score = Math.max(5, Math.min(100, Math.round(score)));

    const bar = document.getElementById('bar-transp');
    const badge = document.getElementById('transp-badge');
    const detail = document.getElementById('transp-detail');
    bar.style.width = `${score}%`;

    if (score >= 75) {
        badge.textContent = 'Výborná';
        badge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300';
        bar.className = 'h-full bg-emerald-400 rounded-full transition-all';
        detail.textContent = 'Čistý vzduch, vhodné na deep-sky (DSO).';
    } else if (score >= 45) {
        badge.textContent = 'Priemerná';
        badge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300';
        bar.className = 'h-full bg-amber-400 rounded-full transition-all';
        detail.textContent = cirrus > 35 ? 'Mierny vysoký zákal (cirrus).' : 'Vyššia vlhkosť mierne znižuje kontrast.';
    } else {
        badge.textContent = 'Slabá / Zákal';
        badge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300';
        bar.className = 'h-full bg-rose-500 rounded-full transition-all';
        detail.textContent = visKm < 5 ? 'Hmla alebo nízka dohľadnosť.' : 'Hustá riasa / zákal tlmí slabé objekty.';
    }
}
