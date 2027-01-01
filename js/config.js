export const PRESETS = {
    kosice:   { key: 'kosice',   name: 'Košice',         lat: 48.7164, lon: 21.2611 },
    idka:     { key: 'idka',     name: 'Idka',           lat: 48.7450, lon: 20.9960 },
    kojsovka: { key: 'kojsovka', name: 'Kojšovská hoľa', lat: 48.7822, lon: 20.9875 },
    presov:   { key: 'presov',   name: 'Prešov',         lat: 48.9984, lon: 21.2339 },
    svidnik:  { key: 'svidnik',  name: 'Svidník',        lat: 49.3082, lon: 21.5703 },
    poprad:   { key: 'poprad',   name: 'Poprad',         lat: 49.0614, lon: 20.2979 }
};

export const ALADIN_DATA_URL = './data/aladin.json';
export const ALADIN_CLOUDS_URL = './data/aladin_clouds.png';

export const RAD = Math.PI / 180;
export const DEG = 180 / Math.PI;
export const SYNODIC_MONTH = 29.530588853;

function loadSavedAstroMode() {
    try {
        return localStorage.getItem('astrometeo_mode') === 'nb' ? 'nb' : 'lrgb';
    } catch {
        return 'lrgb';
    }
}

export const state = {
    currentLoc: { ...PRESETS.kosice },
    resolvedLocKey: 'kosice',
    resolvedLocDistanceKm: 0,
    aladinData: null,
    aladinMeta: null,
    hourlyData: null,
    dailyData: null,
    forecastRange: '48h', // '48h' | '72h' | 'day:0'..'day:3'
    astroMode: loadSavedAstroMode(), // 'lrgb' | 'nb'
    latestCurrentWeather: null,
    latestJetStreamMs: null,
    latestWindShearMs: null,
    activeLayerType: 'clouds' // 'clouds' | 'radar' | 'sat' | 'wind'
};
