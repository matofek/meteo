const NOAA_ENDPOINTS = [
    'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json',
    'https://services.swpc.noaa.gov/json/planetary_k_index_1m.json'
];

function extractLatestKp(rows) {
    if (!Array.isArray(rows) || !rows.length) return null;

    // Formát 1: pole polí [["time_tag","Kp",...], ["2026-12-21 18:00:00.000","2.33",...]]
    if (Array.isArray(rows[0])) {
        const header = rows[0].map(h => String(h).toLowerCase());
        const kpIdx = header.findIndex(h => h === 'kp' || h.includes('kp'));
        const timeIdx = header.findIndex(h => h.includes('time'));
        const colKp = kpIdx >= 0 ? kpIdx : 1;

        for (let i = rows.length - 1; i >= 1; i--) {
            const val = parseFloat(rows[i]?.[colKp]);
            if (!Number.isNaN(val)) {
                return { kp: val, timeTag: timeIdx >= 0 ? rows[i][timeIdx] : null };
            }
        }
        return null;
    }

    // Formát 2: pole objektov [{ time_tag, kp_index / estimated_kp, ... }]
    for (let i = rows.length - 1; i >= 0; i--) {
        const r = rows[i];
        if (!r || typeof r !== 'object') continue;
        const raw = r.kp_index ?? r.estimated_kp ?? r.Kp ?? r.kp;
        const val = parseFloat(raw);
        if (!Number.isNaN(val)) {
            return { kp: val, timeTag: r.time_tag || null };
        }
    }
    return null;
}

export async function fetchKpIndex() {
    const valEl = document.getElementById('val-kp');
    const badgeEl = document.getElementById('kp-badge');
    const barEl = document.getElementById('bar-kp');
    const noteEl = document.getElementById('kp-note');

    let result = null;
    for (const url of NOAA_ENDPOINTS) {
        try {
            const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
            if (!res.ok) continue;
            const json = await res.json();
            result = extractLatestKp(json);
            if (result !== null) break;
        } catch (err) {
            console.warn('Kp endpoint zlyhal:', url, err);
        }
    }

    if (!result) {
        if (valEl) valEl.textContent = '--';
        if (badgeEl) {
            badgeEl.textContent = 'Offline';
            badgeEl.className = 'text-[10px] font-mono px-2.5 py-0.5 rounded-full glass-pill text-stone-300';
        }
        if (noteEl) noteEl.textContent = 'NOAA SWPC dočasne nedostupné (CORS alebo výpadok).';
        return;
    }

    const { kp, timeTag } = result;
    const pct = Math.max(4, Math.min(100, Math.round((kp / 9) * 100)));
    if (valEl) valEl.textContent = kp.toFixed(1);
    if (barEl) barEl.style.width = `${pct}%`;

    const timeSuffix = timeTag ? ` • ${String(timeTag).slice(11, 16)} UTC` : '';

    if (badgeEl && barEl && noteEl) {
        if (kp >= 6) {
            badgeEl.textContent = 'Búrka (G2+)';
            badgeEl.className = 'text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 animate-pulse';
            barEl.className = 'h-full bg-emerald-400 rounded-full transition-all';
            noteEl.textContent = `Šanca na polárnu žiaru nad SR!${timeSuffix}`;
        } else if (kp >= 4) {
            badgeEl.textContent = 'Zvýšená';
            badgeEl.className = 'text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200';
            barEl.className = 'h-full bg-amber-400 rounded-full transition-all';
            noteEl.textContent = `Mierne nepokojné pole (pre 48.7°N treba Kp ≥ 6)${timeSuffix}.`;
        } else {
            badgeEl.textContent = 'Pokojná';
            badgeEl.className = 'text-[10px] font-mono px-2.5 py-0.5 rounded-full glass-pill text-stone-200';
            barEl.className = 'h-full bg-[#c48367] rounded-full transition-all';
            noteEl.textContent = `Geomagnetické pole je pokojné${timeSuffix}.`;
        }
    }
}
