/**
 * Головна точка входу додатку (Bootstrap & Event wiring)
 */

import { initAccessibility } from './components/accessibility.js';
import { initSearchBar } from './components/searchBar.js';
import { initTabs, switchTab } from './components/tabs.js';
import { renderPlayerHeader } from './components/playerHeader.js';
import { initSummaryTab, renderSummaryTab } from './components/summaryTab.js';
import { initMatchesTab, renderMatchesTab } from './components/matchesTab.js';
import { renderMapsTab } from './components/mapsTab.js';
import { renderActivityTab } from './components/activityTab.js';
import { renderAnalyticsTab } from './components/analyticsTab.js';
import { destroyAllCharts } from './charts/chartManager.js';

function setProfileUrl(name) {
    const url = new URL(location.href);
    url.searchParams.delete('nickname');
    if (name) url.searchParams.set('player', name);
    else url.searchParams.delete('player');
    window.history.replaceState(null, '', url);
}

function onSearchSuccess(data, isDeepScan, history, searchName) {
    setProfileUrl(searchName);
    destroyAllCharts();

    // Рендеримо всі модулі з ізоляцією помилок
    try { renderPlayerHeader(data); } catch (e) { console.error('Помилка renderPlayerHeader:', e); }
    try { renderSummaryTab(data, history); } catch (e) { console.error('Помилка renderSummaryTab:', e); }
    try { renderMatchesTab(true); } catch (e) { console.error('Помилка renderMatchesTab:', e); }
    try { renderMapsTab(data); } catch (e) { console.error('Помилка renderMapsTab:', e); }
    try { renderActivityTab(data); } catch (e) { console.error('Помилка renderActivityTab:', e); }
    try { renderAnalyticsTab(data); } catch (e) { console.error('Помилка renderAnalyticsTab:', e); }

    if (!isDeepScan) {
        switchTab('tab-summary');
    }
}

// Ініціалізація компонентів при старті
document.addEventListener('DOMContentLoaded', () => {
    initAccessibility();
    initSummaryTab();
    initMatchesTab();
    function clearProfile() {
        setProfileUrl(null);
        destroyAllCharts();
    }
    const { handleSearch, cancelSearch } = initSearchBar(onSearchSuccess, clearProfile);
    initTabs(() => {
        cancelSearch();
        clearProfile();
    });

    const copyStatus = document.getElementById('copyStatus');
    const share = document.getElementById('shareUrl');
    let timer;
    document.getElementById('copyProfile').addEventListener('click', async () => {
        const link = location.href;
        clearTimeout(timer);
        try {
            await navigator.clipboard.writeText(link);
            if (link !== location.href) return;
            share.classList.add('hidden');
            copyStatus.textContent = 'Посилання скопійовано';
            timer = setTimeout(() => { copyStatus.textContent = ''; }, 3000);
        } catch {
            if (link !== location.href) return;
            share.value = link;
            share.classList.remove('hidden');
            share.select();
            copyStatus.textContent = 'Скопіюйте виділене посилання';
        }
    });

    // Перевірка URL query params (?player=...)
    const params = new URLSearchParams(window.location.search);
    const playerParam = params.get('player') || params.get('nickname');
    if (playerParam) {
        const input = document.getElementById('nicknameInput');
        if (input) input.value = playerParam;
        handleSearch(playerParam);
    }
});
