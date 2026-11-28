/**
 * NARBE Color Splash - speech, through the hub's shared voice manager.
 *
 * Text to Speech on/off, the chosen voice, its speed and its volume all live in
 * NarbeVoiceManager (the hub's voice settings) and are never copied here, like every
 * other hub game. This game adds only optional large captions. (Its own Voice Speed
 * and Voice Volume rows were removed on 2026-11-28: no other game has them.)
 *
 *   speak(text)  says it now, interrupting (scan labels, choices)
 *   say(text)    queues it after whatever is being said (descriptions, finishes),
 *                so a scene change never cuts a sentence off
 */
window.NCS = window.NCS || {};

NCS.Voice = (function () {
    'use strict';

    let queue = [], current = null, captionEl = null, captionTimer = null;
    function vm() { return window.NarbeVoiceManager; }
    function on() { try { return !!vm().getSettings().ttsEnabled; } catch (e) { return false; } }

    function caption(text) {
        if (!captionEl) captionEl = document.getElementById('ncs-caption');
        if (!captionEl) return;
        const show = NCS.Settings.get('captions') && !!text;
        captionEl.hidden = !show;
        if (!show) return;
        captionEl.textContent = text;
        clearTimeout(captionTimer);
        captionTimer = setTimeout(() => { captionEl.hidden = true; }, Math.max(2600, String(text).length * 75));
    }

    function raw(text, opts) {
        caption(text);
        try {
            return text && vm() ? vm().speak(text, Object.assign({}, opts || {})) : null;
        } catch (e) { return null; }
    }

    /** Remember what is being said, so queued lines wait for it. */
    function track(ticket) {
        current = ticket || null;
        if (!ticket || !ticket.finished) { current = null; return ticket; }
        const done = () => { if (current === ticket) { current = null; setTimeout(pump, 120); } };
        ticket.finished.then(done, done);
        return ticket;
    }

    function pump() {
        if (current || !queue.length) return;
        if (!track(raw(queue.shift()))) setTimeout(pump, 120);
    }

    return {
        on,
        /** Say it now (scan labels, choices). Clears anything queued. */
        speak(text, opts) { queue = []; return track(raw(text, opts)); },
        /** Say it after what is being said now. Returns a promise that settles when it has been said. */
        say(text) {
            if (!text) return Promise.resolve();
            return new Promise(resolve => {
                queue.push(text);
                const check = setInterval(() => { if (queue.indexOf(text) < 0 && !current) { clearInterval(check); resolve(); } }, 200);
                setTimeout(() => { clearInterval(check); resolve(); }, 15000);
                pump();
            });
        },
        cancel() { queue = []; current = null; try { vm() && vm().cancel(); } catch (e) { /* none */ } },
        busy() { return !!current || queue.length > 0; },
        caption
    };
})();
