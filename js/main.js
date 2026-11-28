/**
 * NARBE Color Splash - start up.
 *
 * Builds the screens, starts sound and switch input, reads the library and
 * opens the bookshelf. Registers the service worker (sw.js) so books that were
 * opened once keep working without Wi-Fi.
 */
window.NCS = window.NCS || {};

(function () {
    'use strict';

    function boot() {
        NCS.UI.build();
        NCS.Sound.init();
        NCS.Input.init();
        NCS.Input.setProvider(NCS.UI.scannables);
        // Screen readers: every highlight is announced in a polite live region too.
        const live = document.querySelector('#ncs .ncs-sr');
        NCS.Input.onHighlight(function (item) {
            if (!live || !item) return;
            try { live.textContent = typeof item.speak === 'function' ? item.speak() : item.speak; } catch (e) { /* label not ready */ }
        });
        const ready = window.NarbeScanManager && window.NarbeScanManager.ready ? window.NarbeScanManager.ready : Promise.resolve();
        Promise.all([NCS.Library.load(), ready]).then(function () {
            NCS.UI.show('shelf');
            try {
                window.NarbeVoiceManager.waitForVoices().then(function (loaded) {
                    if (loaded && NCS.UI.current() === 'shelf' && !NCS.Input.focusedId()) NCS.Input.announce('Color Splash bookshelf. Play mode: ' + NCS.Settings.name('mode') + '.');
                });
            } catch (e) { /* no voice manager */ }
        }).catch(function (e) {
            console.error('[NCS] could not start', e);
            document.getElementById('ncs').dataset.screen = 'error';
            NCS.Voice.speak('Sorry, Color Splash could not load its books.');
        });

        if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
            navigator.serviceWorker.register('sw.js').catch(e => console.warn('[NCS] offline cache unavailable', e));
        }

        // Read-only state for the automated tests.
        window.__ncs = function () {
            const g = NCS.Game.G, st = NCS.Input.state() || {};
            return {
                screen: NCS.UI.current(), highlighted: NCS.Input.focusedId(), context: st.context, depth: st.depth,
                parked: !!st.parked, book: g.bookId, page: g.pageId, mode: g.mode, cvi: g.cvi,
                filled: g.page ? NCS.Game.filledCount() : 0, steps: g.page ? NCS.Game.stepsTotal() : 0,
                finished: !!g.finished, mechanic: NCS.UI.mechanic(), palette: g.palette
            };
        };
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
