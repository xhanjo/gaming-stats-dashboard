// Shared UI state. Components render explicitly after each action.

class Store {
    constructor() {
        this.state = {
            player: null,
            matchHistory: [],
            currentMetric: 'kd',
            displayedMatchesCount: 0,
            isLoading: false,
            isDeepScanLoading: false,
            searchHistory: this.loadHistory(),
            errorMessage: null,
        };
    }

    getState() {
        return this.state;
    }

    setState(partialState) {
        this.state = { ...this.state, ...partialState };
    }

    loadHistory() {
        try {
            const saved = JSON.parse(localStorage.getItem('cs2_search_history'));
            return Array.isArray(saved)
                ? saved.filter(name => typeof name === 'string' && name.trim()).slice(0, 5)
                : [];
        } catch {
            return [];
        }
    }

    addToHistory(nickname) {
        if (!nickname) return;
        let history = this.state.searchHistory.filter(name => name.toLowerCase() !== nickname.toLowerCase());
        history.unshift(nickname);
        if (history.length > 5) history = history.slice(0, 5);

        this.saveHistory(history);
    }

    removeFromHistory(name) {
        this.saveHistory(this.state.searchHistory.filter(item => item !== name));
    }

    saveHistory(history) {
        try { localStorage.setItem('cs2_search_history', JSON.stringify(history)); } catch { /* Session only */ }
        this.setState({ searchHistory: history });
    }
}

export const store = new Store();
