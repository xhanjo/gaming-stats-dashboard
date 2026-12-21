export function count(value) {
    if (!['number', 'string'].includes(typeof value) || !/^\d+$/.test(value)) return null;
    const n = Number(value);
    return Number.isSafeInteger(n) ? n : null;
}

export function matchKD(match) {
    const kills = count(match.Kills);
    const deaths = count(match.Deaths);
    return kills !== null && deaths > 0 ? kills / deaths : null;
}

export function kdColor(value) {
    if (value === null) return 'text-gray-400';
    return value >= 1 ? 'text-green-400' : 'text-red-400';
}

export function matchResult(result) {
    if (result === '1') return { label: 'W', text: 'text-green-400', bar: 'bg-green-500' };
    if (result === '0') return { label: 'L', text: 'text-red-400', bar: 'bg-red-500' };
    return { label: '—', text: 'text-gray-400', bar: 'bg-gray-500' };
}

export function mapInfo(raw) {
    const name = (raw || 'unknown').replace(/^de_/i, '');
    const file = encodeURIComponent(name.toLowerCase().replace(/\s+/g, ''));
    return { name, icon: `assets/maps/${file}.png` };
}

// FACEIT reports the round score in team order. Put the player's team first
// when the result identifies the winning side.
export function scoreText(score, result) {
    const pair = /^\s*(\d+)\s*[:/]\s*(\d+)\s*$/.exec(score);
    if (!pair) return score || '—';
    const [, a, b] = pair;
    const swap = (result === '1' && +a < +b) || (result === '0' && +a > +b);
    return swap ? b + ':' + a : a + ':' + b;
}

export function percentage(value, fallback = '—') {
    return value == null || value === '' ? fallback : String(value).replace(/%$/, '') + '%';
}

export const metrics = {
    kd: { read: matchKD, digits: 2 },
    kr: { read: m => parseFloat(m['K/R Ratio'] ?? m.KRRatio), digits: 2 },
    hs: { read: m => parseFloat(m['Headshots %'] ?? m.HeadshotsPc), digits: 0 },
    adr: { read: m => parseFloat(m.ADR), digits: 1 },
};

export function summarizeMetric(matches, key) {
    const { read, digits } = metrics[key];
    const points = matches.map(m => {
        const value = read(m);
        return Number.isFinite(value) ? value : null;
    });
    const valid = points.filter(Number.isFinite);
    let value = null;
    if (key === 'kd') {
        // Aggregate K/D weights matches by deaths. Ignore incomplete pairs.
        let kills = 0, deaths = 0;
        matches.forEach((m, i) => {
            if (points[i] === null) return;
            kills += Number(m.Kills);
            deaths += Number(m.Deaths);
        });
        if (deaths) value = kills / deaths;
    } else if (valid.length) {
        value = valid.reduce((sum, n) => sum + n, 0) / valid.length;
    }
    const format = (n, precision) => n === null ? '—' : n.toFixed(precision) + (key === 'hs' ? '%' : '');
    return {
        points, value, average: format(value, digits),
        high: format(valid.length ? Math.max(...valid) : null, key === 'hs' ? 0 : 2),
        low: format(valid.length ? Math.min(...valid) : null, key === 'hs' ? 0 : 2),
    };
}
