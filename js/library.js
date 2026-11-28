/**
 * NARBE Color Splash - the library: shelves, books and pages.
 *
 * Three levels of files, so the game only downloads what it needs (plan, "Data Format"):
 *   library/library.json                      shelves and books - read once, at start
 *   library/books/<book>/book.json             a book's pages - read when the book opens
 *   library/books/<book>/pages/<page>.json     one page; its .svg, -cvi.svg and -thumb.svg beside it
 * Covers and thumbnails are small SVGs. The next page is fetched while the
 * current one is being colored. Opening a book asks the service worker
 * (sw.js) to keep the whole book for offline use.
 *
 * Pages made in the Page Maker (editor.html) live in this browser's IndexedDB
 * as the book "my-pages" and join the library on the shelf chosen in Settings.
 */
window.NCS = window.NCS || {};

NCS.Library = (function () {
    'use strict';

    const BASE = 'library/';
    const cache = new Map();
    let library = null;
    let custom = { book: null, pages: new Map() };

    function getText(url) {
        if (cache.has(url)) return cache.get(url);
        const p = (typeof fetch === 'function'
            ? fetch(url).then(r => { if (!r.ok) throw new Error(r.status + ' ' + url); return r.text(); })
            : new Promise((resolve, reject) => {
                const x = new XMLHttpRequest();
                x.open('GET', url);
                x.onload = () => (x.status === 200 || x.status === 0) && x.responseText ? resolve(x.responseText) : reject(new Error(x.status + ' ' + url));
                x.onerror = () => reject(new Error('network ' + url));
                x.send();
            }));
        cache.set(url, p);
        p.catch(() => cache.delete(url));
        return p;
    }
    const getJson = url => getText(url).then(JSON.parse);

    // --- My Pages (IndexedDB) -------------------------------------------------------------------

    const DB = 'narbe-color-splash', STORE = 'pages';
    function openDb() {
        return new Promise((resolve, reject) => {
            if (!window.indexedDB) { reject(new Error('no IndexedDB')); return; }
            const req = indexedDB.open(DB, 1);
            req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' }); };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }
    function customAll() {
        return openDb().then(db => new Promise((resolve) => {
            const out = [];
            const tx = db.transaction(STORE, 'readonly'), cur = tx.objectStore(STORE).openCursor();
            cur.onsuccess = () => { const c = cur.result; if (c) { out.push(c.value); c.continue(); } else resolve(out); };
            cur.onerror = () => resolve(out);
        })).catch(() => []);
    }
    function customPut(rec) {
        return openDb().then(db => new Promise((resolve, reject) => {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).put(rec);
            tx.oncomplete = () => resolve(rec);
            tx.onerror = () => reject(tx.error);
        }));
    }
    function customDelete(id) {
        return openDb().then(db => new Promise((resolve) => {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).delete(id);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
        }));
    }

    function addCustom(records) {
        custom.pages = new Map(records.sort((a, b) => (a.created || 0) - (b.created || 0)).map(r => [r.id, r]));
        if (!records.length) { custom.book = null; return; }
        const shelf = (NCS.Settings && NCS.Settings.get('myPagesShelf')) || 'places';
        const first = records[0];
        custom.book = {
            id: 'my-pages', title: 'My Pages', shelf, custom: true,
            palettes: ['Classic', 'Sunset', 'Neon'], ambient: 'music', finishSound: 'fanfare',
            pages: records.map(r => ({ id: r.id, title: r.page.title, kind: r.page.kind, steps: r.page.steps, cviSteps: r.page.cvi.length }))
        };
        library.books = library.books.filter(b => b.id !== 'my-pages');
        library.books.push({ id: 'my-pages', title: 'My Pages', shelf, cover: null, coverPage: first.id, pageCount: records.length, custom: true });
        library.shelves.forEach(s => { s.books = s.books.filter(id => id !== 'my-pages'); });
        const host = library.shelves.find(s => s.id === shelf) || library.shelves[0];
        if (host) host.books.push('my-pages');
    }

    // --- loading -------------------------------------------------------------------------------

    function load() {
        return getJson(BASE + 'library.json').then(lib => {
            library = lib;
            return customAll().then(addCustom).then(() => library);
        });
    }

    function shelves() { return library ? library.shelves : []; }
    function shelf(id) { return shelves().find(s => s.id === id) || null; }
    function bookInfo(id) { return library ? library.books.find(b => b.id === id) || null : null; }

    function book(id) {
        if (id === 'my-pages') return Promise.resolve(custom.book);
        return getJson(BASE + 'books/' + id + '/book.json').then(b => {
            prefetchBook(id, b);
            return b;
        });
    }

    function bookDir(id) { return BASE + 'books/' + id + '/'; }

    /** A page's data and its picture: { data, svg } (cvi: the CVI picture instead). */
    function page(bookId, pageId, cvi) {
        if (bookId === 'my-pages') {
            const rec = custom.pages.get(pageId);
            if (!rec) return Promise.reject(new Error('missing page ' + pageId));
            return Promise.resolve({ data: rec.page, svg: cvi ? rec.cviSvg : rec.svg });
        }
        const dir = bookDir(bookId) + 'pages/';
        return getJson(dir + pageId + '.json').then(data =>
            getText(dir + (cvi ? data.cviSvg : data.svg)).then(svg => ({ data, svg })));
    }

    function pageData(bookId, pageId) {
        if (bookId === 'my-pages') {
            const rec = custom.pages.get(pageId);
            return rec ? Promise.resolve(rec.page) : Promise.reject(new Error('missing page ' + pageId));
        }
        return getJson(bookDir(bookId) + 'pages/' + pageId + '.json');
    }

    function thumb(bookId, pageId) {
        if (bookId === 'my-pages') {
            const rec = custom.pages.get(pageId);
            return rec ? Promise.resolve(rec.thumb || rec.svg) : Promise.reject(new Error('missing page ' + pageId));
        }
        return getText(bookDir(bookId) + 'pages/' + pageId + '-thumb.svg');
    }

    /** Fetch the next page (and its CVI version) while this one is being colored. */
    function preload(bookId, pageId) {
        if (bookId === 'my-pages') return;
        const cvi = NCS.Settings && NCS.Settings.get('cvi');
        page(bookId, pageId, cvi).catch(() => { /* fetched again when needed */ });
    }

    /** Ask the service worker to keep every file of this book for offline use. */
    function prefetchBook(id, b) {
        try {
            const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
            if (!sw || !b || !b.pages) return;
            const dir = new URL(bookDir(id), location.href).href;
            const urls = [dir + 'book.json'];
            b.pages.forEach(p => ['.json', '.svg', '-cvi.svg', '-thumb.svg'].forEach(x => urls.push(dir + 'pages/' + p.id + x)));
            sw.postMessage({ type: 'cache-book', urls });
        } catch (e) { /* no service worker */ }
    }

    /** Every page of every book, for Surprise Me: [{ book, page, title }]. */
    function allPages(bookIds) {
        const ids = bookIds || (library ? library.books.map(b => b.id) : []);
        return Promise.all(ids.map(id => book(id).then(b => (b ? b.pages : []).map(p => ({ book: id, page: p.id, title: p.title }))).catch(() => [])))
            .then(lists => [].concat.apply([], lists));
    }

    return {
        load, shelves, shelf, bookInfo, book, page, pageData, thumb, preload, allPages,
        reloadCustom: () => customAll().then(addCustom),
        custom: { all: customAll, put: customPut, remove: customDelete },
        _getText: getText
    };
})();
