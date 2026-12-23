const SVG_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export const WEATHER_ICONS = {
    'clear-day': `<circle cx="12" cy="12" r="4.1"/><line x1="18.90" y1="12.00" x2="21.00" y2="12.00"/><line x1="16.88" y1="16.88" x2="18.36" y2="18.36"/><line x1="12.00" y1="18.90" x2="12.00" y2="21.00"/><line x1="7.12" y1="16.88" x2="5.64" y2="18.36"/><line x1="5.10" y1="12.00" x2="3.00" y2="12.00"/><line x1="7.12" y1="7.12" x2="5.64" y2="5.64"/><line x1="12.00" y1="5.10" x2="12.00" y2="3.00"/><line x1="16.88" y1="7.12" x2="18.36" y2="5.64"/>`,
    'clear-night': `<path d="M 11.18 5.81 A 6.60 6.60 0 1 0 18.01 13.97 A 5.40 5.40 0 0 1 11.18 5.81 Z"/><path d="M18.2 4.8v3.2M16.6 6.4h3.2"/>`,
    'partly-cloudy-day': `<path d="M 13.02 10.51 A 3.10 3.10 0 1 1 14.62 11.82"/><line x1="12.26" y1="5.06" x2="11.27" y2="4.07"/><line x1="15.80" y1="3.60" x2="15.80" y2="2.20"/><line x1="19.34" y1="5.06" x2="20.33" y2="4.07"/><line x1="20.80" y1="8.60" x2="22.20" y2="8.60"/><path d="M 6.76 17.50 H 13.55 A 2.75 2.75 0 0 0 13.40 12.00 A 3.61 3.61 0 0 0 6.24 12.74 A 2.41 2.41 0 0 0 6.76 17.50 Z"/>`,
    'partly-cloudy-night': `<path d="M 15.96 4.50 A 3.70 3.70 0 1 0 19.69 9.11 A 3.00 3.00 0 0 1 15.96 4.50 Z"/><path d="M 6.76 17.50 H 13.55 A 2.75 2.75 0 0 0 13.40 12.00 A 3.61 3.61 0 0 0 6.24 12.74 A 2.41 2.41 0 0 0 6.76 17.50 Z"/>`,
    'cloudy': `<path d="M 7.92 16.00 H 15.98 A 3.26 3.26 0 0 0 15.80 9.48 A 4.28 4.28 0 0 0 7.31 10.35 A 2.86 2.86 0 0 0 7.92 16.00 Z"/>`,
    'overcast': `<path d="M 10.82 8.48 A 3.36 3.36 0 0 1 17.28 8.98 A 2.56 2.56 0 0 1 17.42 14.10 H 16.68"/><path d="M 6.70 17.20 H 13.81 A 2.88 2.88 0 0 0 13.65 11.44 A 3.78 3.78 0 0 0 6.16 12.22 A 2.52 2.52 0 0 0 6.70 17.20 Z"/>`,
    'fog': `<path d="M4.5 7.5h15M6.5 11.5h13M4.5 15.5h11.5M8.5 19.5h10"/>`,
    'drizzle': `<path d="M 8.08 14.30 H 15.82 A 3.14 3.14 0 0 0 15.65 8.03 A 4.12 4.12 0 0 0 7.49 8.88 A 2.74 2.74 0 0 0 8.08 14.30 Z"/><path d="M8.5 17.4v.3M12 17.4v.3M15.5 17.4v.3M10.25 20.3v.3M13.75 20.3v.3" stroke-width="2.0"/>`,
    'rain-light': `<path d="M 8.08 14.30 H 15.82 A 3.14 3.14 0 0 0 15.65 8.03 A 4.12 4.12 0 0 0 7.49 8.88 A 2.74 2.74 0 0 0 8.08 14.30 Z"/><path d="M9.8 17.1l-1.2 3.3M15.0 17.1l-1.2 3.3"/>`,
    'rain-heavy': `<path d="M 8.08 14.30 H 15.82 A 3.14 3.14 0 0 0 15.65 8.03 A 4.12 4.12 0 0 0 7.49 8.88 A 2.74 2.74 0 0 0 8.08 14.30 Z"/><path d="M8.4 17.0l-1.4 3.9M12.3 17.0l-1.4 3.9M16.2 17.0l-1.4 3.9"/>`,
    'thunderstorm': `<path d="M 9.35 14.30 H 8.08 A 2.74 2.74 0 0 1 7.49 8.88 A 4.12 4.12 0 0 1 15.65 8.03 A 3.14 3.14 0 0 1 15.82 14.30 H 14.60"/><path d="M12.9 11.2l-2.3 4.8h2.6l-1.9 5.0"/>`,
    'snow': `<path d="M 8.08 14.30 H 15.82 A 3.14 3.14 0 0 0 15.65 8.03 A 4.12 4.12 0 0 0 7.49 8.88 A 2.74 2.74 0 0 0 8.08 14.30 Z"/><path d="M 7.80 16.90 v 3.00 M 6.50 17.65 l 2.60 1.50 M 6.50 19.15 l 2.60 -1.50 M 16.20 16.90 v 3.00 M 14.90 17.65 l 2.60 1.50 M 14.90 19.15 l 2.60 -1.50 M 12.00 19.10 v 3.00 M 10.70 19.85 l 2.60 1.50 M 10.70 21.35 l 2.60 -1.50" stroke-width="1.2"/>`,
    'sleet': `<path d="M 8.08 14.30 H 15.82 A 3.14 3.14 0 0 0 15.65 8.03 A 4.12 4.12 0 0 0 7.49 8.88 A 2.74 2.74 0 0 0 8.08 14.30 Z"/><path d="M8.6 17.0l-1.2 3.6M16.2 17.0l-1.2 3.6"/><path d="M 12.00 17.85 v 3.10 M 10.66 18.62 l 2.68 1.55 M 10.66 20.17 l 2.68 -1.55" stroke-width="1.2"/>`,
    'ice': `<path d="M 8.08 14.30 H 15.82 A 3.14 3.14 0 0 0 15.65 8.03 A 4.12 4.12 0 0 0 7.49 8.88 A 2.74 2.74 0 0 0 8.08 14.30 Z"/><path d="M8.7 16.5l1.15 1.7-1.15 1.7-1.15-1.7zM15.3 16.5l1.15 1.7-1.15 1.7-1.15-1.7z" stroke-width="1.35"/><path d="M4.5 21.8h15"/>`
};

