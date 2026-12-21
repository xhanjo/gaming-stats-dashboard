/**
 * Вкладка "Історія матчів" (Matches)
 */

import { $, escapeHtml, show, hide } from '../utils/dom.js';
import { roomUrl, matchBreakdown } from './matchDetails.js';
import { metrics, count, matchKD, kdColor, matchResult, mapInfo, scoreText, percentage } from '../utils/stats.js';
import { formatMatchDate } from '../utils/dates.js';
import { store } from '../state/store.js';

const MATCHES_PER_PAGE = 20;

export function filterMatches(matches, map, result, order) {
    const rows = matches.filter(m => (!map || mapInfo(m.map).name === map) && (!result || m.Result === result));
    if (order === 'old') return rows.reverse();
    if (!order) return rows;
    const [key, direction] = order.split('-');
    const { read } = metrics[key];
    return rows.sort((a,b) => {
        const x = read(a), y = read(b);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return Number.isFinite(y) - Number.isFinite(x);
        return direction === 'asc' ? x - y : y - x;
    });
}

function toggleDetails(button, match) {
    const row = button.closest('tr');
    const expanded = button.getAttribute('aria-expanded') === 'true';
    button.setAttribute('aria-expanded', String(!expanded));
    if (expanded) {
        row.nextElementSibling.remove();
        button.removeAttribute('aria-controls');
        return;
    }
    const details = document.createElement('tr');
    details.id = 'match-extra-' + button.dataset.match;
    details.className = 'match-extra';
    button.setAttribute('aria-controls', details.id);
    const cell = details.insertCell();
    cell.colSpan = 8;
    cell.innerHTML = matchBreakdown(match, true);
    row.after(details);
}

function selectScope(archive) {
    $('archiveScope').setAttribute('aria-pressed', String(archive));
    $('recentScope').setAttribute('aria-pressed', String(!archive));
}

function populateMaps(recent, archive, useArchive) {
    const map = $('mapFilter');
    const selected = map.value;
    const names = rows => rows.map(m => mapInfo(m.map).name);
    const current = new Set(names(recent));
    const available = [...new Set([...current, ...names(archive)])].sort();
    map.replaceChildren(new Option('Усі мапи', ''));
    for (const name of available) {
        const archiveOnly = !useArchive && !current.has(name);
        const option = new Option(name.toUpperCase() + (archiveOnly ? ' · архів' : ''), name);
        if (archiveOnly) option.dataset.archive = 'true';
        map.add(option);
    }
    if (useArchive || current.has(selected)) map.value = selected;
}

export function initMatchesTab() {
    $('loadMoreMatchesBtn').onclick = () => renderMatchesTab();
    $('resetMatches').onclick = () => renderMatchesTab(true);
    for (const id of ['recentScope', 'archiveScope']) {
        $(id).onclick = () => {
            selectScope(id === 'archiveScope');
            renderMatchesTab(false, true);
        };
    }
    $('mapFilter').onchange = event => {
        if (event.target.selectedOptions[0]?.dataset.archive) selectScope(true);
        renderMatchesTab(false, true);
    };
    for (const id of ['resultFilter','matchSort']) {
        $(id).onchange = () => renderMatchesTab(false, true);
    }
}

