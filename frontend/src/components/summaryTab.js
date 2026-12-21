import { $, escapeHtml, setText } from '../utils/dom.js';
import { store } from '../state/store.js';
import { count, kdColor, matchResult, mapInfo, metrics, percentage, summarizeMetric } from '../utils/stats.js';
import * as Charts from '../charts/summaryCharts.js';

const metricKeys = Object.keys(metrics);
const summaryWindow = matches => matches.slice(0, 30).reverse();

export function initSummaryTab() {
    for (const key of metricKeys) {
        $(`btn-${key}`).addEventListener('click', () => {
            const matches = summaryWindow(store.getState().matchHistory);
            if (!matches.length) return;
            store.setState({ currentMetric: key });
            renderMetric(key, matches, summarizeMetric(matches, key));
        });
    }
}

export function renderSummaryTab(data, history = data.recent_form?.match_history ?? []) {
    const lifetime = data.stats?.lifetime ?? {};
    setText('playerMatches', lifetime.Matches || '-');
    setText('playerWinrate', percentage(lifetime['Win Rate %'] ?? lifetime.WinRate));
    setText('playerLifetimeKD', lifetime['Average K/D Ratio'] || lifetime.AverageKD || '-');

    const matches = summaryWindow(history);
    if (!matches.length) {
        for (const id of 'playerKD playerKR playerADR playerHS playerEntry playerSniper panelCurrentVal panelHighVal panelLowVal panelMetricName'.split(' ')) {
            $(id).textContent = '—';
        }
        $('matchResults').textContent = 'Немає даних';
        return;
    }

    const stats = {};
    for (const key of metricKeys) {
        stats[key] = summarizeMetric(matches, key);
        setText('player' + key.toUpperCase(), stats[key].average);
    }
    $('playerKD').className = `text-xl font-bold ${kdColor(stats.kd.value)}`;
    const total = (key, alias) => matches.reduce((sum, m) => sum + (count(m[key] ?? m[alias]) ?? 0), 0);
    setText('playerEntry', total('First Kills', 'FirstKills'));
    setText('playerSniper', total('Sniper Kills', 'SniperKills'));

    Charts.renderTrendChart(stats.kd.points, matches);
    $('matchResults').innerHTML = matches.map(resultBlock).join('');
    const { currentMetric } = store.getState();
    renderMetric(currentMetric, matches, stats[currentMetric]);
}

function resultBlock(m) {
    const { bar: color, label } = matchResult(m.Result);
    const kills = count(m.Kills) ?? '—';
    return `
        <div class="flex-1 flex flex-col items-center gap-1 group relative cursor-pointer py-1">
            <div class="w-full h-1.5 ${color} rounded-full transition-all group-hover:h-3"></div>
            <span class="text-[9px] font-bold text-gray-500 group-hover:text-white transition-colors">${label}</span>
            <div class="absolute bottom-full mb-1 hidden group-hover:flex flex-col items-center z-20 pointer-events-none">
                <span class="bg-gray-900 border border-gray-700 text-white text-[10px] font-mono font-bold px-2 py-1 rounded shadow-lg whitespace-nowrap">
                    ${kills} кілів (${escapeHtml(m.map ? mapInfo(m.map).name : '')})
                </span>
            </div>
        </div>
    `;
}

function renderMetric(metric, matches, stats) {
    metricKeys.forEach(b => {
        const el = $(`btn-${b}`);
        if (el) {
            el.className = (b === metric)
                ? "px-5 py-1.5 rounded-full text-sm font-bold bg-faceit text-white transition-colors cursor-pointer"
                : "px-5 py-1.5 rounded-full text-sm font-bold bg-gray-800 text-gray-400 hover:bg-gray-700 transition-colors cursor-pointer";
        }
    });

    setText('panelMetricName', metric.toUpperCase());
    setText('panelCurrentVal', stats.average);
    setText('panelHighVal', stats.high);
    setText('panelLowVal', stats.low);
    Charts.renderPerformanceChart(stats.points, matches, metric);
}
