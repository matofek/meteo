let bannerTimer = null;

export function showBanner(message, type = 'info') {
    const el = document.getElementById('status-banner');
    if (!el) return;

    const styles = {
        info:    'bg-[#251f20]/90 border-[#e7b18f]/35 text-stone-100',
        success: 'bg-emerald-950/85 border-emerald-500/40 text-emerald-200',
        warning: 'bg-amber-950/85 border-amber-500/40 text-amber-200',
        error:   'bg-rose-950/90 border-rose-500/45 text-rose-200'
    };

    el.className = `px-3.5 py-2 rounded-2xl border backdrop-blur-md text-xs font-medium flex items-center justify-between gap-2 transition ${styles[type] || styles.info}`;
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
        const isAct = Boolean(activeKey) && btn.dataset.preset === activeKey;
        btn.classList.toggle('is-active', isAct);
        if (!isAct) btn.classList.remove('accent-chip');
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

export function formatDateShortSK(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '--';
    return date.toLocaleDateString('sk-SK', {
        timeZone: 'Europe/Bratislava',
        day: 'numeric',
        month: 'numeric'
    });
}

export function calcAstroIndex(cloudTotal, cloudLow, dewSpread, windMs, moonOpts = null) {
    const cc = Math.max(0, Math.min(100, Number(cloudTotal) || 0));
    const cl = Math.max(0, Math.min(100, Number(cloudLow) || 0));
    const spread = Math.max(0, Number(dewSpread) || 0);
    const wind = Math.max(0, Number(windMs) || 0);

    let score = 100 - cc * 0.72 - cl * 0.22;

    if (spread < 1.0) score -= 18;
    else if (spread < 2.0) score -= 10;
    else if (spread < 3.0) score -= 4;

    if (wind > 8) score -= 22;
    else if (wind > 5) score -= (wind - 5) * 5;
    else if (wind > 3) score -= (wind - 3) * 2;

    if (moonOpts && typeof moonOpts.altDeg === 'number' && moonOpts.altDeg > -2) {
        const illumPct = Math.max(0, Math.min(100, Number(moonOpts.illumPct) || 0));
        const altFactor = Math.max(0, Math.min(1, (moonOpts.altDeg + 2) / 32));
        const illumFactor = Math.pow(illumPct / 100, 1.35);
        const maxPenalty = moonOpts.mode === 'nb' ? 14 : 52;
        score -= maxPenalty * altFactor * illumFactor;
    }

    return Math.max(0, Math.min(100, Math.round(score)));
}