export function renderMatchesTab(reset = false, changed = false) {
    const tbody = $('matchHistoryTableBody');
    const loadMoreBtn = $('loadMoreMatchesBtn');
    const { matchHistory: recent, displayedMatchesCount, player } = store.getState();
    const map = $('mapFilter'), result = $('resultFilter'), sort = $('matchSort');
    const archive = player.archive_form?.match_history ?? recent;
    const hasArchive = archive.length > recent.length;
    if (reset) {
        selectScope(false);
        if (hasArchive) show('matchScope'); else hide('matchScope');
        $('recentScope').textContent = 'Останні ' + recent.length;
        $('archiveScope').textContent = 'Весь архів · ' + archive.length;
        map.value = result.value = sort.value = '';
    }
    const useArchive = hasArchive && $('archiveScope').getAttribute('aria-pressed') === 'true';
    const all = useArchive ? archive : recent;
    if (reset || changed) populateMaps(recent, archive, useArchive);
    const matchHistory = filterMatches(all, map.value, result.value, sort.value);
    const start = reset || changed ? 0 : displayedMatchesCount;
    const total = matchHistory.length;
    const filtered = map.value || result.value;
    $('matchCount').textContent = Math.min(total, start + MATCHES_PER_PAGE) + ' із ' + total +
        (filtered ? ' · у вибірці ' + all.length : '');
    $('resetMatches').disabled = !filtered && !sort.value && !useArchive;
    tbody.onclick = event => {
        const btn = event.target.closest('[data-match]');
        if (btn) toggleDetails(btn, matchHistory[btn.dataset.match]);
    };
    if (!total) {
        tbody.innerHTML = `<tr><td colspan="8" class="text-center py-6 text-gray-400">${all.length ? 'За цими фільтрами матчів немає' : 'Немає зіграних матчів'}</td></tr>`;
        store.setState({ displayedMatchesCount: 0 });
        hide(loadMoreBtn);
        return;
    }

    const nextBatch = matchHistory.slice(start, start + MATCHES_PER_PAGE);
    const rowsHtml = nextBatch.map((m, i) => {
        const url = roomUrl(m, player.report?.source === 'demo');
        const { label: resText, text: resColor } = matchResult(m.Result);
        const kills = count(m.Kills) ?? '—';
        const deaths = count(m.Deaths) ?? '—';
        const assists = count(m.Assists) ?? '—';

        const kd = matchKD(m);

        const { name: mapDisplay, icon } = mapInfo(m.map);
        const score = scoreText(m.score, m.Result);
        const hsText = percentage(m['Headshots %'] ?? m.HeadshotsPc, '-');
        const dateStr = formatMatchDate(m);
        const mode = {premium:'Premium', standard:'Standard', super:'Super'}[m.match_mode];

        return `
        <tr class="match-row transition-colors group text-[11px] md:text-sm">
            <td class="py-3 pr-4 pl-2 text-gray-400 font-bold whitespace-nowrap">${escapeHtml(dateStr)}
                ${url ? `<a href="${url}" target="_blank" rel="noopener noreferrer" class="ml-2 text-orange-400" aria-label="Матч на FACEIT" title="Відкрити на FACEIT"><svg aria-hidden="true" class="inline-block w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 18 18 6M7 6h11v11"/></svg></a>` : ''}
                ${mode ? `<div class="text-xs text-gray-500">${escapeHtml(mode)}</div>` : ''}
            </td>
            <td class="py-3 pr-4">
                <div class="flex items-center gap-2 md:gap-3">
                    <img src="${icon}" onerror="this.style.display='none'; this.nextElementSibling.classList.remove('hidden');" class="w-6 h-6 md:w-8 md:h-8 object-contain drop-shadow-md transition-transform group-hover:scale-110">
                    <div class="hidden w-6 h-6 md:w-8 md:h-8 rounded border border-gray-700 bg-gray-800 flex items-center justify-center text-[9px] md:text-[10px] text-gray-400 font-bold uppercase shadow-inner">${escapeHtml(mapDisplay.substring(0, 2))}</div>
                    <span class="font-bold text-white capitalize">${escapeHtml(mapDisplay)}</span>
                </div>
            </td>
            <td class="py-3 pr-4">
                <span class="inline-flex items-center gap-2 ${resColor}">
                    <strong class="font-mono text-sm md:text-base tabular-nums">${escapeHtml(score)}</strong>
                    <span class="text-[10px] font-semibold">${resText}</span>
                </span>
            </td>
            <td class="py-3 pr-4 font-mono text-gray-300 font-bold tracking-wide">
                ${kills} <span class="text-gray-600">/</span> ${deaths} <span class="text-gray-600">/</span> ${assists}
            </td>
            <td class="py-3 pr-4 font-mono font-bold ${kdColor(kd)}">${kd?.toFixed(2) ?? '—'}</td>
            <td class="py-3 pr-4 font-mono font-bold text-gray-300">${escapeHtml(m.ADR || '-')}</td>
            <td class="py-3 font-mono font-bold text-gray-300">${escapeHtml(hsText)}</td>
            <td class="expand-cell">
                <button data-match="${start+i}" aria-expanded="false" aria-label="Деталі матчу · ${escapeHtml(mapDisplay)} · ${escapeHtml(dateStr)}">
                    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                </button>
            </td>
        </tr>
        `;
    }).join('');

    if (reset || changed) tbody.replaceChildren();
    tbody.insertAdjacentHTML('beforeend', rowsHtml);
    const displayed = start + nextBatch.length;
    store.setState({ displayedMatchesCount: displayed });

    if (displayed < matchHistory.length) {
        show(loadMoreBtn);
    } else {
        hide(loadMoreBtn);
    }
}
