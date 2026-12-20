export const PRESETS = {
    kosice:   { name: 'Košice',         lat: 48.7164, lon: 21.2611 },
    idka:     { name: 'Idka',           lat: 48.7428, lon: 20.9964 },
    kojsovka: { name: 'Kojšovská hoľa', lat: 48.7825, lon: 20.9875 },
    presov:   { name: 'Prešov',         lat: 48.9984, lon: 21.2339 },
    svidnik:  { name: 'Svidník',        lat: 49.3078, lon: 21.5686 },
    poprad:   { name: 'Poprad',         lat: 49.0510, lon: 20.2954 }
};

export const RAD = Math.PI / 180;
export const DEG = 180 / Math.PI;
export const SYNODIC_MONTH = 29.530588853;

export const state = {
    currentLoc: { ...PRESETS.kosice },
    hourlyData: null,
    dailyData: null,
    forecastRange: '48h', // '48h' | '7d' | 'day:0'..'day:6'
    latestCurrentWeather: null,
    latestJetStreamMs: null,
    activeLayerType: 'radar' // 'radar' | 'sat' | 'wind'
};
