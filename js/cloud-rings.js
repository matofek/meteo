export function renderCloudRings(total, low, mid, high) {
    const wrap = document.getElementById('cloud-rings-wrap');
    if (!wrap) return;

    const clamp = v => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
    const t = clamp(total);
    const l = clamp(low);
    const m = clamp(mid);
    const h = clamp(high);

    const size = 184;
    const cx = size / 2;
    const cy = size / 2;
    const stroke = 8;

    // Väčší vnútorný otvor, aby stredový údaj "dýchal"
    const rings = [
        { r: 82, pct: l, color: '#98584b', track: 'rgba(152, 88, 75, 0.14)' },
        { r: 69, pct: m, color: '#c48367', track: 'rgba(196, 131, 103, 0.14)' },
        { r: 56, pct: h, color: '#e7b18f', track: 'rgba(231, 177, 143, 0.14)' }
    ];

    const arcs = rings.map(ring => {
        const circ = 2 * Math.PI * ring.r;
        const dash = (ring.pct / 100) * circ;
        return `
            <circle cx="${cx}" cy="${cy}" r="${ring.r}" fill="none" stroke="${ring.track}" stroke-width="${stroke}"/>
            <circle cx="${cx}" cy="${cy}" r="${ring.r}" fill="none"
                stroke="${ring.color}" stroke-width="${stroke}" stroke-linecap="round"
                stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}"
                transform="rotate(-90 ${cx} ${cy})"
                style="transition: stroke-dasharray 0.55s ease;"/>
        `;
    }).join('');

    wrap.innerHTML = `
        <svg class="w-[184px] h-[184px] block" viewBox="0 0 ${size} ${size}" role="img" aria-label="Celková oblačnosť ${t}%">
            ${arcs}
            <text x="${cx}" y="${cy - 1}" text-anchor="middle" fill="#fff7f1"
                font-family="'Funnel Display', 'Funnel Sans', sans-serif" font-size="30" font-weight="700">${t}%</text>
            <text x="${cx}" y="${cy + 17}" text-anchor="middle" fill="rgba(231,177,143,0.78)"
                font-family="'Funnel Sans', sans-serif" font-size="9.5" font-weight="600" letter-spacing="0.16em">CELKOVÁ</text>
        </svg>
    `;
}
