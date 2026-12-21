import { drawChart } from './chartManager.js';
import { summaryTooltip } from './tooltips.js';

export function renderTrendChart(points, matches) {
    renderLine('trendChart', points, matches);
}

export function renderPerformanceChart(points, matches, metric) {
    renderLine('performanceChart', points, matches, metric);
}

function renderLine(id, dataPoints, matchHistory, metric) {
    const ctx = document.getElementById(id).getContext('2d');
    const color = metric ? '#6366f1' : '#ff5500';
    const gradient = ctx.createLinearGradient(0, 0, 0, metric ? 300 : 120);
    gradient.addColorStop(0, color + '66');
    gradient.addColorStop(1, color + '00');

    drawChart(id, {
        type: 'line',
        data: {
            labels: dataPoints.map((_, i) => i + 1),
            datasets: [{
                data: dataPoints,
                borderColor: color,
                borderWidth: 2,
                backgroundColor: gradient,
                fill: true,
                tension: 0.3,
                pointRadius: 0,
                pointHoverRadius: 6,
                pointHoverBackgroundColor: '#ffffff',
                pointHoverBorderColor: color,
                pointHoverBorderWidth: 2,
                customMatchData: matchHistory
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { display: false },
                tooltip: {
                    enabled: false,
                    external: context => summaryTooltip(context, metric)
                }
            },
            scales: metric ? {
                x: { grid: { display: false }, ticks: { color: '#a1a1aa', font: { size: 10 } } },
                y: { grid: { color: '#27272a' }, ticks: { color: '#a1a1aa', font: { size: 10 } } }
            } : {
                x: { display: false },
                y: { display: false, min: 0 }
            }
        }
    });
}
