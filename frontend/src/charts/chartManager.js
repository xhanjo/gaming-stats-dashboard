import { removeTooltip } from './tooltips.js';

import { scoreText } from '../utils/stats.js';
import { openMatch } from '../components/matchDetails.js';

const charts = new Map();

function destroyChart(chart) {
    const canvas = chart.canvas;
    canvas.onkeydown = canvas.onblur = null;
    canvas.removeAttribute('tabindex');
    canvas.removeAttribute('aria-describedby');
    canvas.setAttribute('aria-label', canvas.dataset.description + '. Немає даних');
    removeTooltip(chart);
    chart.destroy();
}

export function drawChart(id, config) {
    const canvas = document.getElementById(id);
    if (!canvas) return;
    const previous = charts.get(id);
    if (previous) {
        destroyChart(previous);
        charts.delete(id);
    }
    canvas.setAttribute('aria-label', canvas.dataset.description);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) config.options.animation = false;
    const { datasets, labels } = config.data;
    const timeline = datasets[0].customMatchData;
    const scatter = config.type === 'scatter';
    if (timeline || scatter) {
        config.options.onClick = (event, hits, chart) => {
            const point = hits[0];
            if (!point || !chart.isPointInArea(event)) return;
            openMatch(timeline ? timeline[point.index] : datasets[point.datasetIndex].data[point.index].rawMatch);
        };
    }
    const chart = new Chart(canvas, config);
    charts.set(id, chart);
    if (timeline || scatter) {
        const points = datasets.flatMap((ds, datasetIndex) => ds.data.flatMap((v,index) =>
            v != null && (scatter || (datasetIndex === 0 && timeline[index])) ? [{datasetIndex,index}] : []));
        let cursor = points.length - 1;
        canvas.tabIndex = points.length ? 0 : -1;
        canvas.setAttribute('aria-describedby','chartHint');
        canvas.onkeydown = event => {
            if (!points.length || !['ArrowLeft','ArrowRight','Enter','Escape'].includes(event.key)) return;
            event.preventDefault();
            if (event.key === 'Escape') return canvas.blur();
            if (event.key === 'ArrowLeft') cursor = Math.max(0, cursor - 1);
            if (event.key === 'ArrowRight') cursor = Math.min(points.length - 1, cursor + 1);
            const point = points[cursor];
            const match = timeline ? timeline[point.index] : datasets[point.datasetIndex].data[point.index].rawMatch;
            if (event.key === 'Enter') return openMatch(match);
            chart.setActiveElements([point]);
            chart.tooltip.setActiveElements([point], {x:0,y:0});
            chart.update('none');
            document.getElementById('pointStatus').textContent = 'Матч ' + (cursor+1) + ' із ' + points.length + ', ' + match.map + ', ' + scoreText(match.score, match.Result);
        };
        canvas.onblur = () => {
            chart.setActiveElements([]);
            chart.tooltip.setActiveElements([], {x:0,y:0});
            chart.update('none');
        };
    } else if (config.type === 'radar') {
        canvas.setAttribute('aria-label', canvas.dataset.description + '. ' +
            labels.map((label,i) => label + ' — ' + datasets[0].data[i]).join('. '));
    } else if (config.type === 'doughnut') {
        canvas.setAttribute('aria-label', canvas.dataset.description + ' — ' + datasets[0].data[0]);
    } else if (labels && config.type === 'bar') {
        canvas.setAttribute('aria-label', canvas.dataset.description + '. ' +
            labels.map((label,i) => label + ' — ' + datasets[0].data[i] + ', перемог ' + datasets[1].data[i]).join('. '));
    }
}

export function destroyAllCharts() {
    charts.forEach(destroyChart);
    charts.clear();
}
