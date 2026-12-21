/**
 * Утиліти для безпечної роботи з DOM та санітизації
 */

export function escapeHtml(str) {
    return String(str ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function $(id) {
    return document.getElementById(id);
}

export function show(el) {
    if (typeof el === 'string') el = $(el);
    if (el) el.classList.remove('hidden');
}

export function hide(el) {
    if (typeof el === 'string') el = $(el);
    if (el) el.classList.add('hidden');
}

export function setText(id, value) {
    const el = $(id);
    if (el) el.textContent = value;
}
