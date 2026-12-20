export function showBanner(msg, type = 'info') {
    const el = document.getElementById('status-banner');
    if (!el) return;
    el.textContent = msg;
    el.className = 'rounded-xl px-4 py-2 text-xs font-medium border block ';
    if (type === 'error') el.className += 'bg-rose-950/50 border-rose-500/40 text-rose-200';
    else if (type === 'success') el.className += 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200';
    else el.className += 'bg-sky-950/50 border-sky-500/40 text-sky-200';
    setTimeout(() => el.classList.add('hidden'), 5000);
}

export function setPresetActive(key) {
    document.querySelectorAll('.preset-btn').forEach(btn => {
        if (btn.dataset.preset === key) {
            btn.className = 'preset-btn shrink-0 px-2.5 py-1 rounded-full text-xs font-medium bg-sky-500/20 text-sky-300 border border-sky-500/40 transition';
        } else {
            btn.className = 'preset-btn shrink-0 px-2.5 py-1 rounded-full text-xs font-medium bg-slatecard text-slate-300 border border-slateborder hover:border-slate-500 transition';
        }
    });
}

export function formatTimeHM(date) {
    if (!date || isNaN(date.getTime())) return '--:--';
    return date.toLocaleTimeString('sk-SK', { hour: '2-digit', minute: '2-digit' });
}

export function formatDateShort(date) {
    if (!date || isNaN(date.getTime())) return '--.-- --:--';
    const d = String(date.getDate()).padStart(2, '0');
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return `${d}.${m}. ${hh}:${mm}`;
}

export function calcAstroIndex(cloudTotal, cloudLow, dewSpread, windMs) {
    let score = 100 - (cloudTotal * 0.65) - (cloudLow * 0.25);
    if (dewSpread <= 1) score -= 12;
    else if (dewSpread <= 2) score -= 6;
    if (windMs > 8) score -= 10;
    else if (windMs > 5) score -= 5;
    return Math.max(0, Math.min(100, Math.round(score)));
}
