import { drawChart } from './chartManager.js';
import { clusterTooltip, eloTooltip } from './tooltips.js';

export function renderRadarChart(scores, rawStats) {
    const id = 'playstyleRadarChart';

    drawChart(id, {
        type: 'radar',
        data: {
            labels: ['Снайперські', 'Перші вбивства', 'Асисти', 'Мульти 3+', 'HS%', 'ADR'],
            datasets: [{
                data: scores,
                backgroundColor: 'rgba(99, 102, 241, 0.2)',
                borderColor: '#6366f1',
                borderWidth: 2,
                pointBackgroundColor: '#6366f1',
                pointBorderColor: '#fff',
                pointHoverBackgroundColor: '#fff',
                pointHoverBorderColor: '#6366f1',
                rawStats: rawStats
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                r: {
                    angleLines: { color: '#27272a' },
                    grid: { color: '#27272a' },
                    pointLabels: { color: '#a1a1aa', font: { size: 11, weight: 'bold' } },
                    ticks: { display: false },
                    min: 0,
                    max: 100
                }
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (ctx) => ' ' + (rawStats[ctx.dataIndex] || ctx.formattedValue)
                    }
                }
            }
        }
    });
}

export function renderStabilityGauge(score, colorHex) {
    const id = 'stabilityGaugeChart';

    drawChart(id, {
        type: 'doughnut',
        data: {
            datasets: [{
                data: [score, 100 - score],
                backgroundColor: [colorHex, '#27272a'],
                borderWidth: 0
            }]
        },
        options: {
            circumference: 180,
            rotation: 270,
            cutout: '80%',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { enabled: false }
            }
        }
    });
}

export function renderClusterChart(clusterReport, matches) {
    const id = 'clusterChart';

    const toScatter = (pts) => pts.map(p => ({
        x: p.kd,
        y: p.adr,
        rawMatch: matches[p.match_index]
    }));

    drawChart(id, {
        type: 'scatter',
        data: {
            datasets: [
                {
                    label: 'Carry / High Impact',
                    data: toScatter(clusterReport.star_points || []),
                    backgroundColor: '#10b981',
                    pointRadius: 6,
                    pointHoverRadius: 8
                },
                {
                    label: 'Average',
                    data: toScatter(clusterReport.mid_points || []),
                    backgroundColor: '#6366f1',
                    pointRadius: 5,
                    pointHoverRadius: 7
                },
                {
                    label: 'Low Impact',
                    data: toScatter(clusterReport.low_points || []),
                    backgroundColor: '#ef4444',
                    pointRadius: 5,
                    pointHoverRadius: 7
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    labels: { color: '#a1a1aa', font: { size: 10 } }
                },
                tooltip: {
                    enabled: false,
                    external: clusterTooltip
                }
            },
            scales: {
                x: {
                    title: { display: true, text: 'K/D Ratio', color: '#a1a1aa' },
                    grid: { color: '#27272a' },
                    ticks: { color: '#a1a1aa' }
                },
                y: {
                    title: { display: true, text: 'ADR', color: '#a1a1aa' },
                    grid: { color: '#27272a' },
                    ticks: { color: '#a1a1aa' }
                }
            }
        }
    });
}

export function renderEloChart(eloScenarios, matches, histElo) {
    const id = 'eloPredictionChart';


    const n = matches.length;
    // Keep a single data index per match for hover, click and keyboard navigation.
    // Give the forecast at least 30% of the plot without stretching short histories.
    const steps = eloScenarios.future_steps;
    const boundary = n - 1;
    const spacing = Math.max(1, boundary * 0.3 / (0.7 * steps));
    const labels = Array.from({length: n + steps}, (_, i) =>
        i < n ? i : boundary + (i - boundary) * spacing);

    const padNulls = (arr) => [...new Array(n - 1).fill(null), eloScenarios.current_elo, ...arr];
    const observed = matches.map(m => m.elo_observation?.elo ?? null).reverse();

    drawChart(id, {
        type: 'line',
        plugins: [{
            id: 'forecastBoundary',
            beforeDatasetsDraw({ ctx, chartArea, scales }) {
                const x = scales.x.getPixelForValue(n - 1);
                ctx.save();
                ctx.fillStyle = 'rgba(96,165,250,0.09)';
                ctx.fillRect(x, chartArea.top, chartArea.right - x, chartArea.height);
                ctx.strokeStyle = '#bfdbfe';
                ctx.setLineDash([4, 4]);
                ctx.beginPath();
                ctx.moveTo(x, chartArea.top);
                ctx.lineTo(x, chartArea.bottom);
                ctx.stroke();
                ctx.restore();
            }
        }],
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'Історія Elo',
                    customMatchData: [...matches].reverse(),
                    data: [...histElo, ...new Array(steps).fill(null)],
                    borderColor: '#ff5500',
                    borderWidth: 2,
                    tension: 0.1,
                    pointRadius: 0
                },
                {
                    label: 'Оптимістичний',
                    data: padNulls(eloScenarios.optimistic_path || []),
                    borderColor: '#10b981',
                    borderDash: [5, 5],
                    borderWidth: 1.5,
                    pointRadius: 0
                },
                {
                    label: 'Песимістичний',
                    data: padNulls(eloScenarios.pessimistic_path || []),
                    borderColor: '#ef4444',
                    borderDash: [5, 5],
                    borderWidth: 1.5,
                    pointRadius: 0
                },
                {
                    label: 'Прогноз',
                    data: padNulls(eloScenarios.expected_path || []),
                    borderColor: '#3b82f6',
                    borderWidth: 2,
                    pointRadius: 0
                },
                {
                    data: observed,
                    showLine: false,
                    order: -1,
                    backgroundColor: '#22d3ee',
                    borderColor: '#164e63',
                    pointRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { labels: {
                    color: '#cbd5e1', font: { size: 11 }, boxWidth: 18, boxHeight: 3,
                    filter: item => Boolean(item.text)
                } },
                tooltip: {
                    enabled: false,
                    external: context => eloTooltip(context, matches, histElo)
                }
            },
            scales: {
                x: {
                    type: 'linear', min: 0, max: labels.at(-1),
                    grid: { display: false },
                    afterBuildTicks(scale) {
                        scale.ticks = [boundary, labels.at(-1)].map(value => ({value}));
                    },
                    ticks: {
                        color: '#cbd5e1', autoSkip: false, maxRotation: 0,
                        callback: value => value === boundary ? 'Зараз' : '+10'
                    }
                },
                y: { grid: { color: '#27272a' }, ticks: { color: '#a1a1aa' } }
            }
        }
    });
}
