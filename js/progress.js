/**
 * NARBE Color Splash - saved progress, in local storage like the other games.
 *
 * Each page saves under colorsplash:<book-id>:<page-id>, so adding or
 * reordering books never touches anything already saved:
 *   { status: 'partial' | 'done', mode, palette, fills: { r1: '#hex' | 'rainbow' | 'sparkle:#hex' },
 *     updated, finishedAt }
 * colorsplash:last remembers the page to Continue.
 * Not started = no entry (or an entry with no fills).
 */
window.NCS = window.NCS || {};

NCS.Progress = (function () {
    'use strict';

    const PREFIX = 'colorsplash:';
    const LAST = PREFIX + 'last';

    function key(book, page) { return PREFIX + book + ':' + page; }

    function read(k) {
        try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; }
    }
    function write(k, v) {
        try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { console.warn('[NCS] could not save', e); return false; }
    }

    function get(book, page) {
        const v = read(key(book, page));
        if (!v || typeof v !== 'object') return null;
        if (!v.fills || typeof v.fills !== 'object') v.fills = {};
        return v;
    }

    function save(book, page, data) {
        const v = Object.assign({}, data, { updated: Date.now() });
        if (!v.fills) v.fills = {};
        write(key(book, page), v);
        write(LAST, { book, page, mode: v.mode || null });
    }

    /** 'none' | 'partial' | 'done' */
    function status(book, page) {
        const v = get(book, page);
        if (!v) return 'none';
        if (v.status === 'done') return 'done';
        return Object.keys(v.fills).length ? 'partial' : 'none';
    }

    function doneCount(book, pageIds) {
        return pageIds.reduce((n, id) => n + (status(book, id) === 'done' ? 1 : 0), 0);
    }

    function last() {
        const v = read(LAST);
        return v && v.book && v.page ? v : null;
    }

    function resetPage(book, page) {
        try { localStorage.removeItem(key(book, page)); } catch (e) { /* storage unavailable */ }
        const l = last();
        if (l && l.book === book && l.page === page) { try { localStorage.removeItem(LAST); } catch (e) { /* none */ } }
    }

    function resetBook(book, pageIds) { pageIds.forEach(id => resetPage(book, id)); }

    function allKeys() {
        const keys = [];
        try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf(PREFIX) === 0) keys.push(k); } } catch (e) { /* none */ }
        return keys;
    }

    /** Everything, for moving to a new device. */
    function exportAll() {
        const out = { app: 'narbe-color-splash', version: 1, exported: new Date().toISOString(), progress: {} };
        allKeys().forEach(k => { out.progress[k] = read(k); });
        return out;
    }

    /** Merge an export back in. The newer copy of each page wins. Returns how many pages came in. */
    function importAll(data) {
        if (!data || data.app !== 'narbe-color-splash' || !data.progress) throw new Error('This is not a Color Splash progress file.');
        let n = 0;
        Object.keys(data.progress).forEach(k => {
            if (k.indexOf(PREFIX) !== 0) return;
            const incoming = data.progress[k], mine = read(k);
            if (k === LAST) { if (!mine) write(k, incoming); return; }
            if (!incoming || typeof incoming !== 'object') return;
            if (!mine || (incoming.updated || 0) >= (mine.updated || 0)) { write(k, incoming); n++; }
        });
        return n;
    }

    return { key, get, save, status, doneCount, last, resetPage, resetBook, exportAll, importAll };
})();
