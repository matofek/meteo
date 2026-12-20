let bannerTimer = null;

export function showBanner(message, type = 'info') {
    const el = document.getElementById('status-banner');
    if (!el) return;

    const styles = {
        info:    'bg-sky-500/15 border-sky-500/40 text-sky-200',
        success: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200',
        warning: 'bg-amber-500/15 border-amber-500/40 text-amber-200',
        error:   'bg-rose-500/15 border-rose-500/40 text-rose-200'
    };

    el.className = `px-3.5 py-2 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 transition ${styles[type] || styles.info}`;
    el.textContent = message;
    el.classList.remove('hidden');

    if (bannerTimer) clearTimeout(bannerTimer);
    if (type !== 'error') {
        bannerTimer = setTimeout(() => {
            el.classList.add('hidden');
        }, 4200);
    }
}

export function setPresetActive(activeKey) {
    document.querySelectorAll('.preset-btn').forEach(btn => {
        const isAct = btn.dataset.preset === activeKey;
        btn.className = isAct
            ? 'preset-btn px-2.5 py-1.5 rounded-xl bg-sky-500/20 border border-sky-400/50 text-xs font-semibold text-sky-200 transition'
            : 'preset-btn px-2.5 py-1.5 rounded-xl bg-slatecard border border-slateborder text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-white transition';
    });
}

export function formatTimeHM(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '--:--';
    return date.toLocaleTimeString('sk-SK', {
        timeZone: 'Europe/Bratislava',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    });
}

export function formatDateTimeSK(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '--';
    return date.toLocaleString('sk-SK', {
        timeZone: 'Europe/Bratislava',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    });
}

export function calcAstroIndex(cloudTotal, cloudLow, dewSpread, windMs) {
    const cc = Math.max(0, Math.min(100, Number(cloudTotal) || 0));
    const cl = Math.max(0, Math.min(100, Number(cloudLow) || 0));
    const spread = Math.max(0, Number(dewSpread) || 0);
    const wind = Math.max(0, Number(windMs) || 0);

    // Oblačnosť má najväčšiu váhu (nízka oblačnosť/hmla je pre astro kritická)
    let score = 100 - cc * 0.72 - cl * 0.22;

    // Penalizácia za riziko rosenia optiky
    if (spread < 1.0) score -= 18;
    else if (spread < 2.0) score -= 10;
    else if (spread < 3.0) score -= 4;

    // Penalizácia za vietor (stabilita montáže)
    if (wind > 8) score -= 22;
    else if (wind > 5) score -= (wind - 5) * 5;
    else if (wind > 3) score -= (wind - 3) * 2;

    return Math.max(0, Math.min(100, Math.round(score)));
}