export function renderWeatherIcon(key, className = 'w-8 h-8') {
    const inner = WEATHER_ICONS[key] || WEATHER_ICONS['cloudy'];
    return `<svg class="${className}" ${SVG_ATTRS}>${inner}</svg>`;
}

export function resolveWeatherState({
    cloudTotal = 0,
    cloudLow = 0,
    precipMm = 0,
    tempC = 10,
    dewSpread = 5,
    visibilityM = null,
    isDay = true,
    isThunder = false,
    isFreezing = false
} = {}) {
    if (isThunder) return { icon: 'thunderstorm', label: 'Búrka' };
    if (isFreezing) {
        return { icon: 'ice', label: precipMm >= 0.1 ? 'Mrznúci dážď' : 'Poľadovica' };
    }
    if (precipMm >= 0.1) {
        if (tempC <= 0.5) return { icon: 'snow', label: precipMm >= 1.5 ? 'Silné sneženie' : 'Sneženie' };
        if (tempC <= 2.2) return { icon: 'sleet', label: 'Dážď so snehom' };
        if (precipMm < 0.4) return { icon: 'drizzle', label: 'Mrholenie' };
        if (precipMm < 2.5) return { icon: 'rain-light', label: 'Mierny dážď' };
        return { icon: 'rain-heavy', label: 'Silný dážď' };
    }
    if ((visibilityM !== null && visibilityM < 1000) || (dewSpread <= 0.5 && cloudLow >= 80)) {
        return { icon: 'fog', label: cloudLow >= 80 ? 'Hmla / nízka oblačnosť' : 'Hmla' };
    }
    if (cloudTotal < 20) return { icon: isDay ? 'clear-day' : 'clear-night', label: 'Jasno' };
    if (cloudTotal < 55) return { icon: isDay ? 'partly-cloudy-day' : 'partly-cloudy-night', label: 'Polojasno' };
    if (cloudTotal < 88) return { icon: 'cloudy', label: 'Oblačno' };
    return { icon: 'overcast', label: 'Zamračené' };
}