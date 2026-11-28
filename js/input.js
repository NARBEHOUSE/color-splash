/**
 * NARBE Color Splash - switch input (adapted from NARBE Space Explorer / Build n Ride).
 *
 * Every menu and the coloring bars are stationary CHOICE scans through the
 * hub's shared NarbeChoiceScanAdapter (ACCESSIBILITY.md section 4):
 *   Space, tap       move the highlight forward - on release
 *   Space, hold      scan backwards, repeating at the player's scan speed
 *   Enter, release   choose what is highlighted
 *   Auto Scan        the highlight moves by itself; Enter chooses
 *   click, tap       goes straight into the option, like every hub game: the highlight
 *                    is for switches and Auto Scan only, so a click never lights anything
 *                    up first, never needs a row opened first (a row's own buttons take
 *                    the click), and a screen a click opens starts on the blank step
 * Each loop has the hub's silent blank step; rows the player goes into loop
 * through a spoken Back stop.
 *
 * Three states are MECHANICS, not choices, and take presses directly:
 *   free play     (Settings > Pause: Hold Enter) every press colors, on the press
 *                 itself: Space, Enter, any key, a tap, any controller button. Holding
 *                 Enter waits, then a ring and beeps count down to Pause.
 *   drawing       (Surprise Me) any press skips to the finished outline.
 *   sweep         (Hold to Sweep, More colors, two switches) holding Space slides the
 *                 color round the ring, releasing stops; Enter chooses.
 * The shared scan manager filters bounce and too-quick repeats before any of
 * this sees a key; when it swallows a press it sends narbe-input-cancelled and
 * every half-held state here is cleared.
 */
window.NCS = window.NCS || {};

