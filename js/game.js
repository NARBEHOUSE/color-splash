/**
 * NARBE Color Splash - the game: opening pages, coloring, finishing.
 *
 * Modes (plan, "Game Modes"), all on the same pages:
 *   color     each press fills the next step with its color
 *   palette   pick one of the page's 3 palettes, then play like Color
 *   paint     the next section is highlighted; pick its color (3 suggestions or More colors)
 *   surprise  Surprise Me: a random page draws itself, then plays like Color
 * There are no wrong colors, no timers and no way to lose. Next Page moves on
 * at any time and whatever was colored is saved.
 *
 * A Simple High Contrast page (Settings > Simple High Contrast) uses the page's CVI version: 4 to 6 big
 * sections, saturated colors, black background. Its fills are saved on the
 * regions inside each section, so progress is shared between the two looks.
 *
 * The page sits in a coloring book (its cover color round it, rings on the left).
 * Opening a page from the bookshelf turns the cover over; Next Page and Color It
 * Again turn the page over, the next one already underneath.
 */
window.NCS = window.NCS || {};

NCS.Game = (function () {
    'use strict';

    const G = {
        bookId: null, book: null, pageId: null, page: null, view: null, cvi: false,
        mode: 'color', palette: 0, fills: {}, steps: [], sinceSurprise: 0, lastPaint: null,
        surpriseScope: null, finished: false, opening: 0
    };

    // Each book's cover color (the board round the page, and the cover that opens).
    const COVERS = {
        'winter-holidays': '#4A7BDB', seasons: '#45B26B', ocean: '#1FA3C4', 'flowers-trees': '#E0578A',
        skies: '#F08A3C', places: '#8B6BE0', 'things-that-go': '#E04B4B', 'treats-fun': '#E9A623', 'my-pages': '#6B5A80'
    };
    function coverColor(bookId) {
        if (COVERS[bookId]) return COVERS[bookId];
        let h = 0;
        for (const ch of String(bookId)) h = (h * 31 + ch.charCodeAt(0)) % 360;
        return 'hsl(' + h + ', 60%, 52%)';
    }

    function S() { return NCS.Settings; }
    function C() { return NCS.Colors; }
    function UI() { return NCS.UI; }
    function say(t) { return NCS.Voice.say(t); }

    // --- steps ---------------------------------------------------------------------------------

    /** The steps of the page as shown: [{ n, ids (paths on screen), regions (saved ids), label, color(i) }] */
    function buildSteps() {
        const p = G.page;
        if (G.cvi) {
            return p.cvi.slice().sort((a, b) => a.step - b.step).map(c => ({
                n: c.step, ids: [c.id], regions: c.regions.slice(), label: c.label, section: c
            }));
        }
        const by = new Map();
        p.regions.forEach(r => { if (!by.has(r.step)) by.set(r.step, []); by.get(r.step).push(r); });
        return [...by.keys()].sort((a, b) => a - b).map(n => {
            const rs = by.get(n);
            return { n, ids: rs.map(r => r.id), regions: rs.map(r => r.id), label: (p.stepLabels && p.stepLabels[n - 1]) || rs[0].label, rs };
        });
    }

    function region(id) { return G.page.regions.find(r => r.id === id); }
    function stepFilled(s) { return s.regions.every(id => !!G.fills[id]); }
    function nextStep() { return G.steps.find(s => !stepFilled(s)) || null; }
    function filledCount() { return G.steps.filter(stepFilled).length; }

    /** The color a step gets in Color/Palette/Surprise: { savedRegionId: fill } */
    function autoColors(s) {
        const out = {};
        const k = G.mode === 'palette' ? G.palette : 0;
        if (G.cvi) {
            const c = s.section, col = C().cvi(k ? (c.paletteColors[k] || c.color) : c.color);
            s.regions.forEach(id => { out[id] = col; });
        } else {
            s.rs.forEach(r => { out[r.id] = k ? (r.paletteColors[k] || r.color) : r.color; });
        }
        return out;
    }

    /** Saved fills -> what each path on screen shows. */
    function viewFills(fills) {
        if (!G.cvi) return Object.assign({}, fills);
        const out = {};
        G.page.cvi.forEach(c => {
            if (!c.regions.every(id => fills[id])) return;
            const big = c.regions.map(region).filter(Boolean).sort((a, b) => b.share - a.share)[0];
            out[c.id] = C().cvi(fills[big ? big.id : c.regions[0]]);
        });
        return out;
    }

    function save(status) {
        if (!G.page) return;
        const done = status === 'done' || (NCS.Progress.get(G.bookId, G.pageId) || {}).status === 'done';
        NCS.Progress.save(G.bookId, G.pageId, {
            status: done ? 'done' : (Object.keys(G.fills).length ? 'partial' : 'none'),
            mode: G.mode, palette: G.palette, fills: G.fills,
            finishedAt: (NCS.Progress.get(G.bookId, G.pageId) || {}).finishedAt || (status === 'done' ? Date.now() : undefined)
        });
    }

    // --- opening a page -----------------------------------------------------------------------------

    /**
     * Open a page. opts: { mode, fresh (Color It Again), drawIt (Surprise Me), restore (scan id),
     * turn: 'cover' (default: the book opens), 'page' (the page turns over) or 'none' }
     */
    function openPage(bookId, pageId, opts) {
        opts = opts || {};
        const token = ++G.opening;
        const cvi = !!S().get('cvi');
        UI().loading(true);
        return Promise.all([
            NCS.Library.book(bookId),
            NCS.Library.page(bookId, pageId, cvi)
        ]).then(function ([book, res]) {
            if (token !== G.opening) return;
            const turnKind = opts.turn || 'cover';
            if (G.view) { G.view.stopCelebrate(); G.view.skipDrawing(); }
            const turn = turnKind === 'none' ? null : NCS.Page.turnLeaf(UI().paperEl(),
                turnKind === 'page' ? {} : { cover: true, title: book.title, color: coverColor(bookId) });
            if (G.view) { G.view.destroy(); G.view = null; }
            G.bookId = bookId; G.book = book; G.pageId = pageId; G.page = res.data; G.cvi = cvi;
            G.mode = opts.mode || S().get('mode');
            const saved = opts.fresh ? null : NCS.Progress.get(bookId, pageId);
            G.fills = saved ? Object.assign({}, saved.fills) : {};
            G.palette = saved && saved.palette !== undefined && G.mode === 'palette' ? saved.palette : 0;
            G.paletteChosen = !!(saved && saved.mode === 'palette' && Object.keys(G.fills).length);
            G.finished = false;
            G.sinceSurprise = 0;
            G.steps = buildSteps();
            G.view = NCS.Page.create(UI().paperEl(), { page: G.page, svg: res.svg, cvi });
            G.view.setAll(viewFills(G.fills));
            UI().setBookColor(coverColor(bookId));
            if (turnKind !== 'none') NCS.Sound.pageTurn();
            if (turn) turn();
            if (opts.fresh) save();
            UI().loading(false);
            NCS.Sound.setAmbience((NCS.Library.bookInfo(bookId) || book || {}).ambient || book.ambient || 'music');
            NCS.Sound.ambienceOn(true);
            // Fetch the next page while this one is colored.
            const i = book.pages.findIndex(p => p.id === pageId);
            if (book.pages[i + 1]) NCS.Library.preload(bookId, book.pages[i + 1].id);
            if (opts.drawIt) return drawIt();
            if (G.mode === 'palette' && !G.paletteChosen && nextStep()) { UI().show('palette'); return; }
            startColoring(opts.restore, true);
        }).catch(function (e) {
            console.error('[NCS] could not open page', e);
            UI().loading(false);
            NCS.Voice.speak('Sorry, that page did not open.');
            UI().show('shelf');
        });
    }

    /**
     * Show the coloring bar (or the finish, if the page is already done). `line` is said
     * on arrival as the scan's own announcement, so the bar's first label never cuts it off.
     */
    function startColoring(restore, arriving, line) {
        if (!nextStep()) {
            UI().show('play', { restore });
            return finishPage(true);
        }
        UI().show('play', { restore: restore || null });
        if (G.mode === 'paint') focusPaintStep(arriving, line);
        else if (arriving || line) NCS.Input.announce(line || NCS.Describe.intro(G.page));
    }

    // --- Color, Palette and Surprise: one press, the next step ----------------------------------

    function colorNext() {
        if (!G.page || G.finished) return;
        const s = nextStep();
        if (!s) return finishPage();
        let fills = autoColors(s);
        let special = null;
        G.sinceSurprise++;
        // Every so often a press fills with a rainbow or sparkles (not in CVI: no busy patterns).
        const big = s.regions.map(region).filter(Boolean).reduce((m, r) => Math.max(m, r.share || 0), 0);
        if (S().get('surprises') && !G.cvi && G.sinceSurprise >= 6 && big < 0.2 && Math.random() < 0.14) {
            special = Math.random() < 0.5 ? 'rainbow' : 'sparkle';
            G.sinceSurprise = 0;
            Object.keys(fills).forEach(id => { fills[id] = special === 'rainbow' ? 'rainbow' : 'sparkle:' + C().baseHex(fills[id]); });
        }
        applyStep(s, fills, special);
    }

    function applyStep(s, fills, special) {
        Object.assign(G.fills, fills);
        save();
        const first = fills[s.regions[0]];
        if (special === 'rainbow') NCS.Sound.rainbow(); else if (special === 'sparkle') NCS.Sound.sparkle(); else NCS.Sound.splash(first);
        if (special) NCS.Voice.speak(special === 'rainbow' ? 'Rainbow!' : 'Sparkles!');
        const vf = viewFills(G.fills), shown = {};
        s.ids.forEach(id => { if (vf[id]) shown[id] = vf[id]; });
        UI().progress();
        const done = !nextStep();
        const p = G.view.brush(shown);
        if (done) p.then(() => finishPage());
        return p;
    }

    /** A press in free play (Pause: Hold Enter) or while Surprise Me draws. */
    function directPress() {
        if (G.view && G.view.drawing()) { G.view.skipDrawing(); return; }
        if (UI().current() !== 'play' || G.finished) return;
        if (G.mode === 'paint') return;
        colorNext();
    }

    // --- Paint --------------------------------------------------------------------------------------

    /** The three suggestions for a step, "same as last" first when it fits. */
    function suggestions(s) {
        let list;
        if (G.cvi) list = s.section.suggest.map(c => C().cvi(c));
        else {
            const r = s.rs.slice().sort((a, b) => b.share - a.share)[0];
            list = r.suggest.slice(0, 3);
        }
        if (G.lastPaint) {
            const i = list.indexOf(G.lastPaint);
            if (i > 0) { list.splice(i, 1); list.unshift(G.lastPaint); }
        }
        return [...new Set(list)].slice(0, 3);
    }

    function focusPaintStep(arriving, before) {
        const s = nextStep();
        if (!s) return;
        G.view.highlight(s.ids);
        UI().paintBar(s, suggestions(s));
        const line = arriving ? NCS.Describe.intro(G.page) + ' Pick a color for the ' + s.label + '.' : 'Now the ' + s.label + '.';
        NCS.Input.announce((before ? before + ' ' : '') + line);
    }

    function paintChoose(color) {
        const s = G.fixing || nextStep();
        if (!s) return;
        G.view.endPreview();
        G.lastPaint = color;
        const fills = {};
        s.regions.forEach(id => { fills[id] = color; });
        const fixing = !!G.fixing;
        G.fixing = null;
        G.view.highlight([]);
        const text = NCS.Describe.confirm(s.label, color);
        const last = !nextStep() || (nextStep() === s && G.steps.filter(x => !stepFilled(x)).length === 1);
        if (last) G.pendingLine = text;        // said just before the finish, not cut off by it
        applyStep(s, fills, null);
        if (last) { if (!G.finished && UI().current() !== 'play') UI().show('play'); return; }
        if (fixing) {
            UI().show('play', { restore: G.mode === 'paint' ? null : 'play:color' });
            if (G.mode === 'paint') focusPaintStep(false, text); else NCS.Input.announce(text);
            return;
        }
        const n = nextStep();
        G.view.highlight(n.ids);
        UI().paintBar(n, suggestions(n), true);
        NCS.Input.announce(text + ' Now the ' + n.label + '.');
    }

    // --- Palette ------------------------------------------------------------------------------------

    function choosePalette(k) {
        G.palette = k;
        G.paletteChosen = true;
        save();
        startColoring('play:color', false, G.page.palettes[k] + '! ' + NCS.Describe.intro(G.page));
    }

    // --- Surprise Me ----------------------------------------------------------------------------------

    function surprise(scope, turn) {
        G.surpriseScope = scope || null;
        const ids = scope ? [scope] : null;
        return NCS.Library.allPages(ids).then(function (all) {
            if (!all.length) return;
            const fresh = all.filter(x => NCS.Progress.status(x.book, x.page) === 'none' && !(x.book === G.bookId && x.page === G.pageId));
            const pool = fresh.length ? fresh : all.filter(x => !(x.book === G.bookId && x.page === G.pageId));
            const pick = (pool.length ? pool : all)[Math.floor(Math.random() * (pool.length || all.length))];
            return openPage(pick.book, pick.page, { mode: 'surprise', drawIt: true, turn: turn || 'cover' });
        });
    }

    function drawIt() {
        UI().show('drawing');
        G.view.setAll({});
        const n = (G.cvi ? G.page.cvi : G.page.regions).length;
        const seconds = Math.min(20, 10 + n / 4);
        NCS.Voice.speak("Watch it draw. What do you think it's going to be?");
        return G.view.drawOutline(seconds, function () { NCS.Sound.pop(); }).then(function () {
            if (UI().current() !== 'drawing' && UI().current() !== 'pause') return;
            G.view.setAll(viewFills(G.fills));
            NCS.Sound.tada();
            const line = "It's " + article(G.page.title) + '! ' + NCS.Describe.intro(G.page);
            if (UI().current() === 'drawing') startColoring('play:color', false, line);
            else G.drawnWhilePaused = true;
        });
    }
    function article(title) { const t = String(title).toLowerCase(); return /^(the|a|an) /.test(t) ? t : (/^[aeiou]/.test(t) ? 'an ' : 'a ') + t; }

    // --- finishing ------------------------------------------------------------------------------------

    function finishPage(already) {
        if (!G.page || G.finished) return;
        G.finished = true;
        const was = NCS.Progress.get(G.bookId, G.pageId) || {};
        const newSticker = was.status !== 'done';
        save('done');
        G.view.highlight([]);
        UI().show('finish', { newSticker });
        const bookDone = newSticker && G.book && G.book.pages.every(p => NCS.Progress.status(G.bookId, p.id) === 'done');
        G.view.celebrate(G.cvi ? 'sparkles' : G.page.finishAnimation, G.cvi ? [] : G.page.actors);
        if (!already) {
            if (bookDone) NCS.Sound.bookDone(); else NCS.Sound.finishSound(G.page.finishSound);
            if (newSticker) setTimeout(() => NCS.Sound.sticker(), 1400);
        }
        const text = (G.pendingLine ? G.pendingLine + ' ' : '') + NCS.Describe.finished(G.page, G.fills) +
            (bookDone ? ' You finished the whole book! It has a shiny new cover.' : newSticker ? ' You got a sticker!' : '');
        G.pendingLine = null;
        const ticket = NCS.Input.announce(text);
        NCS.Input.holdForSpeech(ticket, text);
    }

    function hearIt() {
        if (!G.page) return;
        const text = G.finished ? NCS.Describe.finished(G.page, G.fills) : NCS.Describe.hearIt(G.page, G.fills);
        const ticket = NCS.Voice.speak(text);
        NCS.Input.holdForSpeech(ticket, text);
    }

    function nextPage() {
        if (!G.page) return;
        NCS.Voice.cancel();
        save();
        if (G.mode === 'surprise') return surprise(G.surpriseScope, 'page');
        const pages = G.book.pages, i = pages.findIndex(p => p.id === G.pageId);
        const next = pages[(i + 1) % pages.length];
        return openPage(G.bookId, next.id, { restore: 'play:color', turn: 'page' });
    }

    function colorAgain() {
        NCS.Voice.cancel();
        return openPage(G.bookId, G.pageId, { mode: G.mode === 'surprise' ? 'color' : G.mode, fresh: true, restore: 'play:color', turn: 'page' });
    }

    // --- Fix a Spot --------------------------------------------------------------------------------------

    /** Groups for Fix a Spot: [{ name, steps: [step] }] (CVI: each section is its own group). */
    function fixGroups() {
        if (G.cvi) return [{ name: 'Sections', steps: G.steps.slice() }];
        const by = new Map();
        G.steps.forEach(s => {
            const g = s.rs[0].group || 'Picture';
            if (!by.has(g)) by.set(g, []);
            by.get(g).push(s);
        });
        return [...by.entries()].map(([name, steps]) => ({ name, steps }));
    }
    function fixPick(s) { G.fixing = s; G.view.highlight(s.ids); }
    function fixSuggestions(s) { return suggestions(s); }

    // --- pause, leaving -------------------------------------------------------------------------------------

    function pause() {
        const cur = UI().current();
        if (cur !== 'play' && cur !== 'drawing' && cur !== 'palette') return;
        G.pausedFrom = cur;
        if (G.view) G.view.endPreview();
        UI().show('pause');
    }

    function resume() {
        NCS.Voice.cancel();
        // Simple High Contrast or Play Mode changed in Settings while paused: reopen the page in the new way.
        const wantMode = G.mode === 'surprise' ? 'surprise' : S().get('mode');
        if (G.page && !G.finished && (S().get('cvi') !== G.cvi || wantMode !== G.mode)) {
            return openPage(G.bookId, G.pageId, { mode: wantMode === 'surprise' ? 'color' : wantMode, restore: 'play:color', turn: 'none' });
        }
        if (G.pausedFrom === 'drawing' && G.view && G.view.drawing()) { UI().show('drawing'); return; }
        if (G.drawnWhilePaused) { G.drawnWhilePaused = false; startColoring('play:color', false); return; }
        if (G.pausedFrom === 'palette' && G.mode === 'palette' && !G.paletteChosen) { UI().show('palette'); return; }
        if (G.finished) { UI().show('finish', { newSticker: false }); return; }
        startColoring(G.mode === 'paint' ? null : 'play:color', false);
    }

    function leavePage() {
        if (G.view) { G.view.stopCelebrate(); G.view.skipDrawing(); }
        if (G.page) save();
        NCS.Sound.ambienceOn(false);
        NCS.Voice.cancel();
    }

    function toShelf() { leavePage(); UI().show('shelf'); }

    function exit() {
        leavePage();
        NCS.Voice.speak('Goodbye.');
        try {
            if (window.parent && window.parent !== window) window.parent.postMessage({ action: 'focusBackButton' }, '*');
            else window.location.href = '/bennyshub/index.html';
        } catch (e) { console.warn('[NCS] Could not message the hub:', e); }
    }

    /** Continue: the last page played. */
    function continueLast() {
        const l = NCS.Progress.last();
        if (!l) return;
        return openPage(l.book, l.page, { mode: l.mode === 'surprise' || !l.mode ? undefined : S().get('mode') });
    }

    return {
        coverColor,
        G, openPage, startColoring, colorNext, directPress, paintChoose, choosePalette, surprise,
        finishPage, hearIt, nextPage, colorAgain, fixGroups, fixPick, fixSuggestions, pause, resume,
        toShelf, exit, continueLast, leavePage, suggestions, nextStep, filledCount, viewFills,
        stepsTotal: () => G.steps.length
    };
})();
