import { escapeHtml } from '../utils/dom.js';
import { formatMatchDate } from '../utils/dates.js';
import { count, matchKD, kdColor, matchResult, scoreText, mapInfo, percentage } from '../utils/stats.js';

const elements = new WeakMap();

export function removeTooltip(chart) {
    elements.get(chart)?.remove();
    elements.delete(chart);
}

function positionTooltip(el, { chart, tooltip }) {
    const rect = chart.canvas.getBoundingClientRect();
    const gap = 8;
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    el.style.maxWidth = (width - 2 * gap) + 'px';
    const x = rect.left + tooltip.caretX;
    const y = rect.top + tooltip.caretY;
    const w = el.offsetWidth, h = el.offsetHeight;
    let left = x + 25, top = rect.top + 15 + tooltip.caretY * 0.1;
    if (left + w > width - gap) {
        if (x - 25 - w >= gap) left = x - 25 - w;
        else {
            left = x - w / 2;
            top = y - h - gap >= gap ? y - h - gap : y + gap;
        }
    }
    el.style.left = window.scrollX + Math.max(gap, Math.min(left, width - w - gap)) + 'px';
    el.style.top = window.scrollY + Math.max(gap, Math.min(top, height - h - gap)) + 'px';
    el.style.opacity = 1;
}

function showTooltip(context, id, render) {
    const { chart, tooltip } = context;
    let el = elements.get(chart);
    const point = tooltip.dataPoints?.[0];
    const html = tooltip.opacity && point ? render(point) : '';
    if (!html) {
        if (el) el.style.opacity = 0;
        return;
    }
    if (!el) {
        el = document.createElement('div');
        el.id = id;
        el.className = 'absolute z-50 pointer-events-none w-64';
        document.body.appendChild(el);
        elements.set(chart, el);
    }
    el.innerHTML = html;
    positionTooltip(el, context);
}

function row(label, value, color = 'text-white') {
    return `<div class="flex justify-between items-center mb-1">
        <span class="text-gray-500 uppercase font-bold text-xs">${escapeHtml(label)}</span>
        <span class="${color} font-black text-base tracking-wide">${escapeHtml(value)}</span>
    </div>`;
}

function kdRow(match, label = 'K/D') {
    const kd = matchKD(match);
    return row(label, kd?.toFixed(2) ?? '—', kdColor(kd));
}

function matchCard(match, metricsHtml, variant) {
    const { name, icon } = mapInfo(match.map);
    const { label } = matchResult(match.Result);
    const analytics = variant === 'analytics';
    const indigo = variant === 'performance';
    let border = indigo ? 'border-indigo-500/50' : 'border-gray-700';
    let badge = indigo ? 'text-white bg-indigo-500/20 border-indigo-500/30' : 'text-white bg-black/40 border-gray-800';
    if (analytics && label !== '—') {
        border = label === 'W' ? 'border-green-500/30' : 'border-red-500/30';
        badge = label === 'W' ? 'text-green-400 bg-green-500/10 border-green-500/20' : 'text-red-400 bg-red-500/10 border-red-500/20';
    }
    const date = formatMatchDate(match, analytics ? 'short' : 'long');
    return `
        <div class="bg-[#18181b]/98 border ${border} rounded-xl shadow-2xl p-4 backdrop-blur-md">
            <div class="text-xs text-gray-400 font-bold uppercase tracking-wider mb-3 border-b border-gray-800 pb-2 flex items-center gap-2">
                ${analytics ? '<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>' : ''}
                ${escapeHtml(date)}
            </div>
            <div class="flex justify-between items-center mb-4">
                <div class="flex items-center gap-3">
                    <img src="${icon}" onerror="this.onerror=null;this.src='assets/maps/unknown.svg'" class="w-8 h-8 object-contain drop-shadow-md" alt="">
                    <span class="text-base font-bold text-white capitalize">${escapeHtml(name)}</span>
                </div>
                <span class="text-sm font-black ${badge} px-2 py-1 rounded border">
                    ${escapeHtml(scoreText(match.score, match.Result))} ${label}
                </span>
            </div>
            <div class="space-y-1.5 font-mono">${metricsHtml}</div>
        </div>`;
}

