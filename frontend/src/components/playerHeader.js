/**
 * Компонент шапки профілю гравця
 */

import { $, show, hide } from '../utils/dom.js';


export function renderPlayerHeader(data) {
    $('playerName').textContent = data.nickname;

    if (data.avatar) {
        const img = $('playerAvatar');
        img.onerror = () => {
            hide(img);
            show('playerAvatarFallback');
        };
        img.src = data.avatar;
        show(img);
        hide('playerAvatarFallback');
    } else {
        hide('playerAvatar');
        show('playerAvatarFallback');
    }

    if (data.country) {
        const flag = $('playerFlag');
        flag.src = `https://flagcdn.com/w40/${data.country.toLowerCase()}.png`;
        show(flag);
        try {
            flag.title = new Intl.DisplayNames(['uk'], { type: 'region' }).of(data.country.toUpperCase());
        } catch {
            flag.title = data.country.toUpperCase();
        }
    } else {
        hide('playerFlag');
    }

    const cs2Info = data.games?.cs2 || {};
    const elo = cs2Info.faceit_elo || 0;
    const lvl = cs2Info.skill_level || 1;

    const lvlIcon = $('playerLevelIcon');
    lvlIcon.onerror = () => {
        lvlIcon.onerror = null;
        lvlIcon.src = `https://cdn-frontend.faceit.com/m/master/app/assets/images/badges/skill_level_${lvl}_svg.svg`;
    };
    lvlIcon.src = `assets/level${lvl}.svg`;
    show(lvlIcon);
    hide('playerLevelFallback');

    $('playerElo').textContent = elo;

    $('linkFaceit').href = `https://www.faceit.com/en/players/${encodeURIComponent(data.nickname)}`;
    if (data.report?.source === 'demo') hide('linkFaceit'); else show('linkFaceit');
    const steamLink = $('linkSteam');
    if (data.steam_id_64) {
        steamLink.href = `https://steamcommunity.com/profiles/${encodeURIComponent(data.steam_id_64)}`;
        show(steamLink);
    } else {
        hide(steamLink);
    }

    const report = data.report;
    const dateLabel = value => {
        const date = new Date(value);
        return date.getTime() > 0 ? date.toLocaleString('uk-UA', {dateStyle:'short', timeStyle:'short'}) : 'невідомо';
    };
    const updated = $('updatedAt');
    updated.textContent = 'Оновлено ' + dateLabel(data.last_updated);
    updated.title = 'Профіль — ' + dateLabel(data.last_updated) + '\nІсторія — ' + dateLabel(report?.history_updated);
    $('copyStatus').textContent = '';
    hide('shareUrl');
    const notices = [];
    if (report?.source === 'demo') notices.push('Демонстраційні дані');
    if (report?.source === 'fallback') notices.push('FACEIT недоступний. Показано збережені дані.');
    else if (report?.partial) notices.push('Частину матчів не вдалося оновити.');
    if (report?.stats_unavailable) notices.push('Загальну статистику не вдалося оновити.');
    $('reportStatus').textContent = notices.join(' ');
    if (notices.length) show('reportStatus'); else hide('reportStatus');
    show('playerCard');
    const footer = $('appFooter');
    if (footer) show(footer);
}
