/**
 * Вкладка "Аналітика" (Analytics)
 * Графіки та підказки використовують ті самі матчі, що й розрахунки.
 */

import { $, escapeHtml } from '../utils/dom.js';
import * as Charts from '../charts/analyticsCharts.js';

export function renderAnalyticsTab(data) {
    const historyForm = data.archive_form ?? data.recent_form;
    const analytics = historyForm?.analytics;
    const matches = historyForm?.match_history || [];

    for (const id of 'modeCoverage roleSummary styleScores styleDetails stabilityDetails eloDetails playstyleRoleText stabilityScoreText stabilityStatusText clusterSummaryText predictedEloText eloTrendText winConditionsContainer'.split(' ')) {
        if ($(id)) $(id).textContent = '—';
    }
    if (!analytics) {
        $('winConditionsContainer').textContent = 'Немає даних';
        return;
    }

    // 1. Playstyle / Radar
    const ps = analytics.playstyle;
    if (ps) {
        const roleEl = $('playstyleRoleText');
        if (roleEl) roleEl.textContent = ps.role || 'Flex';
        $('roleSummary').textContent = ps.legacy ? 'Спрощена оцінка за середніми показниками матчу' :
            ps.scores?.length ? [ps.secondary && 'Другий стиль — ' + ps.secondary, ps.style_matches + ' матчів'].filter(Boolean).join(' · ') : 'Потрібно 20 матчів';
        $('styleDetails').textContent = ps.description || '';
        $('styleScores').innerHTML = (ps.scores || []).map(({name,score}) => `
            <div class="flex items-center gap-3 text-xs">
                <span class="w-20 ${name === ps.role ? 'text-indigo-300 font-bold' : 'text-gray-300'}">${escapeHtml(name)}</span>
                <div class="flex-1 h-1.5 rounded-full bg-gray-800"><div class="h-full rounded-full bg-indigo-400" style="width:${Number(score)}%"></div></div>
                <span class="w-10 text-right font-mono">${score.toFixed(1)}</span>
            </div>`).join('');
        Charts.renderRadarChart(ps.radar_scores || [], ps.raw_radar_stats || []);
    }

    // 2. Stability Gauge
    const stab = analytics.stability;
    if (stab) {
        const scoreEl = $('stabilityScoreText');
        if (scoreEl) {
            scoreEl.textContent = stab.sample_size >= 2 ? String(stab.score) : '—';
            scoreEl.style.color = stab.color_hex;
        }
        const statusEl = $('stabilityStatusText');
        if (statusEl) {
            statusEl.textContent = stab.status_text;
            statusEl.style.color = stab.color_hex;
        }
        if (stab.sample_size >= 2) {
            $('stabilityDetails').textContent = `Матчів: ${stab.sample_size} · Середній K/D: ${stab.mean_kd.toFixed(3)} · Стандартне відхилення: ${stab.kd_std_dev.toFixed(3)}`;
            Charts.renderStabilityGauge(stab.score, stab.color_hex);
        }
    }

    // 3. Cluster Scatter Chart
    const clust = analytics.clustering;
    if (clust) {
        Charts.renderClusterChart(clust, matches);
        const sumEl = $('clusterSummaryText');
        if (sumEl) {
            sumEl.innerHTML =
                `Матчів у ролі зірки (Carry): <strong class="text-green-400 font-mono">${escapeHtml(clust.star_percent)}%</strong>. ` +
                `Середній вплив: <strong class="text-indigo-400 font-mono">${escapeHtml(clust.mid_percent)}%</strong>. ` +
                `Низький вплив: <strong class="text-red-400 font-mono">${escapeHtml(clust.low_percent)}%</strong>.`;
        }
    }

    // Only the visible history is trimmed. The forecast uses the full archive.
    const scenario = analytics.elo_scenarios;
    if (scenario?.future_steps) {
        const visible = matches.filter(m => m.Result === '1' || m.Result === '0').slice(0, 100);
        const history = analytics.history_elo.slice(-visible.length);
        Charts.renderEloChart(scenario, visible, history);

        const diff = scenario.final_expected - scenario.current_elo;
        const trend = $('eloTrendText');
        trend.textContent = (diff > 0 ? '+' : '') + diff + ' Elo';
        trend.style.color = diff > 0 ? '#4ade80' : diff < 0 ? '#f87171' : '#9ca3af';
        $('predictedEloText').textContent = scenario.final_expected;
        $('eloDetails').textContent = [
            'Поточний Elo ' + scenario.current_elo,
            'Перемоги — ' + scenario.exp_wins,
            'Поразки — ' + (scenario.future_steps - scenario.exp_wins),
            'Крок ±25 Elo'
        ].join('  ·  ');
        $('modeCoverage').textContent = 'Матчів на графіку — ' + visible.length +
            '. Історія Elo приблизна.' + (visible.some(m => m.elo_observation)
                ? ' Блакитні точки показують рейтинг із профілю FACEIT.' : '');
    }

    // 5. Win Conditions (6 карток: 1 базова + 5 умов перемоги для сітки 3x2)
    const wc = analytics.win_conditions;
    if (wc) {
        const container = $('winConditionsContainer');
        if (!container) return;
        const metrics = [wc.high_adr, wc.high_kd, wc.high_kills, wc.high_entry, wc.high_assists].filter(Boolean);

        const baselineCard = `
            <div class="flex justify-between items-center bg-[#18181b] p-4 rounded-xl border border-gray-800 hover:border-gray-700 transition-colors">
                <div class="pr-2">
                    <div class="text-white font-bold text-sm">Вінрейт за весь архів</div>
                    <div class="text-[11px] text-gray-400 mt-0.5">Частка перемог, n = ${escapeHtml(wc.sample_size)}</div>
                    <div class="text-[10px] text-gray-500 font-mono mt-1">Точка відліку для інших показників</div>
                </div>
                <div class="text-right shrink-0">
                    <div class="text-2xl font-black text-white font-mono">${wc.sample_size ? escapeHtml(wc.baseline_win_rate) + "%" : "—"}</div>
                    <div class="text-[10px] text-gray-400 font-bold uppercase tracking-wider mt-0.5">WIN RATE</div>
                </div>
            </div>
        `;

        const conditionCards = metrics.map(m => {
            if (!m.total_matches) return `<div class="p-4 bg-gray-900 rounded-xl">${escapeHtml(m.label)}<div class="text-sm text-gray-400">Недостатньо даних</div></div>`;
            const diff = m.diff_from_baseline !== undefined ? m.diff_from_baseline : (m.win_rate - wc.baseline_win_rate);
            const diffSign = diff > 0 ? `+${diff} в. п.` : `${diff} в. п.`;
            const diffColor = diff > 0 ? 'text-green-400' : (diff < 0 ? 'text-red-400' : 'text-gray-400');
            const sampleText = m.total_matches > 0 ? `вибірка: ${m.total_matches} ігор` : 'немає ігор';

            return `
            <div class="flex justify-between items-center bg-[#18181b] p-4 rounded-xl border border-gray-800 hover:border-gray-700 transition-colors">
                <div class="pr-2">
                    <div class="text-white font-bold text-sm">${escapeHtml(m.label)}</div>
                    <div class="text-[11px] text-gray-400 mt-0.5">${escapeHtml(m.description || `Поріг: ${m.threshold_val}`)}</div>
                    <div class="text-[10px] text-gray-500 font-mono mt-1">Поріг: ${escapeHtml(m.threshold_val)} (${escapeHtml(sampleText)})</div>
                </div>
                <div class="text-right shrink-0">
                    <div class="text-2xl font-black ${escapeHtml(m.color_class || 'text-white')} font-mono">${escapeHtml(m.win_rate)}%</div>
                    <div class="text-[10px] font-bold font-mono ${diffColor} mt-0.5">${escapeHtml(diffSign)} від базового</div>
                </div>
            </div>
            `;
        }).join('');

        container.innerHTML = baselineCard + conditionCards;
    }
}
