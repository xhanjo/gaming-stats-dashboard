/**
 * Клієнт для взаємодії з Go API
 */

let localBase;
// Only a separately served local page needs the default Go address.
async function apiBase() {
    const here = globalThis.location;
    if (localBase !== undefined) return localBase;
    const probe = await fetch(new URL('vendor/style.css', here.href), {method: 'HEAD', cache: 'no-store'});
    localBase = probe.ok && !probe.headers.has('X-Dashboard-API') ? 'http://127.0.0.1:8080' : '';
    return localBase;
}

export async function fetchPlayerStats(nickname, limit = 30, signal) {
    let response;
    try {
        const here = globalThis.location;
        const separate = here && ['localhost','127.0.0.1','[::1]'].includes(here.hostname) && here.port !== '8080';
        const base = separate ? await apiBase() : '';
        response = await fetch(`${base}/api/player/${encodeURIComponent(nickname)}?limit=${limit}`, { signal });
    } catch (err) {
        throw new Error('Немає зв’язку з Go API. Запустіть сервер і відкрийте адресу з термінала.');
    }

    if (!response.ok) {
        let errorMsg = `Помилка сервера: статус ${response.status}`;
        try {
            const data = await response.json();
            if (data.error) errorMsg = data.error;
        } catch {
            errorMsg = `Сервер не повернув дані API (HTTP ${response.status}). Відкрийте сторінку за адресою Go-сервера з термінала.`;
        }
        throw new Error(errorMsg);
    }

    const data = await response.json();
    if (!data.games || !data.games.cs2) {
        throw new Error('Гравець не грає в CS2 на платформі FACEIT');
    }

    return data;
}
