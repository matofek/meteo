const NOAA_KP_URL = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json';

export async function fetchKpIndex() {
    const valEl = document.getElementById('val-kp');
    const badgeEl = document.getElementById('kp-badge');
    const barEl = document.getElementById('bar-kp');
    const noteEl = document.getElementById('kp-note');

    try {
        const res = await fetch(NOAA_KP_URL);
        if (!res.ok) throw new Error('NOAA Kp HTTP ' + res.status);
        const rows = await res.json();
        if (!Array.isArray(rows) || rows.length < 2) throw new Error('Prázdne NOAA Kp dáta');

        const last = rows[rows.length - 1];
        const kp = parseFloat(last[1]);
        if (Number.isNaN(kp)) throw new Error('Neplatná hodnota Kp');

        if (valEl) valEl.textContent = kp.toFixed(1);
        if (barEl) barEl.style.width = `${Math.min(100, Math.round((kp / 9) * 100))}%`;

        if (badgeEl && barEl && noteEl) {
            if (kp >= 6) {
                badgeEl.textContent = 'Búrka (G2+)';
                badgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 animate-pulse';
                barEl.className = 'h-full bg-emerald-400 rounded-full transition-all';
                noteEl.textContent = 'Šanca na polárnu žiaru nad severným obzorom SR!';
            } else if (kp >= 4) {
                badgeEl.textContent = 'Zvýšená aktivita';
                badgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300';
                barEl.className = 'h-full bg-amber-400 rounded-full transition-all';
                noteEl.textContent = 'Mierne nepokojné magnetické pole (pre 48.7°N zvyčajne treba Kp ≥ 6).';
            } else {
                badgeEl.textContent = 'Pokojná';
                badgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-700/70 border border-slate-600 text-slate-300';
                barEl.className = 'h-full bg-sky-400 rounded-full transition-all';
                noteEl.textContent = 'Geomagnetické pole je pokojné (bez polárnej žiary v SR).';
            }
        }
    } catch (err) {
        console.error('NOAA Kp chyba:', err);
        if (valEl) valEl.textContent = '--';
        if (badgeEl) badgeEl.textContent = 'Nedostupné';
    }
}