NCS.Input = (function () {
    'use strict';

    const BACK_SCAN_HOLD = 3000;     // hold Space this long to scan backwards (hub convention)
    const PAUSE_RING = 1200;         // the visible countdown after the hold has started to count
    const SWEEP_EVERY = 650;         // Hold to Sweep: one color this often

    let provider = function () { return []; };
    let items = [];
    let focused = null, lastFocusId = null;
    let choice = null;
    let enabled = true;
    let spaceHeld = false, enterHeld = false, braking = false, cancelSpaceRelease = false;
    let backTimer = null, backRepeat = null;
    let previousAuto = false;
    let windowActive = true;
    let highlightListener = null;
    let pauseTimer = null, swallowEnter = false;
    let sweepTimer = null;

    function SM() { return window.NarbeScanManager; }
    function scanInterval() { try { return SM().getScanInterval() || 2000; } catch (e) { return 2000; } }
    function mech() { return NCS.UI && NCS.UI.mechanic ? NCS.UI.mechanic() : null; }   // 'free' | 'drawing' | 'sweep' | null

    // --- the scan list ---------------------------------------------------------------------------

    function ensureChoice() {
        if (choice || !window.NarbeChoiceScanAdapter || !SM()) return choice;
        choice = window.NarbeChoiceScanAdapter.create({
            holdThreshold: BACK_SCAN_HOLD,
            stateHost: document.getElementById('ncs'),
            speak: function (text) { return NCS.Voice.speak(text); },
            onContext: function (context) { if (NCS.UI && NCS.UI.onContext) NCS.UI.onContext(context ? context.key : null); },
            onHighlight: function (item) {
                const previous = focused;
                focused = item ? item.source : null;
                paint();
                if (focused && previous !== focused && !focused.silentTick) NCS.Sound.tick();
                if (!item && document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
                if (highlightListener) highlightListener(focused);
            },
            onSelect: function (item) { if (item && item.source) run(item.source); }
        });
        return choice;
    }

    function toChoice(it) {
        return {
            id: it.id,
            label: function () { return typeof it.speak === 'function' ? it.speak() : it.speak; },
            element: it.el,
            labelElement: it.el,
            source: it
        };
    }

    function syncChoice(fresh, restoreId) {
        const c = ensureChoice();
        if (!c) return;
        if (!enabled || !items.length || mech() === 'free' || mech() === 'drawing') {
            c.sync(null);
            if (focused) { focused = null; paint(); if (highlightListener) highlightListener(null); }
            return;
        }
        const state = c.getState();
        if (!fresh && c.active && state && state.depth > 0) { c.setInputHeld(spaceHeld || enterHeld); return; }
        const context = NCS.UI.scanContext();
        c.sync({ key: context.key, statusHost: context.host, items: items.map(toChoice) }, { fresh: !!fresh, restoreId: restoreId || null });
        c.setInputHeld(spaceHeld || enterHeld);
    }

    function setProvider(fn) { provider = fn; refresh(true); }

    /**
     * Re-read the scan list. fresh: a new list, starting at the blank step (or on
     * restoreId). A plain refresh keeps the highlighted choice by identity.
     */
    function refresh(fresh, restoreId) {
        if (pointerUsed) restoreId = null;          // a click chose it: nothing lights up for a click
        items = (provider() || []).filter(it => it && it.el);
        if (fresh) { focused = null; lastFocusId = null; clearAll(); }
        wireClicks(items);
        syncChoice(fresh, restoreId);
        paint();
    }

    /** Go into a row: its items loop with a spoken Back stop (hub row pattern). */
    function enterRow(key, rowItems) {
        const c = ensureChoice();
        if (!c || !c.active) return false;
        const list = rowItems.filter(it => it && it.el);
        wireClicks(list);
        return c.enterGroup({ key, statusHost: NCS.UI.scanContext().host, items: list.map(toChoice) }, { wrap: true, backStop: true });
    }

    /**
     * A click or tap goes straight into the option (hub games all work this way): it never moves the
     * scan highlight, and a row (items with children) is only a frame - its own buttons take the click.
     */
    let pointerUsed = false;
    function wireClicks(list) {
        list.forEach(function (item) {
            if (item.children) wireClicks(item.children);
            if (item.noClick) return;               // a label the scan lights (Fix a Spot's part name): clicks go to the picture
            if (item.el.dataset.ncsWired === '1') { item.el._ncsItem = item; return; }
            item.el.dataset.ncsWired = '1';
            item.el._ncsItem = item;
            item.el.addEventListener('click', function (e) {
                const current = item.el._ncsItem;
                if (!current || !enabled || current.children) return;
                e.preventDefault();
                e.stopPropagation();
                pointerUsed = true;
                run(current);
            });
        });
    }

    /** Colour AND thickness AND a lift - never colour alone. */
    function paint() {
        document.querySelectorAll('.ncs-focus').forEach(el => el.classList.remove('ncs-focus'));
        const item = focused;
        if (!item || !item.el) { lastFocusId = null; return; }
        item.el.classList.add('ncs-focus');
        // In a scrolling list (Settings), keep the highlighted row on screen (its scroll-margin leaves room for the band).
        if (item.el.closest && item.el.closest('.ncs-scroll') && item.el.scrollIntoView) { try { item.el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* no layout */ } }
        if (item.id !== lastFocusId) {
            lastFocusId = item.id;
            if (typeof item.onFocus === 'function') { try { item.onFocus(); } catch (e) { console.warn('[NCS] onFocus', e); } }
        }
    }

    function run(item) {
        if (!item || typeof item.action !== 'function') return;
        if (!item.quiet) NCS.Sound.click();
        item.action(item);
    }

    function step(delta) { if (choice && choice.active) choice.step(delta); }
    function select() { if (choice && choice.active) choice.select(); }

    /** Speak a screen's arrival line ("park" is added while Auto passes the blank step). */
    function announce(text) {
        if (choice && choice.active) {
            let park = false;
            try {
                const s = SM().getSettings();
                park = choice.getState().index < 0 && s.autoScan && s.parking !== 'off';
            } catch (e) { /* no scan manager */ }
            return choice.announce(text + (park ? '. Park' : ''), { parkingLabel: park });
        }
        return NCS.Voice.speak(text);
    }

    // --- hold Space: scan backwards ---------------------------------------------------------------

    function startBackwardsScan() {
        step(-1);
        if (backRepeat) clearInterval(backRepeat);
        backRepeat = setInterval(function () { step(-1); }, scanInterval());
    }

    function clearSpaceState() {
        if (backTimer) { clearTimeout(backTimer); backTimer = null; }
        if (backRepeat) { clearInterval(backRepeat); backRepeat = null; }
        spaceHeld = false;
        cancelSpaceRelease = false;
    }

    // --- free play: hold Enter to pause -----------------------------------------------------------

    function startPauseHold() {
        stopPauseHold();
        const wait = Math.max(300, NCS.Settings.get('pauseHold') - PAUSE_RING);
        const total = wait + PAUSE_RING;
        const t0 = performance.now();
        let beeps = 0;
        pauseTimer = setInterval(function () {
            const t = performance.now() - t0;
            if (t >= wait) {
                NCS.UI.holdRing((t - wait) / PAUSE_RING);
                const b = Math.min(3, Math.floor((t - wait) / (PAUSE_RING / 3)) + 1);
                if (b > beeps) { beeps = b; NCS.Sound.beep(b); }
            }
            if (t >= total) {
                stopPauseHold();
                swallowEnter = true;          // its release must not choose anything on the pause menu
                NCS.Game.pause();
            }
        }, 40);
    }
    function stopPauseHold() {
        if (pauseTimer) clearInterval(pauseTimer);
        pauseTimer = null;
        if (NCS.UI && NCS.UI.holdRing) NCS.UI.holdRing(0);
    }

    // --- Hold to Sweep -----------------------------------------------------------------------------

    function startSweep() {
        stopSweep();
        NCS.UI.sweepStep(1);
        sweepTimer = setInterval(function () { if (mech() === 'sweep') NCS.UI.sweepStep(1); else stopSweep(); }, SWEEP_EVERY);
    }
    function stopSweep() { if (sweepTimer) clearInterval(sweepTimer); sweepTimer = null; }

    // --- presses -----------------------------------------------------------------------------------

    function isEnter(code) { return code === 'Enter' || code === 'NumpadEnter'; }
    function isSwitchKey(code) { return code === 'Space' || isEnter(code); }
    const IGNORED = ['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'NumLock', 'ScrollLock', 'ContextMenu'];

    /** A press while the game takes presses directly (free play, drawing). */
    function mechDown(kind, code, key, repeat, e) {
        if (key === 'Escape') { if (e) e.preventDefault(); if (!repeat) NCS.Game.pause(); return; }
        if (/^F\d+$/.test(key || '') || IGNORED.indexOf(key) >= 0) return;
        if (e) e.preventDefault();
        if (repeat) return;
        if (isEnter(code)) { enterHeld = true; swallowEnter = false; if (kind === 'free') startPauseHold(); }
        else if (code === 'Space') spaceHeld = true;
        NCS.Game.directPress();
    }

    function switchDown(code) {
        if (mech() === 'sweep') {
            if (code === 'Space') { if (!spaceHeld) { spaceHeld = true; startSweep(); } return; }
            enterHeld = true;
            return;
        }
        if (isEnter(code)) {
            enterHeld = true;
            swallowEnter = false;
            if (choice) choice.setInputHeld(true);
            return;
        }
        if (spaceHeld) clearSpaceState();          // a fresh press while "held": the release was lost
        if (choice && choice.brakePress()) { braking = true; return; }
        spaceHeld = true;
        if (choice) choice.setInputHeld(true);
        backTimer = setTimeout(function () { backTimer = null; if (spaceHeld) startBackwardsScan(); }, BACK_SCAN_HOLD);
    }

    function switchUp(code) {
        const m = mech();
        if (m === 'sweep') {
            if (code === 'Space') { spaceHeld = false; stopSweep(); return; }
            const was = enterHeld; enterHeld = false;
            if (was) NCS.UI.sweepChoose();
            return;
        }
        if (isEnter(code)) {
            stopPauseHold();
            const wasHeld = enterHeld, swallow = swallowEnter;
            enterHeld = false;
            swallowEnter = false;
            if (choice) choice.setInputHeld(spaceHeld);
            if (!wasHeld || swallow || m === 'free' || m === 'drawing') return;
            select();
            return;
        }
        if (braking) { braking = false; if (choice) choice.brakeRelease(); return; }
        const discard = cancelSpaceRelease, wasBack = backRepeat !== null, wasHeld = spaceHeld;
        clearSpaceState();
        if (choice) choice.setInputHeld(enterHeld);
        if (m === 'free' || m === 'drawing') return;
        if (wasHeld && !wasBack && !discard) step(1);
    }

    function onKeyDown(e) {
        if (!enabled || !windowActive || document.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
        const m = mech();
        if (m === 'free' || m === 'drawing') { mechDown(m, e.code, e.key, e.repeat, e); return; }
        if (e.key === 'Escape') {
            if (!e.repeat && NCS.UI.inPlay()) { e.preventDefault(); NCS.Game.pause(); }
            return;
        }
        if (!isSwitchKey(e.code)) return;
        e.preventDefault();
        if (e.repeat) return;
        pointerUsed = false;                        // a switch: the highlight is back in charge
        switchDown(e.code);
    }

    function onKeyUp(e) {
        if (!enabled) return;
        const m = mech();
        if ((m === 'free' || m === 'drawing') && !isSwitchKey(e.code)) return;
        if (!isSwitchKey(e.code)) return;
        e.preventDefault();
        switchUp(e.code);
    }

    function onCancelled(e) {
        const code = e.detail && e.detail.code;
        if (!code) { clearAll(); return; }
        if (choice) choice.cancelInput();
        braking = false;
        if (isEnter(code)) { enterHeld = false; swallowEnter = false; stopPauseHold(); }
        if (code === 'Space') { clearSpaceState(); stopSweep(); }
    }

    function clearAll() {
        clearSpaceState();
        stopPauseHold();
        stopSweep();
        enterHeld = false;
        braking = false;
        swallowEnter = false;
        if (choice) choice.cancelInput();
    }

    // --- game controllers: A is Enter, every other button is Space ----------------------------------

    let padPrev = {};
    function pollPads() {
        let pads = [];
        try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { pads = []; }
        for (const p of pads) {
            if (!p) continue;
            const prev = padPrev[p.index] || [];
            const cur = p.buttons.map(b => b.pressed);
            cur.forEach(function (down, i) {
                if (!enabled || !windowActive || document.hidden || down === !!prev[i]) return;
                const code = i === 0 ? 'Enter' : 'Space';
                const m = mech();
                if (down) { pointerUsed = false; if (m === 'free' || m === 'drawing') mechDown(m, code, 'Pad' + i, false, null); else switchDown(code); }
                else switchUp(code);
            });
            padPrev[p.index] = cur;
        }
        requestAnimationFrame(pollPads);
    }

    // --- lifecycle ---------------------------------------------------------------------------------

    function init() {
        try { previousAuto = !!SM().getSettings().autoScan; } catch (e) { previousAuto = false; }
        document.addEventListener('keydown', onKeyDown);
        document.addEventListener('keyup', onKeyUp);
        document.addEventListener('narbe-input-cancelled', onCancelled);
        window.addEventListener('blur', function () { windowActive = false; clearAll(); });
        window.addEventListener('focus', function () { windowActive = true; });
        window.addEventListener('pagehide', clearAll);
        document.addEventListener('visibilitychange', function () { if (document.hidden) clearAll(); });
        window.addEventListener('gamepaddisconnected', function (e) { clearAll(); if (e.gamepad) delete padPrev[e.gamepad.index]; });
        if (SM() && SM().subscribe) {
            SM().subscribe(function (next) {
                if (next.autoScan !== previousAuto && spaceHeld) {
                    if (backTimer) { clearTimeout(backTimer); backTimer = null; }
                    if (backRepeat) { clearInterval(backRepeat); backRepeat = null; }
                    cancelSpaceRelease = true;
                }
                previousAuto = next.autoScan;
                syncChoice(false);
            });
        }
        requestAnimationFrame(pollPads);
    }

    /** Suspend all input (used while How to Play is read aloud). */
    function setEnabled(on) { enabled = !!on; clearAll(); syncChoice(false); }

    return {
        init, setProvider, refresh, enterRow, paint, announce, setEnabled,
        wire: wireClicks,
        /** A choice made with the pointer somewhere other than a wired button (a part of the picture). */
        pointer() { pointerUsed = true; },
        onHighlight: fn => { highlightListener = fn; },
        focused: () => focused,
        focusedId: () => (focused ? focused.id : null),
        state: () => (choice ? choice.getState() : null),
        back: () => !!(choice && choice.back({ restore: true })),
        holdForSpeech: (ticket, text) => window.NarbeChoiceScanAdapter && window.NarbeChoiceScanAdapter.holdForSpeech(ticket, text),
        clearAll,
        /** Test hook: press and release a switch key exactly as a switch interface would. */
        _press(code) { switchDown(code); switchUp(code); }
    };
})();
