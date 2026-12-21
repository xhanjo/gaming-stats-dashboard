/**
 * Компонент пошуку та історії
 */

import { $, show, hide } from '../utils/dom.js';
import { store } from '../state/store.js';
import { fetchPlayerStats } from '../api/playerApi.js';
import { getMatchTimestamp } from '../utils/dates.js';

// The demo endpoint expects the lowercase route for the empty profile.
function profileName(data) {
    return data.report?.source === 'demo' && data.nickname === 'Empty' ? 'empty' : data.nickname;
}

export function initSearchBar(onSearchSuccess, onLookupFailed) {
    const input = $('nicknameInput');
    const btn = $('searchBtn');
    const historyContainer = $('searchHistory');

    let sequence = 0;
    let pending;
    const handleSearch = async (nickname, limit = 30, isDeepScan = false) => {
        nickname = (nickname || input.value || '').trim();
        if (!nickname) return;

        const id = ++sequence;
        pending?.abort();
        pending = new AbortController();
        store.setState({ isLoading: !isDeepScan, isDeepScanLoading: isDeepScan, errorMessage: null });
        renderLoadingState();

        try {
            const data = await fetchPlayerStats(nickname, limit, pending.signal);
            if (id !== sequence) return;
            const searchName = profileName(data);
            store.addToHistory(searchName);
            input.value = searchName;
            
            const history = (data.recent_form?.match_history || []).slice();
            history.sort((a, b) => getMatchTimestamp(b) - getMatchTimestamp(a));

            store.setState({
                player: data,
                matchHistory: history,
                displayedMatchesCount: 0,
                errorMessage: null,
                isLoading: false,
                isDeepScanLoading: false
            });

            if (onSearchSuccess) {
                onSearchSuccess(data, isDeepScan, history, searchName);
            }
        } catch (err) {
            if (id !== sequence) return;
            if (!isDeepScan) {
                store.setState({ player: null, matchHistory: [], displayedMatchesCount: 0 });
                hide('appFooter');
                onLookupFailed?.();
            }
            store.setState({
                errorMessage: err.message,
                isLoading: false,
                isDeepScanLoading: false
            });
        } finally {
            if (id !== sequence) return;
            renderLoadingState();
            renderSearchHistory();
        }
    };

    btn.addEventListener('click', (e) => {
        e.preventDefault();
        handleSearch();
    });

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleSearch();
        }
    });

    $('cancelScan')?.addEventListener('click', cancelSearch);

    // Delegated click for search history tags
    if (historyContainer) {
        historyContainer.addEventListener('click', (e) => {
            const remove = e.target.closest('.remove-history');
            if (remove) {
                store.removeFromHistory(remove.dataset.name);
                renderSearchHistory();
                input.focus();
                return;
            }
            const tag = e.target.closest('.history-tag');
            if (tag) {
                const name = tag.dataset.name;
                if (name) {
                    input.value = name;
                    handleSearch(name);
                }
            }
        });
    }

    // Deep scan button event listener
    const deepScanBtn = $('deepScanBtn');
    if (deepScanBtn) {
        deepScanBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const state = store.getState();
            if (state.player && state.player.nickname) {
                handleSearch(profileName(state.player), 200, true);
            }
        });
    }

    renderSearchHistory();

    function cancelSearch() {
        sequence++;
        pending?.abort();
        pending = null;
        store.setState({ isLoading: false, isDeepScanLoading: false, errorMessage: null });
        renderLoadingState();
    }

    return { handleSearch, cancelSearch };
}

function renderLoadingState() {
    const { isLoading, isDeepScanLoading, errorMessage } = store.getState();

    const btn = $('searchBtn');
    const spinner = $('btnSpinner');
    const mainLoader = $('mainLoader');
    const card = $('playerCard');
    const input = $('nicknameInput');
    const errorEl = $('errorMessage');
    const deepScanBtn = $('deepScanBtn');

    if (isLoading) {
        btn.disabled = true;
        show(spinner);
        show(mainLoader);
        hide(card);
        hide('appFooter');
        input.disabled = true;
    } else {
        btn.disabled = false;
        hide(spinner);
        hide(mainLoader);
        input.disabled = false;
    }

    if (deepScanBtn) deepScanBtn.disabled = isDeepScanLoading;

    if (isDeepScanLoading) show('scanStatus'); else hide('scanStatus');
    if (errorMessage) {
        errorEl.textContent = errorMessage;
        show(errorEl);
    } else {
        hide(errorEl);
    }
}

export function renderSearchHistory() {
    const container = $('searchHistory');
    if (!container) return;

    const { searchHistory } = store.getState();
    container.innerHTML = '';

    searchHistory.forEach(name => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.name = name;
        btn.textContent = name;
        btn.className = 'history-tag font-bold';
        const chip = document.createElement('span');
        chip.className = 'history-chip';
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'remove-history';
        remove.textContent = '×';
        remove.dataset.name = name;
        remove.ariaLabel = remove.title = 'Видалити з історії — ' + name;
        chip.appendChild(btn);
        chip.appendChild(remove);
        container.appendChild(chip);
    });
}
