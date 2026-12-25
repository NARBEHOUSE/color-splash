/**
 * NARBE Color Splash - the screens.
 *
 * Bookshelf (home) > shelf > book > page > coloring, plus Surprise Me, Pause,
 * Finish, Fix a Spot, Settings, How to Play and dialogs. Every list a player
 * meets while coloring has at most four choices (plan, "Four choices at most"):
 * long lists are scanned row first, then the item, and every row the player
 * goes into loops through a spoken Back stop (the hub's row pattern), so there
 * are no extra Back buttons in it. Every new screen opens with nothing
 * highlighted (or parked, with Auto Scan and Parking on), as everywhere in the hub.
 *
 * Simple High Contrast: white on black, thick bright outlines, big simple pages (style.css
 * keeps every choice on screen).
 */
window.NCS = window.NCS || {};

NCS.UI = (function () {
    'use strict';

    let screen = 'loading';
    const el = {};
    const view = { shelfPick: null, shelfId: null, bookId: null, pagesAt: 0, settingsFrom: 'shelf', settingsPage: 'top', helpPage: 0, fix: null, dialog: null, booksAt: 0 };

    const S = () => NCS.Settings, G = () => NCS.Game.G;
    function node(tag, cls, parent, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        if (parent) parent.appendChild(n);
        return n;
    }
    function button(cls, parent, text) { const b = node('button', 'ncs-btn ' + (cls || ''), parent, text); b.type = 'button'; return b; }
    function vm() { return window.NarbeVoiceManager; }
    function sm() { return window.NarbeScanManager; }
    function autoOn() { try { return !!sm().getSettings().autoScan; } catch (e) { return false; } }

    // --- icons (simple, bold, original) -------------------------------------------------------------
    const svg = body => '<svg class="ncs-icon" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' + body + '</svg>';
    const ICON = {
        brush: svg('<path d="M30 6l12 12-16 16-12-12z" class="ncs-i-fill"/><path d="M14 22l12 12"/><path d="M12 26c-5 1-7 5-7 9 0 3-1 5-3 6 6 2 14 0 16-6"/>'),
        bucket: svg('<path d="M10 20l14-12 16 16-14 12z" class="ncs-i-fill"/><path d="M40 26c2 4 4 7 4 10a4 4 0 0 1-8 0c0-3 2-6 4-10z" class="ncs-i-fill2"/>'),
        pause: svg('<rect x="12" y="10" width="8" height="28" rx="3" class="ncs-i-solid"/><rect x="28" y="10" width="8" height="28" rx="3" class="ncs-i-solid"/>'),
        next: svg('<path d="M10 8h18l10 10v22H10z"/><path d="M28 8v10h10"/><path d="M20 26h12M26 20l6 6-6 6"/>'),
        play: svg('<circle cx="24" cy="24" r="17"/><path d="M20 16l12 8-12 8z" class="ncs-i-solid"/>'),
        hand: svg('<path d="M17 25V12a3 3 0 0 1 6 0v10M23 21V9a3 3 0 0 1 6 0v12M29 21v-8a3 3 0 0 1 6 0v14c0 8-5 13-12 13-5 0-8-3-11-8l-4-7a3 3 0 0 1 5-3l3 4"/>'),
        ear: svg('<path d="M16 30c0-12 2-20 10-20s10 6 10 12c0 8-8 8-8 14a6 6 0 0 1-12 0"/><path d="M22 22a4 4 0 0 1 8 0"/>'),
        more: svg('<circle cx="12" cy="24" r="3.5" class="ncs-i-solid"/><circle cx="24" cy="24" r="3.5" class="ncs-i-solid"/><circle cx="36" cy="24" r="3.5" class="ncs-i-solid"/>'),
        fix: svg('<path d="M8 40l6-2 22-22-4-4-22 22z" class="ncs-i-fill"/><path d="M30 10l8 8"/><path d="M36 38h8"/>'),
        shelf: svg('<path d="M6 40h36M6 26h36"/><rect x="9" y="12" width="6" height="14"/><rect x="17" y="8" width="6" height="18"/><rect x="27" y="14" width="6" height="12" transform="rotate(-10 30 20)"/><rect x="12" y="30" width="6" height="10"/><rect x="22" y="28" width="7" height="12"/>'),
        gear: svg('<circle cx="24" cy="24" r="6"/><path d="M24 6v6M24 36v6M6 24h6M36 24h6M11 11l4 4M33 33l4 4M37 11l-4 4M15 33l-4 4"/><circle cx="24" cy="24" r="13"/>'),
        exit: svg('<path d="M28 10H12v28h16"/><path d="M24 24h14"/><path d="M32 18l6 6-6 6"/>'),
        help: svg('<circle cx="24" cy="24" r="17"/><path d="M19 19a5 5 0 1 1 5 7v2"/><circle cx="24" cy="34" r="1.8" class="ncs-i-solid"/>'),
        star: svg('<path d="M24 5l5.6 12.2 13.4 1.4-10 9 2.9 13.2L24 34.2 12.1 40.8 15 27.6 5 18.6l13.4-1.4z" class="ncs-i-fill"/>'),
        dice: svg('<rect x="8" y="8" width="32" height="32" rx="7"/><circle cx="17" cy="17" r="3" class="ncs-i-solid"/><circle cx="31" cy="31" r="3" class="ncs-i-solid"/><circle cx="24" cy="24" r="3" class="ncs-i-solid"/>'),
        again: svg('<path d="M38 20a15 15 0 1 0 1 10"/><path d="M40 8v12H28"/>'),
        save: svg('<path d="M24 8v22M15 22l9 9 9-9"/><path d="M8 36v4h32v-4"/>'),
        back: svg('<path d="M30 12 18 24l12 12"/>'),
        palette: svg('<path d="M24 6C13 6 6 14 6 23c0 8 6 12 11 12 4 0 4 4 6 6 2 2 7 1 11-1 6-3 8-9 8-15 0-11-8-19-18-19z"/><circle cx="16" cy="20" r="3" class="ncs-i-solid"/><circle cx="24" cy="14" r="3" class="ncs-i-solid"/><circle cx="33" cy="18" r="3" class="ncs-i-solid"/>'),
        rainbow: svg('<path d="M6 34a18 18 0 0 1 36 0" stroke="#E53935"/><path d="M11 34a13 13 0 0 1 26 0" stroke="#FDD835"/><path d="M16 34a8 8 0 0 1 16 0" stroke="#1E88E5"/>')
    };
    function iconBtn(cls, parent, label, icon) {
        const b = button(cls, parent);
        node('span', 'ncs-chip', b).innerHTML = ICON[icon] || '';
        node('span', 'ncs-label', b, label);
        return b;
    }

    // --- build --------------------------------------------------------------------------------------

    function build() {
        el.root = document.getElementById('ncs');
        el.caption = node('div', 'ncs-caption', el.root); el.caption.id = 'ncs-caption'; el.caption.hidden = true;
        el.caption.setAttribute('aria-live', 'polite');
        el.live = node('div', 'ncs-sr', el.root); el.live.setAttribute('aria-live', 'polite');

        // Bookshelf (home).
        el.shelf = node('section', 'ncs-screen ncs-shelf', el.root);
        const head = node('header', 'ncs-head', el.shelf);
        const brand = node('div', 'ncs-brand', head);
        node('span', 'ncs-logo', brand).innerHTML = logoSvg();
        const words = node('div', 'ncs-brand-words', brand);
        node('span', 'ncs-brand-narbe', words, 'NARBE');
        node('h1', 'ncs-brand-title', words, 'Color Splash').dataset.text = 'Color Splash';   // the rainbow copy on top (css)
        el.shelfTitle = node('p', 'ncs-head-sub', head);
        el.modeChip = node('span', 'ncs-mode-chip', head);
        el.shelfStatus = node('div', 'ncs-scan-status', el.shelf);
        el.continueBtn = button('ncs-continue', el.shelf);
        el.shelfRows = node('div', 'ncs-shelf-rows', el.shelf);
        el.menuRow = node('div', 'ncs-row ncs-menu-row', el.shelf);
        el.menuBtns = {
            surprise: iconBtn('ncs-menu-btn', el.menuRow, 'Surprise Me', 'dice'),
            mode: iconBtn('ncs-menu-btn ncs-mode-btn', el.menuRow, 'Play Mode', 'bucket'),
            settings: iconBtn('ncs-menu-btn', el.menuRow, 'Settings', 'gear'),
            exit: iconBtn('ncs-menu-btn', el.menuRow, 'Exit Game', 'exit')
        };
        el.modeValue = node('span', 'ncs-menu-value', el.menuBtns.mode);
        el.shelfBack = iconBtn('ncs-pick-back', el.shelf, 'Back', 'back');

        // Books on a shelf, and pages in a book (the same picker).
        el.picker = node('section', 'ncs-screen ncs-picker', el.root);
        const ph = node('header', 'ncs-head ncs-head-small', el.picker);
        el.pickTitle = node('h2', 'ncs-title', ph);
        el.pickSub = node('p', 'ncs-head-sub', ph);
        el.pickStatus = node('div', 'ncs-scan-status', el.picker);
        el.pickGrid = node('div', 'ncs-pick-grid', el.picker);
        el.pickNav = node('div', 'ncs-pick-nav', el.picker);
        el.pickMore = iconBtn('ncs-nav-btn', el.pickNav, 'More', 'more');
        el.pickBack = iconBtn('ncs-nav-btn', el.pickNav, 'Back', 'back');

        // Surprise Me chooser.
        el.surprise = node('section', 'ncs-screen ncs-center', el.root);
        const sc = node('div', 'ncs-card', el.surprise);
        node('h2', 'ncs-title', sc, 'Surprise Me');
        node('p', 'ncs-sub', sc, 'A page draws itself. What will it be?');
        el.surpriseStatus = node('div', 'ncs-scan-status', sc);
        const sl = node('div', 'ncs-list', sc);
        el.surpriseAny = iconBtn('ncs-item', sl, 'Any Book', 'dice');
        el.surpriseChoose = iconBtn('ncs-item', sl, 'Choose a Book', 'shelf');
        el.surpriseBack = iconBtn('ncs-item', sl, 'Back', 'back');

        // Coloring.
        el.play = node('section', 'ncs-screen ncs-play', el.root);
        const top = node('div', 'ncs-topbar', el.play);
        el.playTitle = node('h2', 'ncs-play-title', top);
        const prog = node('div', 'ncs-progress', top);
        el.progFill = node('span', 'ncs-progress-fill', prog);
        el.progText = node('span', 'ncs-progress-text', top);
        el.playMode = node('span', 'ncs-mode-chip', top);
        el.stage = node('div', 'ncs-stage', el.play);
        // The page sits in a spiral coloring book: the cover board round it, rings down the left,
        // and the pages underneath peeking out. Leaves that turn go in the slot over the paper.
        el.book = node('div', 'ncs-book', el.stage);
        const slot = node('div', 'ncs-slot', el.book);
        el.paper = node('div', 'ncs-paper', slot);
        const rings = node('div', 'ncs-rings', el.book);
        rings.setAttribute('aria-hidden', 'true');
        for (let i = 0; i < 9; i++) node('i', null, rings);
        el.loading = node('div', 'ncs-loading', el.stage);
        node('div', 'ncs-spinner', el.loading);
        el.bar = node('div', 'ncs-bar', el.play);
        el.playStatus = node('div', 'ncs-scan-status', el.play);
        // Color bar.
        el.colorBar = node('div', 'ncs-bar-row ncs-color-bar', el.bar);
        el.colorBtn = button('ncs-bar-btn ncs-color-btn', el.colorBar);
        el.colorBtn.innerHTML = '<span class="ncs-chip">' + ICON.bucket + '</span><span class="ncs-label">Color</span><span class="ncs-next-swatch"></span>';
        el.pauseBtn = iconBtn('ncs-bar-btn ncs-pause-btn', el.colorBar, 'Pause', 'pause');
        el.nextBtn = iconBtn('ncs-bar-btn ncs-next-btn', el.colorBar, 'Next Page', 'next');
        // Paint bar.
        el.paintBar = node('div', 'ncs-bar-row ncs-paint-bar', el.bar);
        el.swatches = [0, 1, 2].map(() => {
            const b = button('ncs-bar-btn ncs-swatch-btn', el.paintBar);
            node('span', 'ncs-swatch', b);
            node('span', 'ncs-label', b);
            return b;
        });
        el.moreBtn = iconBtn('ncs-bar-btn ncs-more-btn', el.paintBar, 'More Colors', 'rainbow');
        el.paintPause = iconBtn('ncs-bar-btn ncs-pause-btn', el.paintBar, 'Pause', 'pause');
        // Free play (Pause: Hold Enter): just a Pause button for mouse and touch, with the hold ring.
        el.holdBar = node('div', 'ncs-bar-row ncs-hold-bar', el.bar);
        el.holdHint = node('span', 'ncs-hold-hint', el.holdBar);
        el.holdPause = iconBtn('ncs-bar-btn ncs-pause-btn ncs-hold-pause', el.holdBar, 'Pause', 'pause');
        el.ring = node('span', 'ncs-ring', el.holdPause);
        el.drawHint = node('div', 'ncs-draw-hint', el.bar, 'Press to see it now');
        el.drawPause = iconBtn('ncs-bar-btn ncs-pause-btn ncs-draw-pause', el.bar, 'Pause', 'pause');
        // Fix a Spot happens on the picture itself: the part lit up on the picture is named here; once a part is
        // picked, its colors take the bar. (A click on the picture picks the part under the pointer.)
        el.fixBar = node('div', 'ncs-bar-row ncs-fix-bar', el.bar);
        el.fixSpot = node('div', 'ncs-bar-btn ncs-fix-spot', el.fixBar);
        node('span', 'ncs-chip', el.fixSpot).innerHTML = ICON.fix || '';
        el.fixSpotLabel = node('span', 'ncs-label', el.fixSpot, 'Fix a Spot');
        el.fixColorBtns = [0, 1, 2].map(() => { const b = button('ncs-bar-btn ncs-swatch-btn', el.fixBar); node('span', 'ncs-swatch', b); node('span', 'ncs-label', b); return b; });
        el.fixMore = iconBtn('ncs-bar-btn ncs-more-btn', el.fixBar, 'More Colors', 'rainbow');
        el.fixBack = iconBtn('ncs-bar-btn ncs-fix-back', el.fixBar, 'Back', 'back');

        // More colors (Paint and Fix a Spot).
        el.more = node('div', 'ncs-more', el.play);
        el.more.hidden = true;
        el.moreTitle = node('h3', 'ncs-more-title', el.more, 'More colors');
        el.moreGroups = node('div', 'ncs-more-groups', el.more);
        el.moreGroupEls = NCS.Colors.RING.map(g => {
            const ge = node('div', 'ncs-more-group', el.moreGroups);
            ge.setAttribute('role', 'button');
            ge.dataset.group = g.id;
            node('span', 'ncs-more-group-name', ge, g.name);
            const sw = node('div', 'ncs-more-hues', ge);
            ge._hues = g.hues.map(h => {
                const b = button('ncs-hue', sw);
                b.setAttribute('aria-label', h.name);
                b.style.setProperty('--c', NCS.Colors.hueColor(h));
                node('span', 'ncs-hue-name', b, h.name);
                return b;
            });
            return ge;
        });
        el.moreShades = node('div', 'ncs-more-shades', el.more);
        el.shadeBtns = [0, 1, 2, 3].map(() => { const b = button('ncs-shade', el.moreShades); node('span', 'ncs-hue-name', b); return b; });
        el.sweepRing = node('div', 'ncs-sweep', el.more);

        // Overlay card over the picture: palette, pause, finish, fix.
        el.over = node('div', 'ncs-over', el.play);
        el.overCard = node('div', 'ncs-card ncs-over-card', el.over);
        el.overTitle = node('h2', 'ncs-title', el.overCard);
        el.overSub = node('p', 'ncs-sub', el.overCard);
        el.overStatus = node('div', 'ncs-scan-status', el.overCard);
        el.overBody = node('div', 'ncs-over-body', el.overCard);
        el.overFoot = node('div', 'ncs-over-foot', el.overCard);
        el.sticker = node('div', 'ncs-sticker-pop', el.play);
        el.savePic = iconBtn('ncs-save-pic', el.play, 'Save Picture', 'save');
        el.savePic.title = 'Save this picture as a PNG file';

        // Settings, help, dialogs.
        el.settings = node('section', 'ncs-screen ncs-center', el.root);
        el.settingsCard = node('div', 'ncs-card ncs-card-wide', el.settings);
        el.settingsTitle = node('h2', 'ncs-title', el.settingsCard);
        el.settingsStatus = node('div', 'ncs-scan-status', el.settingsCard);
        el.settingsList = node('div', 'ncs-settings-list ncs-scroll', el.settingsCard);

        el.help = node('section', 'ncs-screen ncs-center', el.root);
        const hc = node('div', 'ncs-card ncs-card-wide', el.help);
        el.helpStatus = node('div', 'ncs-scan-status', hc);
        el.helpTitle = button('ncs-help-title', hc);
        el.helpTitle.innerHTML = '<span class="ncs-chip">' + ICON.ear + '</span><span>How to Play</span>';
        el.helpStep = node('p', 'ncs-help-step', hc);
        el.helpBody = node('div', 'ncs-help-body', hc);
        const hn = node('div', 'ncs-list ncs-list-row', hc);
        el.helpMore = iconBtn('ncs-item', hn, 'More Help', 'more');
        el.helpBack = iconBtn('ncs-item', hn, 'Back', 'back');

        el.dialog = node('section', 'ncs-screen ncs-center ncs-dialog', el.root);
        const dc = node('div', 'ncs-card', el.dialog);
        el.dialogTitle = node('h2', 'ncs-title', dc);
        el.dialogText = node('p', 'ncs-sub ncs-dialog-text', dc);
        el.dialogStatus = node('div', 'ncs-scan-status', dc);
        const dl = node('div', 'ncs-list', dc);
        el.dialogSafe = iconBtn('ncs-item', dl, 'Cancel', 'back');
        el.dialogGo = iconBtn('ncs-item ncs-item-warn', dl, 'OK', 'play');

        el.file = node('input', '', el.root);
        el.file.type = 'file'; el.file.accept = '.json,application/json'; el.file.hidden = true;

        wirePointers();
        window.addEventListener('resize', fit);
        try { vm().onSettingsChange(refreshSettingsValues); sm().subscribe(refreshSettingsValues); } catch (e) { /* managers missing */ }
        S().onChange(applyLook);
        applyLook();
    }

    function logoSvg() {
        return '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 4c6 8 18 6 22 16s-4 14 2 22-6 16-16 14-14 6-22 0-14-8-12-18-6-16 4-24S26-4 32 4z" fill="#FF5A5F"/>' +
            '<circle cx="20" cy="26" r="7" fill="#FFD23F"/><circle cx="40" cy="22" r="6" fill="#3EC1D3"/><circle cx="36" cy="42" r="8" fill="#7BE07B"/><circle cx="20" cy="44" r="4" fill="#B57BFF"/></svg>';
    }

    function wirePointers() {
        // A tap on the picture colors in free play (and skips the Surprise Me drawing).
        el.stage.addEventListener('pointerdown', function (e) {
            if (e.button > 0) return;
            if (mechanic() === 'free' || mechanic() === 'drawing') { e.preventDefault(); NCS.Game.directPress(); }
        });
        [el.holdPause, el.drawPause].forEach(b => b.addEventListener('click', e => { e.preventDefault(); NCS.Game.pause(); }));
        el.stage.addEventListener('click', fixClick);
        el.file.addEventListener('change', function () {
            const f = el.file.files && el.file.files[0];
            el.file.value = '';
            if (!f) return;
            f.text().then(t => {
                const n = NCS.Progress.importAll(JSON.parse(t));
                NCS.Voice.speak('Progress imported. ' + n + ' pages came in.');
            }).catch(err => NCS.Voice.speak('That file did not work. ' + (err.message || '')));
        });
    }

    function applyLook() {
        const s = S();
        el.root.dataset.cvi = s.get('cvi') ? '1' : '0';
        el.root.dataset.motion = s.get('motion');
        el.root.style.setProperty('--hl', s.highlightColor());
        el.root.style.setProperty('--hl-ink', s.highlightInk());
        el.root.style.setProperty('--outline', s.outlineColor());
        document.body.classList.toggle('ncs-cvi', !!s.get('cvi'));
    }

    // --- screens --------------------------------------------------------------------------------------

    const SECTION = { shelf: 'shelf', books: 'picker', pages: 'picker', surprise: 'surprise', play: 'play', drawing: 'play', palette: 'play', pause: 'play', finish: 'play', fix: 'play', settings: 'settings', help: 'help', dialog: 'dialog' };

    function show(name, opts) {
        opts = opts || {};
        const prev = screen;
        screen = name;
        el.root.dataset.screen = name;
        if (name === 'play') el.holdHint.textContent = 'Press to color. Hold ' + window.NarbeSwitchInput.label('select') + ' to pause.';
        ['shelf', 'picker', 'surprise', 'play', 'settings', 'help', 'dialog'].forEach(k => el[k].classList.toggle('show', SECTION[name] === k));
        NCS.Sound.ambienceOn(SECTION[name] === 'play' && !!G().page);
        el.over.classList.toggle('show', ['palette', 'pause', 'finish'].indexOf(name) >= 0);
        el.over.dataset.kind = name;
        el.savePic.hidden = name !== 'finish';
        el.more.hidden = true;
        view.sweep = null;
        lastContext = null;
        if (name !== 'fix' && name !== 'pause') view.fix = null;
        if (name !== 'finish') el.sticker.className = 'ncs-sticker-pop';
        let line = null;
        if (name === 'shelf') { renderShelf(); showMode(); line = view.shelfPick ? pickLine() : 'Color Splash bookshelf. Play mode: ' + S().name('mode') + '.'; }
        else if (name === 'books') { renderBooks(); line = el.pickTitle.textContent + '. Pick a book.'; }
        else if (name === 'pages') { renderPages(); line = el.pickTitle.textContent + '. ' + el.pickSub.textContent + '.'; }
        else if (name === 'surprise') line = 'Surprise Me. Any book, or choose a book.';
        else if (name === 'play') { renderPlay(); }
        else if (name === 'drawing') renderPlay();
        else if (name === 'palette') { renderPalette(); line = 'Pick your colors: ' + G().page.palettes.join(', ') + '.'; }
        else if (name === 'pause') { renderPause(); line = 'Paused.'; }
        else if (name === 'finish') renderFinish(opts);
        else if (name === 'fix') { renderPlay(); renderFix(); line = view.fix.stage === 'colors' ? 'Pick a color for the ' + view.fix.step.label + '.' : view.fix.path.length ? el.fixSpotLabel.textContent + '.' : 'Fix a spot. Pick a part of the picture.'; }
        else if (name === 'settings') { renderSettings(); line = settingsPages()[view.settingsPage].title + '.'; }
        else if (name === 'help') { if (prev !== 'help') view.helpPage = 0; renderHelp(); line = 'How to play. Choose the title to hear the directions.'; }
        else if (name === 'dialog') { renderDialog(); line = view.dialog.title + '. ' + view.dialog.text; }
        fit();
        NCS.Input.refresh(true, opts.restore || null);
        if (line) {
            if (name === 'dialog' && view.dialog.warning) {
                const ticket = window.NarbeVoiceManager?.speak(line, { force: true, longForm: true });
                window.NarbeChoiceScanAdapter?.holdForSpeech?.(ticket, line);
            } else NCS.Input.announce(line);
        }
        el.live.textContent = line || '';
    }

    function current() { return screen; }
    function inPlay() { return ['play', 'drawing', 'palette'].indexOf(screen) >= 0; }
    function paperEl() { return el.paper; }
    function setBookColor(c) { el.book.style.setProperty('--book', c); }
    function loading(on) { el.loading.classList.toggle('show', !!on); }

    /** The game takes presses directly here (input.js): free play, the Surprise Me drawing, Hold to Sweep. */
    function mechanic() {
        if (screen === 'drawing') return 'drawing';
        if ((screen === 'play' || screen === 'fix') && view.sweep) return 'sweep';
        if (screen === 'play' && S().get('pauseStyle') === 'hold' && G().mode !== 'paint' && !G().finished) return 'free';
        return null;
    }

    function fit() {
        const card = el.root.querySelector('.ncs-screen.show .ncs-card:not(.ncs-over-card)');
        if (!card) return;
        card.style.setProperty('--card-scale', '1');
        const w = card.offsetWidth, h = card.offsetHeight;
        if (!w || !h) return;
        card.style.setProperty('--card-scale', Math.min(1, (innerWidth - 24) / w, (innerHeight - 24) / h).toFixed(3));
    }

    // --- thumbnails -------------------------------------------------------------------------------------

    /** Fill a tile's picture box with a page thumbnail (player's colors, or classic for covers). */
    function fillThumb(box, bookId, pageId, classic) {
        box.innerHTML = '';
        const cvi = !!S().get('cvi');
        const want = bookId + '/' + pageId + (classic ? '/c' : '');
        box.dataset.want = want;
        const data = classic ? NCS.Library.pageData(bookId, pageId) : Promise.resolve(null);
        Promise.all([NCS.Library.thumb(bookId, pageId), data]).then(function ([svgText, page]) {
            if (box.dataset.want !== want) return;
            let fills;
            if (classic && page) { fills = {}; page.regions.forEach(r => { fills[r.id] = r.color; }); }
            else fills = (NCS.Progress.get(bookId, pageId) || {}).fills || {};
            box.innerHTML = '';
            box.appendChild(NCS.Page.thumb(svgText, fills, { cvi }));
        }).catch(() => { /* leaves the box empty */ });
    }

    function badge(status) {
        const b = document.createElement('span');
        b.className = 'ncs-badge ncs-badge-' + status;
        b.setAttribute('aria-hidden', 'true');
        if (status === 'done') b.innerHTML = ICON.star;
        return b;
    }

    // --- the bookshelf ------------------------------------------------------------------------------------

    function pickLine() {
        return { 'reset-page': 'Reset a page. Pick the shelf.', 'reset-book': 'Reset a book. Pick the shelf.', 'surprise-book': 'Surprise Me. Pick the shelf.' }[view.shelfPick] || 'Pick a shelf.';
    }

    function shelfStats(shelf) {
        let done = 0, total = 0;
        shelf.books.forEach(id => {
            const b = NCS.Library.bookInfo(id);
            if (!b) return;
            total += b.pageCount;
            if (b._pages) done += NCS.Progress.doneCount(id, b._pages);
        });
        return { done, total };
    }

    function renderShelf() {
        const picking = !!view.shelfPick;
        el.shelf.classList.toggle('picking', picking);
        el.shelfTitle.textContent = picking ? pickLine() : 'Bookshelf';
        el.modeChip.textContent = 'Play Mode: ' + S().name('mode');
        el.modeChip.hidden = picking;
        // Continue: the last page played.
        const last = NCS.Progress.last();
        const lastBook = last && NCS.Library.bookInfo(last.book);
        el.continueBtn.hidden = picking || !lastBook;
        el.continueBtn.innerHTML = '';
        if (!el.continueBtn.hidden) {
            const pic = node('span', 'ncs-tile-pic', el.continueBtn);
            fillThumb(pic, last.book, last.page, false);
            const t = node('span', 'ncs-continue-text', el.continueBtn);
            node('span', 'ncs-continue-kicker', t, 'Continue');
            el.continueTitle = node('span', 'ncs-continue-title', t, '');
            NCS.Library.pageData(last.book, last.page).then(p => { el.continueTitle.textContent = p.title; el.continueBtn.dataset.title = p.title; }).catch(() => { });
        }
        // Shelves, four to a row.
        el.shelfRows.innerHTML = '';
        el.shelfTiles = [];
        const shelves = NCS.Library.shelves();
        for (let i = 0; i < shelves.length; i += 4) {
            const row = node('div', 'ncs-row ncs-shelf-row', el.shelfRows);
            row._shelves = shelves.slice(i, i + 4);
            row._shelves.forEach(sh => {
                const t = button('ncs-tile ncs-shelf-tile', row);
                t.dataset.shelf = sh.id;
                const pic = node('span', 'ncs-tile-pic', t);
                const first = NCS.Library.bookInfo(sh.books[0]);
                if (first && first.coverPage) fillThumb(pic, first.id, first.coverPage, true);
                node('span', 'ncs-tile-name', t, sh.title);
                const st = node('span', 'ncs-tile-count', t);
                st.dataset.shelf = sh.id;
                el.shelfTiles.push({ el: t, shelf: sh, count: st });
            });
        }
        // Sticker counts need each book's page list; they arrive as the small book files load.
        shelves.forEach(sh => sh.books.forEach(id => {
            NCS.Library.book(id).then(b => {
                const info = NCS.Library.bookInfo(id);
                if (info && b) info._pages = b.pages.map(p => p.id);
                el.shelfTiles.filter(x => x.shelf === sh).forEach(x => {
                    const st = shelfStats(sh);
                    x.count.textContent = st.done ? st.done + ' ' + (st.done === 1 ? 'sticker' : 'stickers') : '';
                    x.count.classList.toggle('has', st.done > 0);
                });
            }).catch(() => { });
        }));
        el.shelfBack.hidden = !picking;
        el.menuRow.hidden = picking;
    }

    function shelfScannables() {
        const items = [];
        const picking = !!view.shelfPick;
        if (!picking && !el.continueBtn.hidden) {
            items.push({ id: 'shelf:continue', el: el.continueBtn, speak: () => 'Continue, ' + (el.continueBtn.dataset.title || 'your page'), action: () => { NCS.Sound.bookOpen(); NCS.Game.continueLast(); } });
        }
        el.shelfRows.querySelectorAll('.ncs-shelf-row').forEach((row, r) => {
            const tiles = el.shelfTiles.filter(x => x.el.parentNode === row);
            const list = tiles.map(x => ({
                id: 'shelf:' + x.shelf.id, el: x.el,
                speak: () => { const st = shelfStats(x.shelf); return x.shelf.title + (st.done ? ', ' + st.done + (st.done === 1 ? ' sticker' : ' stickers') : ''); },
                action: () => openShelf(x.shelf.id)
            }));
            items.push({ id: 'shelf:row' + r, el: row, speak: row._shelves.map(s => s.title).join(', '), children: list, action: () => NCS.Input.enterRow('shelf:row' + r, list) });
        });
        if (picking) items.push({ id: 'shelf:back', el: el.shelfBack, speak: 'Back', action: leavePick });
        else {
            const m = el.menuBtns;
            const menu = [
                { id: 'menu:surprise', el: m.surprise, speak: 'Surprise Me', action: () => show('surprise') },
                // Play Mode is a toggle: each press moves on to the next mode and says what it does.
                { id: 'menu:mode', el: m.mode, speak: () => 'Play mode, ' + S().name('mode'),
                    action: () => { const o = S().next('mode'); showMode(); NCS.Input.announce('Play mode, ' + o.say); } },
                { id: 'menu:settings', el: m.settings, speak: 'Settings', action: () => openSettings('shelf') },
                { id: 'menu:exit', el: m.exit, speak: 'Exit Game', action: () => NCS.Game.exit() }
            ];
            items.push({ id: 'shelf:menu', el: el.menuRow, speak: () => 'Surprise Me, Play Mode ' + S().name('mode') + ', Settings, Exit Game', children: menu, action: () => NCS.Input.enterRow('shelf:menu', menu) });
        }
        return items;
    }

    function leavePick() {
        const was = view.shelfPick;
        view.shelfPick = null;
        if (was === 'surprise-book') show('surprise', { restore: 'surprise:choose' });
        else { view.settingsPage = 'top'; show('settings', { restore: 'set:' + (was === 'reset-book' ? 'resetBook' : 'resetPage') }); }
    }

    function openShelf(id) {
        const sh = NCS.Library.shelf(id);
        if (!sh) return;
        view.shelfId = id;
        NCS.Sound.bookOpen();
        if (sh.books.length === 1) { openBook(sh.books[0], true); return; }
        view.booksAt = 0;
        show('books');
    }

    function openBook(bookId, fromShelf) {
        if (view.shelfPick === 'reset-book') { confirmResetBook(bookId); return; }
        if (view.shelfPick === 'surprise-book') { view.shelfPick = null; NCS.Sound.bookOpen(); NCS.Game.surprise(bookId); return; }
        view.bookId = bookId;
        view.bookFromShelf = !!fromShelf;
        view.pagesAt = 0;
        loading(true);
        NCS.Library.book(bookId).then(b => {
            loading(false);
            view.book = b;
            const info = NCS.Library.bookInfo(bookId);
            if (info) info._pages = b.pages.map(p => p.id);
            if (!fromShelf) NCS.Sound.bookOpen();
            show('pages');
        }).catch(() => { loading(false); NCS.Voice.speak('Sorry, that book did not open.'); });
    }

    // --- the picker (books on a shelf, pages in a book) -----------------------------------------------------

    /**
     * Lay entries out as rows of four. Up to three entries: they are the list.
     * More: rows (at most 3 per screen, or 2 plus More when there are more than 12).
     * Returns the root scan items (rows or entries, then More and Back).
     */
    function layout(prefix, entries, at, back) {
        el.pickGrid.innerHTML = '';
        const items = [];
        const perScreen = entries.length > 12 ? 8 : 12;
        const shown = entries.slice(at, at + perScreen);
        const more = entries.length > perScreen;
        el.pickMore.hidden = !more;
        if (entries.length <= 3) {
            const row = node('div', 'ncs-row ncs-pick-row', el.pickGrid);
            shown.forEach(e => { row.appendChild(e.el); items.push(e); });
        } else {
            for (let i = 0; i < shown.length; i += 4) {
                const row = node('div', 'ncs-row ncs-pick-row', el.pickGrid);
                const list = shown.slice(i, i + 4);
                list.forEach(e => row.appendChild(e.el));
                const key = prefix + ':row' + (at + i);
                items.push({ id: key, el: row, speak: list.map(e => e.short || e.title).join(', '), children: list, action: () => NCS.Input.enterRow(key, list) });
            }
        }
        if (more) items.push({ id: prefix + ':more', el: el.pickMore, speak: 'More', action: () => { const next = at + perScreen >= entries.length ? 0 : at + perScreen; back.more(next); } });
        items.push({ id: prefix + ':back', el: el.pickBack, speak: 'Back', action: back.back });
        return items;
    }

    function bookEntries(shelf) {
        return shelf.books.map(id => NCS.Library.bookInfo(id)).filter(Boolean).map(b => {
            const t = button('ncs-tile ncs-book-tile');
            t.style.setProperty('--book', NCS.Game.coverColor(b.id));      // the same cover color as the book that opens
            const pic = node('span', 'ncs-tile-pic', t);
            if (b.coverPage) fillThumb(pic, b.id, b.coverPage, true);
            node('span', 'ncs-tile-name', t, b.title);
            const cnt = node('span', 'ncs-tile-count', t);
            const done = b._pages ? NCS.Progress.doneCount(b.id, b._pages) : 0;
            cnt.textContent = done + ' of ' + b.pageCount + ' done';
            t.classList.toggle('shiny', !!b._pages && done === b.pageCount);
            return { id: 'book:' + b.id, el: t, title: b.title, speak: b.title + ', ' + done + ' of ' + b.pageCount + ' done', action: () => openBook(b.id, false) };
        });
    }

    function renderBooks() {
        const sh = NCS.Library.shelf(view.shelfId);
        el.pickTitle.textContent = sh ? sh.title : 'Books';
        el.pickSub.textContent = 'Pick a book';
        el.picker.dataset.kind = 'books';
        view.pickItems = layout('books', bookEntries(sh), view.booksAt, {
            more: n => { view.booksAt = n; show('books'); },
            back: () => show('shelf', { restore: null })
        });
    }

    function renderPages() {
        const b = view.book;
        el.picker.dataset.kind = 'pages';
        el.pickTitle.textContent = b.title;
        const done = NCS.Progress.doneCount(b.id, b.pages.map(p => p.id));
        el.pickSub.textContent = done + ' of ' + b.pages.length + ' done' + (view.shelfPick === 'reset-page' ? '. Pick a page to reset' : '');
        const entries = b.pages.map(p => {
            const st = NCS.Progress.status(b.id, p.id);
            const t = button('ncs-tile ncs-page-tile ncs-st-' + st);
            const pic = node('span', 'ncs-tile-pic', t);
            fillThumb(pic, b.id, p.id, false);
            t.appendChild(badge(st));
            node('span', 'ncs-tile-name', t, p.title);
            const sayState = st === 'done' ? ', done' : st === 'partial' ? ', partly colored' : '';
            return {
                id: 'page:' + p.id, el: t, title: p.title, speak: p.title + sayState,
                action: () => {
                    if (view.shelfPick === 'reset-page') { confirmResetPage(b, p); return; }
                    NCS.Game.openPage(b.id, p.id);
                }
            };
        });
        view.pickItems = layout('pages', entries, view.pagesAt, {
            more: n => { view.pagesAt = n; show('pages'); },
            back: () => {
                const sh = NCS.Library.shelf(b.shelf) || NCS.Library.shelves().find(s => s.books.indexOf(b.id) >= 0);
                if (sh && sh.books.length > 1) { view.shelfId = sh.id; show('books'); }
                else show('shelf');
            }
        });
    }

    // --- coloring -------------------------------------------------------------------------------------------

    function renderPlay() {
        const g = G();
        if (!g.page) return;
        el.playTitle.textContent = g.page.title;
        el.playMode.textContent = { color: 'Color', palette: 'Palette', paint: 'Paint', surprise: 'Surprise Me' }[g.mode] + (g.cvi ? ' · High Contrast' : '');
        progress();
        const paint = g.mode === 'paint';
        const m = mechanic();
        el.bar.dataset.bar = screen === 'drawing' ? 'drawing' : m === 'free' ? 'hold' : paint ? 'paint' : 'color';
        if (!paint) g.view && g.view.highlight([]);
        updateNextSwatch();
    }

    function progress() {
        const g = G();
        if (!g.page) return;
        const n = NCS.Game.filledCount(), t = NCS.Game.stepsTotal();
        el.progFill.style.width = (t ? (n / t) * 100 : 0).toFixed(1) + '%';
        el.progText.textContent = n + ' of ' + t;
        updateNextSwatch();
    }

    function updateNextSwatch() {
        const g = G(), sw = el.colorBtn.querySelector('.ncs-next-swatch');
        const s = g.page && NCS.Game.nextStep();
        if (!s || g.mode === 'paint') { sw.style.background = 'transparent'; return; }
        const k = g.mode === 'palette' ? g.palette : 0;
        const c = g.cvi ? NCS.Colors.cvi(k ? s.section.paletteColors[k] : s.section.color) : (k ? s.rs[0].paletteColors[k] : s.rs[0].color);
        sw.style.background = c;
    }

    function playScannables() {
        const g = G();
        if (mechanic()) return [];
        if (g.mode === 'paint') {
            const items = view.paint ? view.paint.colors.map((c, i) => ({
                id: 'paint:' + i, el: el.swatches[i], speak: NCS.Colors.nameOf(c),
                onFocus: () => previewColor(c), action: () => NCS.Game.paintChoose(c)
            })) : [];
            items.push({ id: 'paint:more', el: el.moreBtn, speak: 'More colors', onFocus: () => g.view && g.view.endPreview(), action: openMoreColors });
            items.push({ id: 'play:pause', el: el.paintPause, speak: 'Pause', onFocus: () => g.view && g.view.endPreview(), action: () => NCS.Game.pause() });
            return items;
        }
        return [
            { id: 'play:color', el: el.colorBtn, speak: 'Color', action: () => NCS.Game.colorNext() },
            { id: 'play:pause', el: el.pauseBtn, speak: 'Pause', action: () => NCS.Game.pause() },
            { id: 'play:next', el: el.nextBtn, speak: 'Next page', action: () => NCS.Game.nextPage() }
        ];
    }

    function previewColor(c) {
        const g = G(), s = g.fixing || NCS.Game.nextStep();
        if (!s || !g.view) return;
        g.view.preview(s.ids, g.cvi ? NCS.Colors.cvi(c) : c);
        NCS.Sound.colorTone(c);
    }

    /** Paint: show the next section's suggestions. again: keep the scan going from the blank step. */
    function paintBar(step, colors, again) {
        view.paint = { step, colors };
        el.swatches.forEach((b, i) => {
            const c = colors[i];
            b.hidden = !c;
            if (!c) return;
            b.querySelector('.ncs-swatch').style.background = c;
            b.querySelector('.ncs-label').textContent = cap(NCS.Colors.nameOf(c));
        });
        if (screen === 'play') NCS.Input.refresh(true);
        if (again) progress();
    }
    function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

    function holdRing(p) {
        p = Math.max(0, Math.min(1, p || 0));
        el.ring.style.setProperty('--p', p.toFixed(3));
        el.holdPause.classList.toggle('holding', p > 0);
    }

    // --- More colors (shared by Paint and Fix a Spot) --------------------------------------------------------

    function openMoreColors() {
        const g = G();
        if (g.view) g.view.endPreview();
        el.more.hidden = false;
        if (S().get('sweep') && !autoOn()) { startSweep(); return; }
        el.more.dataset.level = 'groups';
        const ring = NCS.Colors.RING;
        // Every hue is on show, so a click picks one straight away; switches go group, then hue.
        NCS.Input.enterRow('more:groups', ring.map((grp, gi) => {
            const hues = grp.hues.map((h, hi) => ({
                id: 'more:h:' + grp.id + ':' + hi, el: el.moreGroupEls[gi]._hues[hi], speak: h.name,
                onFocus: () => previewColor(NCS.Colors.hueColor(h, g.cvi)),
                action: () => { if (h.fixed) chooseColor(h.fixed); else openShades(h); }
            }));
            return {
                id: 'more:g:' + grp.id, el: el.moreGroupEls[gi], speak: grp.name, children: hues,
                action: () => { el.more.dataset.level = 'hues'; NCS.Input.enterRow('more:hues:' + grp.id, hues); }
            };
        }));
    }

    function openShades(h) {
        const g = G();
        const list = NCS.Colors.shades(h, g.cvi);
        el.more.dataset.level = 'shades';
        el.shadeBtns.forEach((b, i) => {
            const sh = list.find(x => x.order === i);
            b.hidden = !sh;
            if (!sh) return;
            b.style.setProperty('--c', sh.color);
            b.querySelector('.ncs-hue-name').textContent = cap(sh.name);
            b._shade = sh;
        });
        // Scan order: the middle shade first, so one press keeps the base color.
        NCS.Input.enterRow('more:shades:' + h.name, list.map((sh, i) => ({
            id: 'more:s:' + i, el: el.shadeBtns[sh.order], speak: sh.name,
            onFocus: () => previewColor(sh.color), action: () => chooseColor(sh.color)
        })));
    }

    function chooseColor(c) {
        el.more.hidden = true;
        el.more.dataset.level = '';
        NCS.Game.paintChoose(c);
    }

    /** The scan left More colors with its Back stops: hide the panel again. */
    let lastContext = null;
    function onContext(key) {
        if (!key || key === lastContext) return;
        lastContext = key;
        const inMore = key.indexOf('more:') === 0;
        if (!inMore && !view.sweep) { el.more.hidden = true; el.more.dataset.level = ''; }
        if (inMore) el.more.dataset.level = key.indexOf('more:groups') === 0 ? 'groups' : key.indexOf('more:hues') === 0 ? 'hues' : 'shades';
        if (key.indexOf('more:') === 0) el.overCard.dataset.colors = '1';
        else delete el.overCard.dataset.colors;
        if (screen === 'play' && !inMore && G().mode === 'paint' && G().view && view.paint) { G().view.endPreview(); G().view.highlight(view.paint.step.ids); }
    }

    // Hold to Sweep: the ring of 16 colors and a Back stop; Space held slides, Enter chooses.
    function startSweep() {
        const g = G();
        view.sweep = { list: [], i: -1 };
        NCS.Colors.RING.forEach(grp => grp.hues.forEach(h => view.sweep.list.push({ name: h.name, color: NCS.Colors.hueColor(h, g.cvi) })));
        view.sweep.list.push({ name: 'Back', color: null });
        el.sweepRing.innerHTML = '';
        view.sweep.list.forEach((x, i) => {
            const b = button('ncs-sweep-dot' + (x.color ? '' : ' back'), el.sweepRing, x.color ? '' : 'Back');
            if (x.color) b.style.setProperty('--c', x.color);
            const a = (i / view.sweep.list.length) * Math.PI * 2 - Math.PI / 2;
            b.style.left = (50 + Math.cos(a) * 40) + '%'; b.style.top = (50 + Math.sin(a) * 40) + '%';
            b.setAttribute('aria-label', x.name);
            b.addEventListener('click', () => { view.sweep.i = i; sweepChoose(); });
        });
        el.more.dataset.level = 'sweep';
        NCS.Input.refresh(true);
        const { scan, select } = window.NarbeSwitchInput.hints();
        NCS.Voice.speak('More colors. Hold ' + scan + ' to move around the colors. ' + select + ' chooses.');
    }
    function sweepStep(d) {
        const s = view.sweep;
        if (!s) return;
        s.i = (s.i + d + s.list.length) % s.list.length;
        const x = s.list[s.i];
        el.sweepRing.querySelectorAll('.ncs-sweep-dot').forEach((b, i) => b.classList.toggle('ncs-focus', i === s.i));
        if (x.color) previewColor(x.color); else if (G().view) G().view.endPreview();
        NCS.Voice.speak(x.name);
    }
    function sweepChoose() {
        const s = view.sweep;
        if (!s || s.i < 0) return;
        const x = s.list[s.i];
        view.sweep = null;
        el.more.hidden = true;
        el.more.dataset.level = '';
        if (!x.color) { if (G().view) G().view.endPreview(); show(G().fixing ? 'fix' : 'play'); return; }
        NCS.Game.paintChoose(x.color);
    }

    // --- palette ------------------------------------------------------------------------------------------------

    function renderPalette() {
        const g = G();
        el.overTitle.textContent = 'Pick your colors';
        el.overSub.textContent = g.page.title;
        el.overBody.innerHTML = '';
        el.overFoot.innerHTML = '';
        el.overBody.className = 'ncs-over-body ncs-palettes';
        view.palItems = g.page.palettes.map((name, k) => {
            const b = button('ncs-pal-card', el.overBody);
            const pic = node('span', 'ncs-tile-pic', b);
            NCS.Library.thumb(g.bookId, g.pageId).then(t => {
                const fills = {};
                g.page.regions.forEach(r => { fills[r.id] = r.paletteColors[k] || r.color; });
                pic.innerHTML = ''; pic.appendChild(NCS.Page.thumb(t, fills, { cvi: g.cvi }));
            }).catch(() => { });
            node('span', 'ncs-label', b, name);
            return { id: 'pal:' + k, el: b, speak: name, action: () => NCS.Game.choosePalette(k) };
        });
        const p = iconBtn('ncs-item', el.overFoot, 'Pause', 'pause');
        view.palItems.push({ id: 'pal:pause', el: p, speak: 'Pause', action: () => NCS.Game.pause() });
    }

    // --- pause ----------------------------------------------------------------------------------------------------

    /** I Need Help, as in the other NARBE games: on the Hub Settings speaker (Speaker Mode), otherwise
     *  in the hub voice even with Text to Speech off. The menu stays open; Auto Scan waits on it. */
    function callForHelp() {
        const message = 'I need help, please! I need help, please!';
        const fallback = function () { try { return vm().speak(message, { force: true }); } catch (e) { return null; } };
        if (window.NarbeCommunicationSpeech) window.NarbeCommunicationSpeech.help(fallback, message);
        else fallback();
    }

    function renderPause() {
        el.overTitle.textContent = 'Paused';
        el.overSub.textContent = G().page ? G().page.title : '';
        el.overBody.className = 'ncs-over-body ncs-list';
        el.overBody.innerHTML = '';
        el.overFoot.innerHTML = '';
        // Every choice straight down, like the other hub games' pause menus (no More row).
        const b = {
            keep: iconBtn('ncs-item', el.overBody, 'Keep Coloring', 'play'),
            help: iconBtn('ncs-item', el.overBody, 'I Need Help', 'hand'),
            hear: iconBtn('ncs-item', el.overBody, 'Hear It', 'ear'),
            fix: iconBtn('ncs-item', el.overBody, 'Fix a Spot', 'fix'),
            shelf: iconBtn('ncs-item', el.overBody, 'Bookshelf', 'shelf'),
            settings: iconBtn('ncs-item', el.overBody, 'Settings', 'gear'),
            exit: iconBtn('ncs-item', el.overBody, 'Exit Game', 'exit')
        };
        view.pauseBtns = b;
    }

    function pauseScannables() {
        const b = view.pauseBtns;
        return [
            { id: 'pause:keep', el: b.keep, speak: 'Keep coloring', action: () => NCS.Game.resume() },
            { id: 'pause:help', el: b.help, quiet: true, speak: 'I need help. Choose this to call a helper.', action: callForHelp },
            { id: 'pause:hear', el: b.hear, speak: 'Hear it', action: () => NCS.Game.hearIt() },
            { id: 'pause:fix', el: b.fix, speak: 'Fix a spot', action: () => { view.fix = null; show('fix'); } },
            { id: 'pause:shelf', el: b.shelf, speak: 'Bookshelf', action: () => NCS.Game.toShelf() },
            { id: 'pause:settings', el: b.settings, speak: 'Settings', action: () => openSettings('pause') },
            { id: 'pause:exit', el: b.exit, speak: 'Exit game', action: () => NCS.Game.exit() }
        ];
    }

    // --- finish ------------------------------------------------------------------------------------------------------

    function renderFinish(opts) {
        const g = G();
        el.overTitle.textContent = 'You did it!';
        el.overSub.textContent = g.page.title + ' is finished.';
        el.overBody.className = 'ncs-over-body ncs-list ncs-finish-list';
        el.overBody.innerHTML = '';
        el.overFoot.innerHTML = '';
        view.finishBtns = {
            next: iconBtn('ncs-item', el.overBody, 'Next Page', 'next'),
            again: iconBtn('ncs-item', el.overBody, 'Color It Again', 'again'),
            hear: iconBtn('ncs-item', el.overBody, 'Hear It', 'ear'),
            shelf: iconBtn('ncs-item', el.overBody, 'Bookshelf', 'shelf')
        };
        progress();
        if (opts && opts.newSticker) {
            el.sticker.innerHTML = '';
            NCS.Library.thumb(g.bookId, g.pageId).then(t => {
                el.sticker.innerHTML = '';
                el.sticker.appendChild(NCS.Page.thumb(t, g.fills, { cvi: g.cvi }));
                node('span', 'ncs-sticker-star', el.sticker).innerHTML = ICON.star;
            }).catch(() => { });
            el.sticker.className = 'ncs-sticker-pop show';
        }
    }

    // The scanner also wires pointer clicks. A separate click listener here
    // would download two copies and could trap a player in a browser prompt.
    async function savePicture() {
        const { view: picture, pageId } = G();
        if (screen !== 'finish' || !picture || el.savePic.hasAttribute('aria-busy')) return;
        el.savePic.setAttribute('aria-busy', 'true');
        try {
            const blob = await picture.toPngBlob(1);
            const a = document.createElement('a');
            const url = URL.createObjectURL(blob);
            try {
                a.href = url;
                a.download = 'color-splash-' + pageId + '.png';
                document.body.appendChild(a);
                a.click();
                if (screen === 'finish' && G().view === picture) NCS.Input.announce('Picture download requested.');
            } finally {
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 4000);
            }
        } catch (err) {
            console.warn('[NCS] save picture', err);
            if (screen === 'finish' && G().view === picture) NCS.Input.announce('Could not save the picture. Please try again.');
        } finally {
            el.savePic.removeAttribute('aria-busy');
        }
    }

    function finishScannables() {
        const b = view.finishBtns;
        return [
            { id: 'finish:next', el: b.next, speak: 'Next page', action: () => NCS.Game.nextPage() },
            { id: 'finish:again', el: b.again, speak: 'Color it again', action: () => NCS.Game.colorAgain() },
            { id: 'finish:hear', el: b.hear, speak: 'Hear it', action: () => NCS.Game.hearIt() },
            { id: 'finish:shelf', el: b.shelf, speak: 'Bookshelf', action: () => NCS.Game.toShelf() },
            { id: 'finish:save', el: el.savePic, speak: 'Save picture', action: () =>
                warn('Save Picture', 'This downloads your picture and may open a file save window.', 'Save Picture', savePicture, 'finish:save') }
        ];
    }

    // --- Fix a Spot ------------------------------------------------------------------------------------------------------

    /**
     * What Fix a Spot scans: on a busy page the groups (Sky, Snowman...) and then their parts; and never more
     * than three choices (plus Back) at a time - a longer list is split into the left, middle and right of the
     * picture, each lit up together, so the player always sees where the scan is.
     */
    function fixTree() {
        const page = G().page;
        const groups = NCS.Game.fixGroups();
        const all = [].concat.apply([], groups.map(x => x.steps));
        const where = new Map();
        (G().cvi ? page.cvi : page.regions).forEach(r => {
            const rs = r.regions ? page.regions.filter(x => r.regions.indexOf(x.id) >= 0) : [r];
            const w = rs.reduce((t, x) => t + (x.share || 0), 0) || 1;
            where.set(r.id, rs.reduce((t, x) => t + (x.cx || 0) * (x.share || 0), 0) / w);
        });
        const cx = n => { const xs = n.ids.map(id => where.get(id) || 0); return xs.reduce((a, b) => a + b, 0) / (xs.length || 1); };
        const leaf = s => ({ label: s.label, ids: s.ids, step: s });
        const SIDES = { 2: ['left side', 'right side'], 3: ['left side', 'middle', 'right side'] };
        function split(nodes) {
            nodes.forEach(n => { if (n.kids) n.kids = split(n.kids); });
            if (nodes.length <= 3) return nodes;
            const sorted = nodes.slice().sort((a, b) => cx(a) - cx(b));
            const per = Math.ceil(sorted.length / 3);
            const parts = [0, 1, 2].map(i => sorted.slice(i * per, (i + 1) * per)).filter(p => p.length);
            return parts.map((p, i) => p.length === 1 ? p[0] : {
                label: SIDES[parts.length][i], ids: [].concat.apply([], p.map(n => n.ids)), kids: split(p),
                names: p.map(n => n.label)
            });
        }
        const top = groups.length > 1 && all.length > 6
            ? groups.map(grp => ({ label: grp.name, ids: [].concat.apply([], grp.steps.map(s => s.ids)), kids: grp.steps.map(leaf), names: grp.steps.map(s => s.label) }))
            : all.map(leaf);
        return split(top);
    }

    /**
     * Fix a Spot, on the picture (no card over it). Pick: the scan lights each part (or group, or side of the
     * picture) on the picture in turn and the bar names it; a click on the picture picks the part under the
     * pointer. Colors: the picked part's three colors, More colors and Back take the bar.
     */
    function renderFix() {
        const g = G();
        view.fix = view.fix || { stage: 'pick', path: [] };
        el.bar.dataset.bar = 'fix';
        el.fixBar.dataset.stage = view.fix.stage === 'colors' ? 'colors' : 'pick';
        if (view.fix.stage === 'colors') {
            const s = view.fix.step;
            NCS.Game.fixPick(s);
            const colors = NCS.Game.fixSuggestions(s);
            el.fixSpotLabel.textContent = cap(s.label);
            el.fixColorBtns.forEach((b, i) => {
                const c = colors[i];
                b.hidden = !c;
                if (!c) return;
                b.querySelector('.ncs-swatch').style.background = c;
                b.querySelector('.ncs-label').textContent = cap(NCS.Colors.nameOf(c));
            });
            view.fixItems = colors.map((c, i) => ({ id: 'fixc:' + i, el: el.fixColorBtns[i], speak: NCS.Colors.nameOf(c), onFocus: () => previewColor(c),
                action: () => { view.fix = null; NCS.Game.paintChoose(c); } }));
            view.fixItems.push({ id: 'fixc:more', el: el.fixMore, speak: 'More colors', onFocus: () => g.view.endPreview(), action: openMoreColors });
            view.fixItems.push({ id: 'fix:back', el: el.fixBack, speak: 'Back', onFocus: () => g.view.endPreview(), action: fixBack });
            return;
        }
        g.fixing = null;
        g.view.endPreview();
        g.view.highlight([]);
        let nodes = fixTree(), here = null;
        view.fix.path.forEach(i => { here = nodes[i]; nodes = (here && here.kids) || []; });
        el.fixSpotLabel.textContent = here ? cap(here.label) : 'Pick a part';
        // Every choice shares the name chip in the bar: the scan lights the chip and the part itself on the picture.
        view.fixItems = nodes.map((n, i) => ({
            id: n.step ? 'fixs:' + n.step.n : 'fixn:' + view.fix.path.concat([i]).join('.'), el: el.fixSpot, noClick: true,
            speak: n.names ? cap(n.label) + ': ' + n.names.slice(0, 2).join(', ') + (n.names.length > 2 ? ' and more' : '') : n.label,
            onFocus: () => { el.fixSpotLabel.textContent = cap(n.label); g.view.endPreview(); g.view.highlight(n.ids); },
            action: () => {
                if (n.step) { openFix(n.step); return; }
                view.fix = { stage: 'pick', path: view.fix.path.concat([i]) };
                show('fix');
            }
        }));
        view.fixItems.push({ id: 'fix:back', el: el.fixBack, speak: 'Back',
            onFocus: () => { el.fixSpotLabel.textContent = 'Back'; g.view.highlight([]); }, action: fixBack });
    }

    /** A part was picked (by the scan, or by a click on the picture): its colors. */
    function openFix(s) {
        view.fix = { stage: 'colors', step: s, path: view.fix && view.fix.path ? view.fix.path : [] };
        show('fix');
    }

    /** Back: from the colors to the parts, then out one level at a time, then to Pause. */
    function fixBack() {
        const g = G();
        const f = view.fix || { path: [] };
        if (f.stage === 'colors') {
            g.fixing = null;
            view.fix = { stage: 'pick', path: f.path || [] };
            show('fix', { restore: 'fixs:' + f.step.n });
            return;
        }
        if (f.path && f.path.length) {
            const path = f.path.slice(0, -1);
            view.fix = { stage: 'pick', path };
            show('fix', { restore: 'fixn:' + f.path.join('.') });
            return;
        }
        view.fix = null;
        g.fixing = null;
        g.view.highlight([]);
        show('pause', { restore: 'pause:fix' });
    }

    /** A click on the picture while picking a part picks the part under the pointer. */
    function fixClick(e) {
        if (screen !== 'fix' || !view.fix || view.fix.stage === 'colors') return;
        const p = e.target && e.target.closest ? e.target.closest('.cs-fills path[id]') : null;
        if (!p) return;
        const s = G().steps.find(x => x.ids.indexOf(p.id) >= 0);
        if (!s) return;
        e.preventDefault();
        NCS.Input.pointer();
        if (!NCS.Input.isEnabled || NCS.Input.isEnabled()) openFix(s);
    }

    // --- settings ---------------------------------------------------------------------------------------------------------

    /** The menu's Play Mode toggle shows the mode it is on. */
    function showMode() { if (el.modeValue) el.modeValue.textContent = S().name('mode'); }

    function openSettings(from) { view.settingsFrom = from; view.settingsPage = 'top'; show('settings'); }

    function onOff(v) { return v ? 'On' : 'Off'; }
    function ttsOn() { try { return !!vm().getSettings().ttsEnabled; } catch (e) { return false; } }
    function voiceName() { try { return vm().getVoiceDisplayName(vm().getCurrentVoice()); } catch (e) { return 'Default'; } }
    function speedLabel() { try { return (sm().getScanInterval() / 1000) + ' s'; } catch (e) { return '2 s'; } }

    /** A row for one of this game's list settings: Enter moves to the next value. */
    function listRow(key, label, after) {
        return {
            id: key, label, value: () => S().name(key),
            action: () => { const o = S().next(key); if (key === 'sfx') NCS.Sound.sample(); },
            after: () => after ? after() : label + ', ' + (S().option(key).say || S().name(key)) + '.'
        };
    }

    /**
     * Settings: one list, straight down, in the hub's order (ACCESSIBILITY.md section 7): speech and voice, this
     * game's options, Auto Scan and Scan Speed, sounds, then your own pages and progress. No sub-pages.
     */
    function settingsPages() {
        const s = S();
        return {
            top: { title: 'Settings', rows: [
                { id: 'tts', label: 'Text to Speech', value: () => onOff(ttsOn()), action: () => { try { vm().toggleTTS(); } catch (e) { /* none */ } }, after: () => ttsOn() ? 'Speech on.' : '' },
                { id: 'voice', label: 'Voice', value: voiceName, action: () => { try { vm().cycleVoice(); } catch (e) { /* none */ } }, after: () => 'Voice, ' + voiceName() + '.' },
                listRow('mode', 'Play Mode', () => 'Play mode, ' + S().option('mode').say),
                { id: 'cvi', label: 'Simple High Contrast', value: () => onOff(s.get('cvi')), action: () => s.toggle('cvi'),
                    after: () => s.get('cvi') ? 'Simple high contrast on. A black background, thick bright outlines and big simple pages. A slower scan speed can help.' : 'Simple high contrast off.' },
                ...(s.get('cvi') ? [listRow('cviOutline', 'Outline Color')] : []),
                listRow('highlight', 'Highlight Color'),
                listRow('motion', 'Motion', () => S().option('motion').say),
                { id: 'captions', label: 'Large Captions', value: () => onOff(s.get('captions')), action: () => s.toggle('captions'),
                    after: () => s.get('captions') ? 'Large captions on. Everything spoken is also written at the top.' : 'Large captions off.' },
                ...(window.NarbeSwitchInput?.tapEnabled?.() ? [] : [
                    listRow('pauseStyle', 'Pause', () => S().option('pauseStyle').say + (S().get('pauseStyle') === 'hold' ? ' Hold for ' + S().name('pauseHold') + '. Color and Palette only; Paint always scans.' : '')),
                    ...(s.get('pauseStyle') === 'hold' ? [listRow('pauseHold', 'Hold to Pause', () => 'Hold ' + window.NarbeSwitchInput.label('select') + ' for ' + S().name('pauseHold') + ' to pause.')] : []),
                ]),
                ...(window.NarbeSwitchInput.hints().repeat ? [
                    { id: 'sweep', label: 'Hold to Sweep', value: () => onOff(s.get('sweep')), action: () => s.toggle('sweep'),
                        after: () => s.get('sweep') ? 'Hold to sweep on. In More colors, hold ' + window.NarbeSwitchInput.label('scan') + ' to move around the colors. Two switches only.' : 'Hold to sweep off.' },
                ] : []),
                { id: 'auto', label: 'Auto Scan', value: () => autoOn() ? 'On — One Switch' : 'Off — Two Switches',
                    action: () => { try { sm().toggleAutoScan(); } catch (e) { /* none */ } },
                    after: () => window.NarbeSwitchInput.autoHint() },
                { id: 'speed', label: 'Scan Speed', value: speedLabel, action: () => { try { sm().cycleScanSpeed(); } catch (e) { /* none */ } }, after: () => 'Scan speed, ' + speedLabel() + '.' },
                listRow('sfx', 'Sound Effects'),
                listRow('music', 'Book Music'),
                { id: 'help', label: 'How to Play', nav: true, action: () => { view.helpFrom = 'settings'; show('help'); } },
                { id: 'maker', label: 'Page Maker', nav: true, action: () => warn('Page Maker', 'The Page Maker editor needs a mouse and keyboard.', 'Open Page Maker', () => {
                    NCS.Game.leavePage();
                    location.href = 'editor.html';
                }, 'maker') },
                { id: 'myShelf', label: 'My Pages Shelf', value: () => (NCS.Library.shelf(s.get('myPagesShelf')) || {}).title || s.get('myPagesShelf'),
                    action: () => { const ids = NCS.Library.shelves().map(x => x.id); s.set('myPagesShelf', ids[(ids.indexOf(s.get('myPagesShelf')) + 1) % ids.length]); NCS.Library.reloadCustom(); },
                    after: () => 'Pages made in the Page Maker go on the ' + ((NCS.Library.shelf(s.get('myPagesShelf')) || {}).title || '') + ' shelf.' },
                { id: 'export', label: 'Export Progress', nav: true, action: () => warn('Export Progress', 'This saves your progress as a file. A save window may open that needs a mouse.', 'Export', exportProgress, 'export') },
                { id: 'import', label: 'Import Progress', nav: true, action: () => warn('Import Progress', 'This opens a file picker that needs a mouse or touch.', 'Choose File', () => { el.file.click(); }, 'import') },
                { id: 'resetPage', label: 'Reset a Page', nav: true, action: () => { view.shelfPick = 'reset-page'; show('shelf'); } },
                { id: 'resetBook', label: 'Reset a Book', nav: true, action: () => { view.shelfPick = 'reset-book'; show('shelf'); } }
            ] }
        };
    }

    function exportProgress() {
        const blob = new Blob([JSON.stringify(NCS.Progress.exportAll(), null, 1)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'color-splash-progress.json';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        NCS.Voice.speak('Progress exported.');
    }

    let settingsRows = [];
    function renderSettings() {
        const page = settingsPages()[view.settingsPage];
        el.settingsTitle.textContent = page.title;
        el.settingsList.innerHTML = '';
        settingsRows = page.rows.concat([{ id: 'back', label: '← Back', back: true }]);
        settingsRows.forEach(r => {
            const b = button('ncs-row-btn' + (r.nav ? ' nav' : '') + (r.back ? ' back' : ''), el.settingsList);
            node('span', 'ncs-row-label', b, r.label);
            if (r.value) node('span', 'ncs-row-value', b, r.value());
            r.el = b;
        });
    }
    function refreshSettingsValues() {
        if (screen !== 'settings') return;
        settingsRows.forEach(r => { if (r.value && r.el) { const v = r.el.querySelector('.ncs-row-value'); if (v) v.textContent = r.value(); } });
    }
    function settingsScannables() {
        return settingsRows.map(r => ({
            id: 'set:' + r.id, el: r.el,
            speak: () => r.back ? 'Back' : r.value ? r.label + ', ' + r.value() : r.label,
            action: () => {
                if (r.back) {
                    if (view.settingsFrom === 'pause') show('pause', { restore: 'pause:settings' });
                    else show('shelf');
                    return;
                }
                if (typeof r.nav === 'string') { view.settingsPage = r.nav; show('settings'); return; }
                if (r.nav) { r.action(); return; }
                const before = view.settingsPage, ids = settingsRows.map(x => x.id).join();
                r.action();
                if (screen !== 'settings' || view.settingsPage !== before) return;
                const after = settingsPages()[view.settingsPage].rows.map(x => x.id).concat(['back']).join();
                if (after !== ids) { renderSettings(); NCS.Input.refresh(false); }       // a row appeared or went (Hold to Pause)
                else refreshSettingsValues();
                const line = r.after && r.after();
                if (line) NCS.Input.announce(line);
            }
        }));
    }

    // --- dialogs (two-step confirms and one-way-door warnings) ------------------------------------------------------------

    /** Warn before a one-way door (ACCESSIBILITY.md section 7): spoken on open, safe option first. */
    function warn(title, text, goLabel, go, restoreId) {
        const back = () => {
            if (restoreId === 'finish:save') return show('finish', {restore: restoreId});
            view.settingsPage = 'top';
            show('settings', { restore: 'set:' + restoreId });
        };
        text += ' Switch scanning will not work there. You may need help to return to Color Splash.';
        view.dialog = { title, text, warning: true, goLabel, safeLabel: 'Cancel', back,
            go: () => { if (screen === 'dialog') { back(); go(); } } };
        show('dialog');
    }
    window.addEventListener('keydown', event => {
        if (screen !== 'dialog' || !['Escape','Backspace','BrowserBack'].includes(event.key)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) view.dialog.back();
    }, true);
    function confirmResetPage(book, p) {
        view.dialog = { title: 'Reset ' + p.title + '?', text: 'All its colors will be erased.', goLabel: 'Reset Page', safeLabel: 'Keep It',
            go: () => { NCS.Progress.resetPage(book.id, p.id); NCS.Voice.speak(p.title + ' is blank again.'); show('pages', { restore: 'page:' + p.id }); },
            back: () => show('pages', { restore: null }) };
        show('dialog');
    }
    function confirmResetBook(bookId) {
        const info = NCS.Library.bookInfo(bookId);
        NCS.Library.book(bookId).then(b => {
            view.dialog = { title: 'Reset ' + b.title + '?', text: 'Every page in this book will be erased, and its stickers too.', goLabel: 'Reset Book', safeLabel: 'Keep It',
                go: () => { NCS.Progress.resetBook(bookId, b.pages.map(p => p.id)); NCS.Voice.speak(b.title + ' is blank again.'); view.shelfPick = null; view.settingsPage = 'top'; show('settings', { restore: 'set:resetBook' }); },
                back: () => show('shelf') };
            show('dialog');
        }).catch(() => { if (info) NCS.Voice.speak('Sorry, that book did not open.'); });
    }
    function renderDialog() {
        const d = view.dialog;
        el.dialogTitle.textContent = d.title;
        el.dialogText.textContent = d.text;
        el.dialogSafe.querySelector('.ncs-label').textContent = d.safeLabel;
        el.dialogGo.querySelector('.ncs-label').textContent = d.goLabel;
    }
    function dialogScannables() {
        const d = view.dialog;
        // Safe first: a second mis-scan lands on the way out.
        return [
            { id: 'dlg:safe', el: el.dialogSafe, speak: d.safeLabel, action: () => d.back() },
            { id: 'dlg:go', el: el.dialogGo, speak: d.goLabel, action: () => d.go() }
        ];
    }

    // --- how to play ---------------------------------------------------------------------------------------------------------

    function helpLines() {
        const hold = S().get('pauseStyle') === 'hold';
        return [[
            'Pick a *shelf*, then a *book*, then a *page*. *Continue* goes back to the last page you colored. *Play Mode* on the bookshelf picks how you color.',
            '*Color*: every press of *Color* fills the next part of the picture. *Next Page* moves on any time; your colors are saved.',
            '*Palette*: pick a set of colors first, then play like Color. *Paint*: you pick each part\'s color from three, or *More Colors*.',
            '*Surprise Me*: a page draws itself. Press to see it right away.'
        ], [
            window.NarbeSwitchInput.menuHint(),
            hold ? 'In Color and Palette, *every press colors*. Hold *' + window.NarbeSwitchInput.label('select') + '* to pause.' : '*Pause* is next to Color. In Pause: *I Need Help*, *Hear It*, *Fix a Spot*, *Bookshelf* and *Settings*.',
            'In a row, the highlight goes round and round. The *Back* stop (a dashed line round the row) goes back.',
            'There are no wrong colors, no timers and no way to lose. A finished page earns a *sticker*. Scan past *Bookshelf* to *Save Picture* for a PNG copy.'
        ]];
    }
    function renderHelp() {
        const pages = helpLines();
        el.helpStep.textContent = view.helpPage === 0 ? 'Coloring · 1 of 2' : 'Switches · 2 of 2';
        el.helpMore.querySelector('.ncs-label').textContent = view.helpPage === 0 ? 'More Help' : 'First Page';
        el.helpBody.innerHTML = pages[view.helpPage].map(l => '<p>' + l.replace(/\*([^*]+)\*/g, '<b>$1</b>') + '</p>').join('');
    }
    function readHelp() {
        const text = el.helpStep.textContent + '. ' + helpLines()[view.helpPage].map(l => l.replace(/\*/g, '')).join(' ');
        const ticket = NCS.Voice.speak(text);
        NCS.Input.holdForSpeech(ticket, text);
    }
    function helpScannables() {
        return [
            { id: 'help:read', el: el.helpTitle, speak: 'How to play. Choose to hear it.', action: readHelp },
            { id: 'help:more', el: el.helpMore, speak: () => view.helpPage === 0 ? 'More help' : 'First page',
                action: () => { NCS.Voice.cancel(); view.helpPage = 1 - view.helpPage; renderHelp(); NCS.Input.refresh(true, 'help:more'); NCS.Input.announce(el.helpStep.textContent); } },
            { id: 'help:back', el: el.helpBack, speak: 'Back', action: () => { NCS.Voice.cancel(); if (view.helpFrom === 'settings') show('settings', { restore: 'set:help' }); else show('shelf'); } }
        ];
    }

    // --- scanning hooks -------------------------------------------------------------------------------------------------------

    function scannables() {
        switch (screen) {
            case 'shelf': return shelfScannables();
            case 'books': case 'pages': return view.pickItems || [];
            case 'surprise': return [
                { id: 'surprise:any', el: el.surpriseAny, speak: 'Any book', action: () => { NCS.Sound.bookOpen(); NCS.Game.surprise(null); } },
                { id: 'surprise:choose', el: el.surpriseChoose, speak: 'Choose a book', action: () => { view.shelfPick = 'surprise-book'; show('shelf'); } },
                { id: 'surprise:back', el: el.surpriseBack, speak: 'Back', action: () => show('shelf') }
            ];
            case 'play': return playScannables();
            case 'palette': return view.palItems || [];
            case 'pause': return pauseScannables();
            case 'finish': return finishScannables();
            case 'fix': return view.sweep ? [] : view.fixItems || [];
            case 'settings': return settingsScannables();
            case 'help': return helpScannables();
            case 'dialog': return dialogScannables();
            default: return [];
        }
    }

    let statusHost = null;
    function scanContext() {
        const host = {
            shelf: el.shelfStatus, books: el.pickStatus, pages: el.pickStatus, surprise: el.surpriseStatus, play: el.playStatus,
            palette: el.overStatus, pause: el.overStatus, finish: el.overStatus, fix: el.overStatus, settings: el.settingsStatus,
            help: el.helpStatus, dialog: el.dialogStatus
        }[screen] || el.playStatus;
        statusHost = host;
        let key = screen;
        if (screen === 'pages') key = 'pages:' + (view.book && view.book.id) + ':' + view.pagesAt + (view.shelfPick ? ':pick' : '');
        else if (screen === 'books') key = 'books:' + view.shelfId + ':' + view.booksAt;
        else if (screen === 'shelf') key = 'shelf' + (view.shelfPick ? ':' + view.shelfPick : '');
        else if (screen === 'play') key = 'play:' + G().mode;
        else if (screen === 'settings') key = 'settings:' + view.settingsPage;
        else if (screen === 'fix') key = 'fix:' + (view.fix ? view.fix.stage + ':' + (view.fix.stage === 'colors' ? view.fix.step.n : (view.fix.path || []).join('.')) : 'pick');
        else if (screen === 'dialog') key = 'dialog:' + (view.dialog ? view.dialog.title : '');
        return { key, host };
    }

    return {
        build, show, current, inPlay, paperEl, setBookColor, loading, mechanic, scannables, scanContext, onContext,
        progress, paintBar, holdRing, sweepStep, sweepChoose, openShelf, openBook,
        _view: view, _el: el
    };
})();
