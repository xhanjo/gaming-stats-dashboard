import { $, escapeHtml, hide, show } from '../utils/dom.js';
import { formatMatchDate } from '../utils/dates.js';
import { count, matchKD, mapInfo, scoreText, percentage } from '../utils/stats.js';
import { store } from '../state/store.js';

export function roomUrl(match, demo) {
    const id = match['Match Id'];
    return !demo && id && /^[a-zA-Z0-9-]+$/.test(id) && !id.startsWith('demo-')
        ? 'https://www.faceit.com/en/cs2/room/' + id : '';
}

export function matchBreakdown(match, expanded = false) {
    const values = [
        ['Вбивства', count(match.Kills)], ['Смерті', count(match.Deaths)], ['Асисти', count(match.Assists)],
        ['K/D', matchKD(match)?.toFixed(2)], ['ADR', match.ADR], ['HS%', percentage(match['Headshots %'])],
        ['K/R', match['K/R Ratio']], ['Перші вбивства', count(match['First Kills'])], ['Снайпер', count(match['Sniper Kills'])]
    ];
    if (expanded) {
        for (const [label, field] of [['Раунди','rounds'], ['MVP','MVPs'], ['Шкода гранатами','Utility Damage']]) {
            const value = count(match[field]);
            if (value !== null) values.push([label, value]);
        }
    }
    return '<dl>' + values.map(([label,v]) =>
        `<div><dt>${label}</dt><dd>${escapeHtml(v === '' ? '—' : v ?? '—')}</dd></div>`
    ).join('') + '</dl>';
}

export function openMatch(match) {
    if (!match) return;
    const dialog = $('matchDialog');
    const outcome = match.Result === '1' ? 'Перемога' : match.Result === '0' ? 'Поразка' : 'Матч';
    $('matchTitle').textContent = mapInfo(match.map).name.toUpperCase() + ' · ' + scoreText(match.score, match.Result);
    $('matchDetails').innerHTML = `<p class="text-sm text-gray-400 mt-2">${outcome} · ${escapeHtml(formatMatchDate(match,'long'))}</p>
        ${matchBreakdown(match)}`;
    const link = $('matchRoom');
    const url = roomUrl(match, store.getState().player?.report?.source === 'demo');
    if (url) { link.href = url; show(link); }
    else { link.removeAttribute('href'); hide(link); }
    dialog.showModal();
}
