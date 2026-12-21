import { drawChart } from './chartManager.js';

export function renderHourlyChart(rows) {
    renderBars('dailyActivityChart', rows, rows.map(row => `${row.hour}:00`), 0.6, 9);
}

export function renderDailyChart(rows) {
    renderBars('weeklyActivityChart', rows, rows.map(row => row.day_name), 0.5, 10);
}

function renderBars(id, rows, labels, barPercentage, fontSize) {
    drawChart(id, {
        type: 'bar',
        data: {
            labels,
            datasets: [
                {
                    label: 'Матчі',
                    data: rows.map(row => row.matches),
                    backgroundColor: '#ffffff',
                    barPercentage,
                    borderRadius: 2
                },
                {
                    label: 'Перемоги',
                    data: rows.map(row => row.wins || 0),
                    backgroundColor: '#22c55e',
                    barPercentage,
                    borderRadius: 2
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                x: { grid: { display: false }, ticks: { color: '#a1a1aa', font: { size: fontSize } } },
                y: { display: false, beginAtZero: true }
            }
        }
    });
}
