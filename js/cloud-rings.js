export function renderCloudRings(total, low, mid, high) {
    const wrap = document.getElementById('cloud-rings-wrap');
    if (!wrap) return;

    const clamp = v => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
    const t = clamp(total);
    const l = clamp(low);
    const m = clamp(mid);
    const h = clamp(high);

    const cx = 86, cy = 86;
    const rings = [
        { r: 70, pct: l, color: '#98584b', glow: 'rgba(152,88,75,0.45)',  label: 'Nízka' },
        { r: 54, pct: m, color: '#c48367', glow: 'rgba(196,131,103,0.4)', label: 'Stredná' },
        { r: 38, pct: h, color: '#e7b18f', glow: 'rgba(231,177,143,0.35)', label: 'Vysoká' }
    ];

    const arcs = rings.map(ring => {
        const circ = 2 * Math.PI * ring.r;
        const dash = (ring.pct / 100) * circ;
        return `
            <circle cx="${cx}" cy="${cy}" r="${ring.r}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="11"/>
            <circle cx="${cx}" cy="${cy}" r="${ring.r}" fill="none"
                stroke="${ring.color}" stroke-width="11" stroke-linecap="round"
                stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}"
                transform="rotate(-90 ${cx} ${cy})"
                style="filter: drop-shadow(0 0 6px ${ring.glow}); transition: stroke-dasharray 0.55s ease;"/>
        `;
    }).join('');

    wrap.innerHTML = `
        <svg class="w-[172px] h-[172px]" viewBox="0 0 172 172" role="img" aria-label="Celková oblačnosť ${t}%">
            ${arcs}
            <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="#ffffff" font-family="JetBrains Mono, monospace" font-size="28" font-weight="800">${t}%</text>
            <text x="${cx}" y="${cy + 14}" text-anchor="middle" fill="#c9b8ae" font-family="Inter, sans-serif" font-size="10" font-weight="500" letter-spacing="0.06em">CELKOVÁ</text>
        </svg>
    `;
}
