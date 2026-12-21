/**
 * Компонент навігації по вкладках
 */

import { $, show, hide } from '../utils/dom.js';
import { store } from '../state/store.js';

const TABS = ['tab-summary', 'tab-matches', 'tab-maps', 'tab-activity', 'tab-analytics'];

export function initTabs(onHome) {
    const tabsContainer = $('profileTabs');
    if (!tabsContainer) return;

    tabsContainer.addEventListener('click', (e) => {
        const btn = e.target.closest('.tab-btn');
        if (!btn) return;

        const tabId = btn.id.replace('btn-', '');
        if (TABS.includes(tabId)) {
            switchTab(tabId);
        }
    });

    for (const id of TABS) {
        const btn = $('btn-' + id);
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-controls', id);
        $(id).setAttribute('role', 'tabpanel');
        $(id).setAttribute('aria-labelledby', btn.id);
        $(id).tabIndex = 0;
    }
    tabsContainer.addEventListener('keydown', event => {
        const i = TABS.indexOf(event.target.getAttribute('aria-controls'));
        if (i < 0) return;
        const n = TABS.length;
        const next = { ArrowRight: (i+1)%n, ArrowLeft: (i+n-1)%n, Home: 0, End: n-1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        switchTab(TABS[next]);
        $('btn-' + TABS[next]).focus();
    });

    const logo = $('homeLogo');
    if (logo) {
        logo.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                logo.click();
            }
        });
        logo.addEventListener('click', () => {
            onHome();
            goHome();
        });
    }
}

export function switchTab(tabId) {
    TABS.forEach(t => {
        const el = $(t);
        const btn = $(`btn-${t}`);

        btn.setAttribute('aria-selected', String(t === tabId));
        btn.tabIndex = t === tabId ? 0 : -1;
        if (t === tabId) {
            show(el);
            if (btn) {
                btn.className = "tab-btn pb-3 text-sm font-bold text-faceit border-b-2 border-faceit transition-all";
            }
        } else {
            hide(el);
            if (btn) {
                btn.className = "tab-btn pb-3 text-sm font-bold text-gray-400 border-b-2 border-transparent hover:text-gray-200 transition-all";
            }
        }
    });

    window.dispatchEvent(new CustomEvent('tab-switched', { detail: { tabId } }));
}

export function goHome() {
    hide('playerCard');
    const footer = $('appFooter');
    if (footer) hide(footer);
    hide('errorMessage');
    $('nicknameInput').value = '';
    switchTab('tab-summary');
    store.setState({ player: null, matchHistory: [], displayedMatchesCount: 0 });
}