export function summaryTooltip(context, metric) {
    const id = metric ? 'performance-chart-tooltip' : 'chartjs-tooltip';
    showTooltip(context, id, point => {
        const match = point.dataset.customMatchData[point.dataIndex];
        if (!match) return;
        if (metric) return matchCard(match, row(metric.toUpperCase(), point.formattedValue), 'performance');
        const kda = [match.Kills, match.Deaths, match.Assists].map(v => count(v) ?? '—').join('/');
        return matchCard(match, [
            row('K/D/A', kda), kdRow(match),
            row('K/R', match['K/R Ratio'] || match.KRRatio || '-'),
            row('HS%', percentage(match['Headshots %'] ?? match.HeadshotsPc, '-')),
        ].join(''), 'trend');
    });
}

export function clusterTooltip(context) {
    showTooltip(context, 'cluster-html-tooltip', point => {
        const { rawMatch, x, y } = point.raw;
        if (!rawMatch) return;
        const metrics = row('K/D', x.toFixed(2)) + row('ADR', y.toFixed(1)) + `
            <div class="flex justify-between items-center mt-2 pt-2 border-t border-gray-800/50 gap-2">
                <span class="text-gray-500 uppercase font-bold text-[10px] shrink-0">Кластер</span>
                <span class="text-indigo-400 font-bold text-xs text-right leading-tight">${escapeHtml(point.dataset.label)}</span>
            </div>`;
        return matchCard(rawMatch, metrics, 'analytics');
    });
}

export function eloTooltip(context, matches, history) {
    showTooltip(context, 'elo-html-tooltip', ({ dataIndex }) => {
        if (dataIndex >= matches.length) return forecastCard(context, dataIndex, dataIndex - matches.length + 1);
        // API matches are newest first, while the Elo series is chronological.
        const match = matches[matches.length - 1 - dataIndex];
        const observation = match.elo_observation;
        const date = observation ? new Date(observation.observed_at * 1000).toLocaleString('uk-UA') : '';
        const rating = row(observation ? 'Elo профілю FACEIT' : 'Оцінка Elo після гри', history[dataIndex]);
        return matchCard(match, rating + date + kdRow(match, 'K/D у матчі'), 'analytics');
    });
}

function forecastCard(context, dataIndex, step) {
    const metricsHtml = context.tooltip.dataPoints.map(point => {
        const val = point.parsed.y;
        const datasetLabel = context.chart.data.datasets[point.datasetIndex].label;
        const colorClass = point.datasetIndex === 1 ? 'text-green-400' : (point.datasetIndex === 2 ? 'text-red-400' : 'text-blue-400');
        const prevElo = context.chart.data.datasets[point.datasetIndex].data[dataIndex - 1];
        const isWinStep = val > prevElo;
        const changeTxt = (isWinStep ? '+' : '') + (val - prevElo) + (isWinStep ? ' (WIN)' : ' (LOSS)');

        return `
            <div class="flex justify-between items-center gap-4 mt-3 border-b border-gray-800/50 pb-2">
                <span class="text-gray-400 font-bold text-xs uppercase tracking-wide">${escapeHtml(datasetLabel)}</span>
                <div class="text-right">
                    <span class="${colorClass} font-black text-lg block leading-tight tracking-wide">${val} Elo</span>
                    <span class="text-sm font-bold tracking-wide ${isWinStep ? 'text-green-400' : 'text-red-400'} mt-0.5 block">${changeTxt}</span>
                </div>
            </div>`;
    }).join('');

    return `
        <div class="bg-[#18181b]/98 border border-faceit/30 rounded-xl shadow-2xl p-4 backdrop-blur-md">
            <div class="text-xs text-faceit font-bold uppercase tracking-wider mb-2 flex items-center gap-2">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z"></path></svg>
                Симуляція: Матч +${step}
            </div>
            <div class="space-y-1 font-mono">${metricsHtml}</div>
        </div>
    `;
}
