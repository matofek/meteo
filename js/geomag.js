export async function fetchKpIndex() {
    const kpValEl = document.getElementById('val-kp');
    const kpTimeEl = document.getElementById('val-kp-time');
    const kpBadgeEl = document.getElementById('kp-storm-badge');
    const kpSkEl = document.getElementById('kp-aurora-sk');
    const kpBarEl = document.getElementById('bar-kp');

    try {
        const res = await fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json');
        if (!res.ok) throw new Error('NOAA HTTP ' + res.status);
        const rows = await res.json();
        if (!Array.isArray(rows) || rows.length === 0) throw new Error('Prázdne Kp dáta');

        let kp = NaN;
        let timeTag = '';
        for (let i = rows.length - 1; i >= 0; i--) {
            const row = rows[i];
            let rawKp, rawTime = '';
            if (Array.isArray(row)) {
                rawTime = row[0]; rawKp = row[1];
            } else if (row && typeof row === 'object') {
                rawTime = row.time_tag ?? row.time ?? '';
                rawKp = row.Kp ?? row.kp ?? row.kp_index ?? row.estimated_kp;
            }
            const parsed = parseFloat(rawKp);
            if (Number.isFinite(parsed)) {
                kp = parsed;
                timeTag = String(rawTime || '');
                break;
            }
        }
        if (!Number.isFinite(kp)) throw new Error('Neplatný Kp');

        kpValEl.textContent = kp.toFixed(1);
        const timeMatch = timeTag.match(/(\d{2}:\d{2})/);
        kpTimeEl.textContent = timeMatch ? timeMatch[1] : '--:--';
        kpBarEl.style.width = `${Math.min(100, Math.max(5, (kp / 9) * 100))}%`;

        if (kp >= 6) {
            kpBadgeEl.textContent = kp >= 7 ? 'G3+ Silná búrka' : 'G2 Búrka';
            kpBadgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300';
            kpBarEl.className = 'h-full bg-rose-500 rounded-full transition-all';
            kpSkEl.textContent = 'Šanca na polárnu žiaru nad SK!';
        } else if (kp >= 5) {
            kpBadgeEl.textContent = 'G1 Slabá búrka';
            kpBadgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300';
            kpBarEl.className = 'h-full bg-amber-400 rounded-full transition-all';
            kpSkEl.textContent = 'Zvýšená aktivita, fotogenické k S obzoru.';
        } else if (kp >= 4) {
            kpBadgeEl.textContent = 'Aktívne';
            kpBadgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-500/40 text-sky-300';
            kpBarEl.className = 'h-full bg-sky-400 rounded-full transition-all';
            kpSkEl.textContent = 'Mierne aktívne, na SK zatiaľ bez žiary.';
        } else {
            kpBadgeEl.textContent = 'Kľudné';
            kpBadgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300';
            kpBarEl.className = 'h-full bg-emerald-400 rounded-full transition-all';
            kpSkEl.textContent = 'Pokojné geomagnetické pole.';
        }
    } catch (err) {
        console.error('Chyba NOAA Kp-index:', err);
        kpValEl.textContent = '--';
        kpTimeEl.textContent = '--:--';
        kpBadgeEl.textContent = 'Nedostupné';
        kpBadgeEl.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-obsidian border border-slateborder text-slate-400';
        kpSkEl.textContent = 'NOAA SWPC dočasne neodpovedá.';
    }
}
