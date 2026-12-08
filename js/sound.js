/**
 * NARBE Color Splash - sound effects and book music.
 *
 * NO WEB AUDIO. An AudioContext can take down the renderer in the hub's
 * Electron build (ACCESSIBILITY.md section 5), so every sound is synthesised
 * here, sample by sample, into a small WAV in memory and played through the
 * hub's SafeAudio (plain <audio> elements). Each book's music is a real little
 * tune rendered the same way into one looping <audio> element.
 *
 * Sounds heard on every press (scan tick, splash) are short, soft and below
 * 2.5 kHz; bright sounds are kept for page and book finishes. Nothing that lasts
 * longer than a moment is made of noise: hiss reads as static (2026-11-27 feedback).
 */
window.NCS = window.NCS || {};

NCS.Sound = (function () {
    'use strict';

    const SR = 22050, TAU = Math.PI * 2;
    // C major pentatonic over two octaves: every splash sounds good next to every other.
    const NOTES = [262, 294, 330, 392, 440, 523, 587, 659, 784, 880, 1047, 1175];

    let seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

    function buffer(seconds, rate) { return new Float32Array(Math.ceil(seconds * (rate || SR))); }

    function envAt(t, attack, peak, decay) {
        if (t < 0) return 0;
        if (t < attack) return peak * (t / attack);
        const u = t - attack;
        if (u > decay) return 0;
        return peak * Math.pow(0.001, u / decay);
    }

    /** One oscillator gliding f0 -> f1. type: sine | triangle | soft (a few harmonics). */
    function tone(out, t0, f0, f1, dur, peak, attack, type) {
        attack = attack || 0.006;
        const s0 = Math.floor(t0 * SR), n = Math.ceil((attack + dur) * SR);
        let ph = 0;
        for (let i = 0; i < n && s0 + i < out.length; i++) {
            const t = i / SR, u = Math.min(1, t / Math.max(0.001, dur));
            ph += (f0 * Math.pow(f1 / f0, u)) / SR;
            const p = ph - Math.floor(ph);
            let v;
            if (type === 'triangle') v = 4 * Math.abs(p - 0.5) - 1;
            else if (type === 'soft') v = Math.sin(TAU * p) + 0.35 * Math.sin(2 * TAU * p) + 0.18 * Math.sin(3 * TAU * p);
            else v = Math.sin(TAU * p);
            out[s0 + i] += v * envAt(t, attack, peak, dur);
        }
    }

    /** Band-passed noise; f1 lets the band sweep. */
    function noise(out, t0, dur, f0, peak, attack, f1, q) {
        attack = attack || 0.004; f1 = f1 || f0; q = q || 1.2;
        const s0 = Math.floor(t0 * SR), n = Math.ceil((attack + dur) * SR);
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < n && s0 + i < out.length; i++) {
            const t = i / SR, f = f0 * Math.pow(f1 / f0, Math.min(1, t / dur));
            const w = TAU * Math.min(f, SR * 0.45) / SR, cs = Math.cos(w), a = Math.sin(w) / (2 * q), a0 = 1 + a;
            const x = rnd() * 2 - 1;
            const y = (a / a0) * x + (-a / a0) * x2 - ((-2 * cs) / a0) * y1 - ((1 - a) / a0) * y2;
            x2 = x1; x1 = x; y2 = y1; y1 = y;
            out[s0 + i] += y * envAt(t, attack, peak, dur);
        }
    }

    function bell(out, t0, f, peak, dur) {
        tone(out, t0, f, f, dur, peak, 0.004);
        tone(out, t0, f * 2.01, f * 2.01, dur * 0.5, peak * 0.25, 0.003);
        tone(out, t0, f * 3.98, f * 3.98, dur * 0.25, peak * 0.08, 0.002);
    }

    function finish(out, target) {
        let peak = 0;
        for (let i = 0; i < out.length; i++) { out[i] = Math.tanh(out[i] * 1.3) / 1.3; peak = Math.max(peak, Math.abs(out[i])); }
        if (peak > 0) { const k = target / peak; for (let i = 0; i < out.length; i++) out[i] *= k; }
        const fade = Math.min(out.length, Math.floor(SR * 0.012));
        for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
        return out;
    }

    function toWavUrl(samples, rate) {
        rate = rate || SR;
        const n = samples.length, view = new DataView(new ArrayBuffer(44 + n * 2));
        const str = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
        str(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
        view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
        view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
        str(36, 'data'); view.setUint32(40, n * 2, true);
        for (let i = 0; i < n; i++) view.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), true);
        return URL.createObjectURL(new Blob([view.buffer], { type: 'audio/wav' }));
    }

    // --- recipes -------------------------------------------------------------------------------

    const R = [];
    function add(name, seconds, target, draw) { R.push({ name, seconds, target, draw }); }

    add('tick', 0.07, 0.22, o => tone(o, 0, 560, 600, 0.045, 0.5, 0.004));
    add('click', 0.16, 0.42, o => { tone(o, 0, 660, 660, 0.06, 0.45); tone(o, 0.05, 990, 990, 0.08, 0.4); });
    NOTES.forEach((f, k) => add('splash-' + k, 0.42, 0.5, o => {
        tone(o, 0, 330, 160, 0.06, 0.3, 0.004, 'soft');             // a soft dab of the brush (no hiss)
        tone(o, 0.01, f * 1.5, f, 0.16, 0.42, 0.006);               // a bubbly drop, pitched to the color
        tone(o, 0.09, f * 2, f * 1.6, 0.07, 0.14, 0.004);
        tone(o, 0.17, f * 1.5, f * 1.25, 0.06, 0.1, 0.004);
    }));
    [0, 1, 2].forEach(v => add('swoosh-' + v, 0.3, 0.38, o => {
        tone(o, 0, 262 + v * 33, 440 + v * 44, 0.16, 0.3, 0.03, 'soft');   // a brush stroke sweeping up (no hiss)
        tone(o, 0.12, 392 + v * 66, 523 + v * 66, 0.1, 0.18, 0.01);
    }));
    // A short mallet tone for each of the 16 ring colors, so colors can be learned by sound.
    const TONE_NOTES = [523, 587, 659, 698, 784, 880, 988, 1047, 330, 392, 440, 494, 196, 220, 131, 1175];
    TONE_NOTES.forEach((f, k) => add('tone-' + k, 0.34, 0.36, o => { tone(o, 0, f, f, 0.26, 0.5, 0.004); tone(o, 0, f * 4, f * 4, 0.04, 0.08, 0.002); }));
    add('boing', 0.24, 0.24, o => {
        let ph = 0;
        for (let i = 0; i < SR * 0.22; i++) {
            const t = i / SR, f = 210 + 120 * Math.exp(-t * 9) * Math.sin(t * 70);
            ph += f / SR;
            o[i] += Math.sin(TAU * ph) * envAt(t, 0.01, 0.5, 0.21);
        }
    });
    // A soft, low paper flip (no bright hiss).
    [0, 1, 2].forEach(v => add('turn-' + v, 0.42, 0.3, o => {
        noise(o, 0, 0.26 + v * 0.03, 900 - v * 80, 0.4, 0.06, 380 + v * 40, 0.8);
        tone(o, 0.04, 330 + v * 30, 495 + v * 45, 0.16, 0.12, 0.03, 'soft');
    }));
    add('book', 0.5, 0.6, o => { tone(o, 0, 120, 58, 0.3, 0.8, 0.003); noise(o, 0, 0.12, 380, 0.5, 0.002, 200); });
    add('pop', 0.12, 0.3, o => { tone(o, 0, 520, 220, 0.07, 0.6, 0.002); noise(o, 0, 0.02, 1400, 0.2); });
    add('sparkle', 0.95, 0.55, o => [1047, 1319, 1568, 2093, 1568, 2093].forEach((f, i) => bell(o, i * 0.07, f, 0.3, 0.5)));
    add('rainbow', 1.0, 0.55, o => {
        [392, 440, 523, 587, 659, 784, 880].forEach((f, i) => tone(o, i * 0.035, f, f, 0.3, 0.16, 0.004, 'soft'));
        [523, 659, 784, 1047, 1319].forEach((f, i) => bell(o, 0.25 + i * 0.07, f, 0.28, 0.55));
    });
    add('tada', 0.9, 0.6, o => [523, 659, 784, 1047].forEach((f, i) => bell(o, i * 0.09, f, 0.35, 0.55)));
    add('sticker', 0.6, 0.5, o => { tone(o, 0, 420, 1250, 0.2, 0.3, 0.01, 'soft'); tone(o, 0.3, 300, 180, 0.12, 0.5, 0.002, 'soft'); bell(o, 0.32, 1568, 0.18, 0.25); });
    [523, 622, 740, 880].forEach((f, i) => add('beep' + (i + 1), 0.16, 0.42, o => tone(o, 0, f, f, 0.12, 0.5)));

    function arpeggio(o, t0, notes, gap, peak, dur) { notes.forEach((f, i) => bell(o, t0 + i * gap, f, peak, dur)); }
    const FINISH = {
        waves(o) {   // a harp roll up and back down, like a wave, then the tune
            [392, 440, 523, 587, 659, 784, 880, 1047].forEach((f, i) => tone(o, i * 0.05, f, f, 0.5, 0.2, 0.004, 'soft'));
            [880, 784, 659, 587, 523].forEach((f, i) => tone(o, 0.45 + i * 0.06, f, f, 0.45, 0.16, 0.004, 'soft'));
            arpeggio(o, 0.85, [659, 784, 1047, 1319], 0.15, 0.3, 0.8);
        },
        birds(o) { [0.05, 0.22, 0.34, 0.7, 0.82, 1.1].forEach((t, i) => tone(o, t, 1700 + (i % 3) * 180, 2350, 0.08, 0.22, 0.005)); arpeggio(o, 0.4, [784, 988, 1175, 1568], 0.14, 0.26, 0.7); },
        bells(o) {
            for (let k = 0; k < 12; k++) { const f = [2349, 2637, 2794][k % 3]; tone(o, k * 0.11, f, f, 0.07, 0.1, 0.002); tone(o, k * 0.11 + 0.012, f * 1.5, f * 1.5, 0.05, 0.05, 0.002); }   // jingles
            arpeggio(o, 0.1, [784, 659, 523, 659, 784, 1047], 0.17, 0.3, 0.6);
        },
        chimes(o) { [1047, 1319, 1175, 1568, 1319, 1760, 2093].forEach((f, i) => bell(o, i * 0.15 + rnd() * 0.04, f, 0.24, 1.1)); },
        crickets(o) { for (let k = 0; k < 4; k++) for (let j = 0; j < 4; j++) tone(o, k * 0.35 + j * 0.035, 2100, 2100, 0.02, 0.12, 0.002); arpeggio(o, 0.3, [523, 659, 784, 1047], 0.15, 0.3, 0.8); },
        cheer(o) { tone(o, 0, 392, 523, 0.25, 0.3, 0.03, 'soft'); [523, 659, 784].forEach(f => tone(o, 0.28, f, f, 0.9, 0.2, 0.03, 'soft')); arpeggio(o, 0.4, [784, 1047, 1319, 1568], 0.1, 0.24, 0.7); },
        honk(o) { tone(o, 0, 349, 349, 0.16, 0.5, 0.01, 'soft'); tone(o, 0.22, 349, 349, 0.22, 0.5, 0.01, 'soft'); arpeggio(o, 0.55, [523, 659, 784, 1047], 0.12, 0.3, 0.7); },
        party(o) {
            let ph = 0;
            for (let i = 0; i < SR * 0.5; i++) { const t = i / SR; ph += (480 + 30 * Math.sin(t * 40)) / SR; o[i] += (Math.sin(TAU * ph) + 0.3 * Math.sin(2 * TAU * ph)) * envAt(t, 0.03, 0.35, 0.47); }
            noise(o, 0.55, 0.05, 1500, 0.5); arpeggio(o, 0.62, [784, 1047, 1319, 1568], 0.08, 0.26, 0.6);
        },
        rocket(o) { tone(o, 0, 220, 880, 1.0, 0.28, 0.08, 'soft'); arpeggio(o, 1.0, [784, 1047, 1568], 0.1, 0.3, 0.6); },
        fanfare(o) { [[523, 0], [659, 0.14], [784, 0.28], [1047, 0.42]].forEach(([f, t]) => tone(o, t, f, f, t === 0.42 ? 0.7 : 0.16, 0.38, 0.02, 'soft')); tone(o, 0.42, 659, 659, 0.7, 0.2, 0.02, 'soft'); }
    };
    Object.keys(FINISH).forEach(k => add('fin-' + k, 2.2, 0.75, o => FINISH[k](o)));
    add('book-done', 3.4, 0.8, o => {
        [[523, 0], [659, 0.16], [784, 0.32], [1047, 0.5], [784, 0.7], [1047, 0.86], [1319, 1.02]].forEach(([f, t]) => tone(o, t, f, f, 0.3, 0.36, 0.02, 'soft'));
        tone(o, 1.02, 784, 784, 0.9, 0.2, 0.02, 'soft');
        for (let k = 0; k < 14; k++) bell(o, 1.25 + k * 0.13, [1047, 1319, 1568, 2093][k % 4], 0.15, 0.5);   // a shower of chimes
    });

    // --- building, a little at a time ---------------------------------------------------------

    const ready = {};
    let built = 0;
    function buildSome() {
        const until = performance.now() + 10;
        while (built < R.length && performance.now() < until) {
            const r = R[built++];
            try {
                const out = buffer(r.seconds);
                r.draw(out);
                const url = toWavUrl(finish(out, r.target));
                window.SafeAudio.preload('ncs-' + r.name, url);
                ready[r.name] = true;
            } catch (e) { console.warn('[NCS] sound', r.name, e); }
        }
        if (built < R.length) setTimeout(buildSome, 0);
    }

    function level() { return NCS.Settings.sfxLevel(); }
    // Under the TTS voice (2026-12-08): per-sound trim on the per-call gain (each was 1).
    const TRIM = {
        book: 0.55, sparkle: 0.44, rainbow: 0.46, tada: 0.32, sticker: 0.7, 'book-done': 0.35,
        'fin-waves': 0.26, 'fin-birds': 0.37, 'fin-bells': 0.27, 'fin-chimes': 0.27, 'fin-crickets': 0.27,
        'fin-cheer': 0.28, 'fin-honk': 0.31, 'fin-party': 0.29, 'fin-rocket': 0.3, 'fin-fanfare': 0.35
    };
    const FAMILY_TRIM = { splash: 0.66, swoosh: 0.7, tone: 0.7 };
    function trim(name) {
        if (TRIM[name] !== undefined) return TRIM[name];
        const fam = /^(splash|swoosh|tone)-\d+$/.exec(name);
        return fam ? FAMILY_TRIM[fam[1]] : 1;
    }
    function play(name, gain) {
        if (!window.SafeAudio || !ready[name]) return false;
        const v = Math.max(0, Math.min(1, level() * (gain === undefined ? 1 : gain) * trim(name)));
        if (v <= 0) return false;
        window.SafeAudio.play('ncs-' + name, v);
        return true;
    }

    // --- which tone a color gets -----------------------------------------------------------------

    /** 0..11 for a hue (warm colors high, cool low), so a splash is pitched to its color. */
    function pitchOf(fill) {
        const C = NCS.Colors, [h, s, l] = C.hexToHsl(C.baseHex(fill));
        if (s < 0.15) return l > 0.8 ? 11 : l < 0.25 ? 0 : 5;
        return Math.round(((h % 360) / 360) * 11);
    }
    function toneOf(fill) {
        const C = NCS.Colors, [h, s, l] = C.hexToHsl(C.baseHex(fill));
        if (s < 0.15) return l > 0.85 ? 15 : l < 0.2 ? 14 : 13;
        if (h >= 15 && h < 45 && l < 0.45) return 12;            // browns
        return Math.min(11, Math.floor(((h + 15) % 360) / 30));
    }

    // --- book music ------------------------------------------------------------------------------
    // Real music, never hiss or wind: each book has its own little tune (a melody, chords and a
    // bass line) played by soft made-up instruments. It is rendered once, a slice at a time so
    // the page never stutters, into a WAV that loops on one <audio> element. The tune plays
    // twice in the loop, the second time on a different instrument, so it does not wear thin.

    const MUS_RATE = 22050, TABLE = 4096, SINE = new Float32Array(TABLE + 1);
    for (let i = 0; i <= TABLE; i++) SINE[i] = Math.sin(TAU * i / TABLE);
    const MAJOR = [0, 2, 4, 5, 7, 9, 11];
    const ROMAN = { I: 0, ii: 1, iii: 2, IV: 3, V: 4, vi: 5 };

    // partials: [multiple, level, seconds to fade away] (held instruments have no fade: they last the note).
    const INST = {
        musicbox: { partials: [[1, 1, 2.4], [2, 0.16, 0.8], [3, 0.07, 0.35]], attack: 0.003 },
        celesta: { partials: [[1, 1, 1.4], [2, 0.14, 0.5]], attack: 0.004 },
        marimba: { partials: [[1, 1, 0.9], [4, 0.1, 0.09]], attack: 0.003 },
        harp: { partials: [[1, 1, 2.2], [2, 0.4, 1.1], [3, 0.18, 0.6], [4, 0.08, 0.4]], attack: 0.004 },
        pluck: { partials: [[1, 1, 0.7], [2, 0.35, 0.35], [3, 0.12, 0.2]], attack: 0.003, damp: 0.08 },
        epiano: { partials: [[1, 1, 2.6], [2, 0.18, 0.9], [3, 0.05, 0.4]], attack: 0.005, damp: 0.3 },
        bass: { partials: [[1, 1, 1.8], [2, 0.3, 0.7], [3, 0.08, 0.3]], attack: 0.008, damp: 0.1 },
        flute: { hold: true, partials: [[1, 1], [2, 0.13], [3, 0.05]], attack: 0.07, release: 0.14, vibrato: [5, 0.004] },
        reed: { hold: true, partials: [[1, 1], [3, 0.26], [5, 0.09], [2, 0.06]], attack: 0.035, release: 0.09, vibrato: [5.5, 0.003] },
        pad: { hold: true, partials: [[1, 1], [2, 0.22], [1.003, 0.6]], attack: 0.45, release: 0.9 }
    };

    // Accompaniment for one bar: [beat, notes, length in beats, part]; a missing length or part
    // carries on from the line before. a b c = the chord low to high (+ = an octave up);
    // R T F = bass root, third and fifth.
    const STYLES = {
        waltz: [[0, 'R', 2.5, 'bass'], [1, 'a b c', 0.8, 'comp'], [2, 'a b c']],
        roll3: [[0, 'R', 3, 'bass'], [0, 'a', 1, 'comp'], [0.5, 'c'], [1, 'a+'], [1.5, 'b+'], [2, 'c'], [2.5, 'b']],
        roll6: [[0, 'R', 6, 'bass'], [0, 'a', 2, 'comp'], [1, 'c'], [2, 'a+'], [3, 'b+'], [4, 'a+'], [5, 'c']],
        arp: [[0, 'R', 2, 'bass'], [2, 'R'], [0, 'a', 1, 'comp'], [0.5, 'c'], [1, 'a+'], [1.5, 'c'], [2, 'b+'], [2.5, 'c'], [3, 'a+'], [3.5, 'c']],
        arpq: [[0, 'R', 4, 'bass'], [0, 'a', 1, 'comp'], [1, 'b'], [2, 'c'], [3, 'b']],
        bounce: [[0, 'R', 1, 'bass'], [2, 'F'], [1, 'a b c', 0.5, 'comp'], [3, 'a b c']],
        walk: [[0, 'R', 0.9, 'bass'], [1, 'T'], [2, 'F'], [3, 'T'], [0.5, 'a b c', 0.3, 'comp'], [1.5, 'a b c'], [2.5, 'a b c'], [3.5, 'a b c']]
    };

    // The tunes. Notes are scale steps 1 to 7 of the key (+ an octave up, - an octave down),
    // r a rest, :n a length in beats (it carries on until the next :n); | ends a bar.
    const SONGS = {
        winter: {   // Winter Holidays: a music-box waltz
            key: 65, bpm: 100, beats: 3, style: 'waltz',
            chords: 'I I IV I ii V I V vi iii IV I vi IV V I',
            tune: '5:2 3:1 | 1+:2 5:1 | 6:1 5 4 | 3:3 | 2:2 4:1 | 7-:1 2 5 | 3 2 1 | 2:3 | ' +
                  '6:2 1+:1 | 7:2 5:1 | 6:1 5 4 | 3:2 5:1 | 6:2 1+:1 | 1+:1 6 4 | 5 4 2 | 1:3',
            passes: [{ lead: 'musicbox', oct: 1, comp: 'celesta' }, { lead: 'flute', oct: 0, comp: 'musicbox', style: 'roll3' }]
        },
        ocean: {    // Ocean Friends: rocking 6/8, a flute over rolling marimba
            key: 62, bpm: 200, beats: 6, style: 'roll6',
            chords: 'I vi IV V I vi ii V IV I IV I vi ii V I',
            tune: '3:3 5 | 6:2 5:1 3:3 | 4 6 | 5:6 | 3:3 5:2 1+:1 | 1+:3 6 | 2:2 4:1 6:3 | 5:6 | ' +
                  '6:3 1+:2 6:1 | 5:3 3 | 4:2 6:1 1+:3 | 5:6 | 6:3 5:2 3:1 | 4:3 2 | 5-:2 7-:1 2:3 | 1:6',
            passes: [{ lead: 'flute', oct: 0, comp: 'marimba', compLo: -12 }, { lead: 'epiano', oct: 1, comp: 'marimba', compLo: -12 }]
        },
        meadow: {   // Flowers and Trees: a clarinet over a harp
            key: 60, bpm: 100, beats: 4, style: 'arp',
            chords: 'I V vi IV I iii IV/V I IV I ii V IV I ii/V I',
            tune: '5:1 3:0.5 4 5:1 1+ | 7 5 2+:2 | 1+:1 6:0.5 5 6:1 3 | 4 6 1+:2 | 5:1 3:0.5 4 5:1 1+ | 7 5 3+:2 | 6:1 1+ 7 2+ | 1+:3 r:1 | ' +
                  '6:1.5 5:0.5 4:1 6 | 5:1.5 4:0.5 3:1 5 | 2 4 6:2 | 5:3 r:1 | 6:1.5 5:0.5 4:1 6 | 5 1+ 3+:2 | 2+:1 1+ 7 5 | 1+:4',
            passes: [{ lead: 'reed', oct: 0, comp: 'harp', compLo: -12 }, { lead: 'flute', oct: 1, comp: 'harp', compLo: -12 }]
        },
        breeze: {   // Sunsets and Skies: slow and dreamy, electric piano over a soft pad
            key: 63, bpm: 76, beats: 4, style: 'arpq',
            chords: 'I IV I V vi IV ii V IV I vi iii IV I V I',
            tune: '5:3 6:1 | 1+:2 6 | 5:3 3:1 | 2:4 | 3:2 6:1 1+ | 1+:2 2+:1 1+ | 6:2 4 | 5:4 | ' +
                  '4:2 6 | 5 3 | 1+ 6:1 3 | 5:4 | 6:2 1+ | 3+ 1+ | 2+ 7 | 1+:4',
            passes: [{ lead: 'epiano', oct: 0, comp: 'harp', pad: true, compLo: -12 }, { lead: 'flute', oct: 0, comp: 'harp', pad: true, compLo: -12 }]
        },
        seasons: {  // All Year Round: a harp tune over warm chords
            key: 58, bpm: 92, beats: 4, style: 'arpq',
            chords: 'I vi IV V I vi ii/V I iii vi IV I ii I V I',
            tune: '1:1 2 3 5 | 6:2 5:1 3 | 4 5 6 1+ | 5:3 r:1 | 1:1 2 3 5 | 6:2 1+:1 6 | 6 4 2 7- | 1:3 r:1 | ' +
                  '7:2 5 | 6 3 | 4:1 6 1+:2 | 5 3 | 2:1 4 6:2 | 5:1 3 1:2 | 2 7-:1 2 | 1:4',
            passes: [{ lead: 'harp', oct: 1, comp: 'celesta', pad: true }, { lead: 'marimba', oct: 1, comp: 'harp', pad: true }]
        },
        places: {   // Places to Go: a bouncy marimba
            key: 62, bpm: 112, beats: 4, style: 'bounce',
            chords: 'I IV V I I IV V I vi IV I V vi IV V I',
            tune: '1:0.5 3 5:1 5 6:0.5 5 | 4 6 1+:1 6 4 | 7:0.5 6 5:1 2 5 | 3 5 1+:2 | 1:0.5 3 5:1 5 6:0.5 5 | 4 6 1+:1 6 4 | 7:0.5 1+ 2+:1 7 5 | 1+:2 r | ' +
                  '6:1 6:0.5 5 6:1 1+ | 4 4:0.5 3 4:1 6 | 5 5:0.5 4 3:1 5 | 2:2 5 | 6:1 6:0.5 5 6:1 1+ | 1+ 6 4 6 | 7 2+ 5 7 | 1+ 5 1:2',
            passes: [{ lead: 'marimba', oct: 1, comp: 'pluck' }, { lead: 'reed', oct: 0, comp: 'pluck' }]
        },
        go: {       // Things That Go: beep-beep, a walking bass
            key: 67, bpm: 120, beats: 4, style: 'walk',
            chords: 'I IV V I I IV V I IV I ii V IV I V I',
            tune: '5:0.5 5 3:1 5:0.5 5 3:1 | 4:0.5 4 6:1 1+:2 | 2:0.5 2 7-:1 2:0.5 2 5:1 | 3 5 1:2 | 5:0.5 5 3:1 5:0.5 5 1+:1 | 6:0.5 6 4:1 6:0.5 1+ 6:1 | 5 7 2+ 7 | 1+:2 r | ' +
                  '1+:1.5 6:0.5 4:2 | 5:1.5 3:0.5 1:2 | 2:1 4 6 4 | 5:2 7-:1 2 | 1+:1.5 6:0.5 4:2 | 5:1 3 5 1+ | 2+ 1+:0.5 7 2+:1 7 | 1+:2 r',
            passes: [{ lead: 'reed', oct: 0, comp: 'pluck' }, { lead: 'marimba', oct: 1, comp: 'pluck' }]
        },
        treats: {   // Treats and Fun: a skipping pizzicato tune
            key: 57, bpm: 104, beats: 4, style: 'bounce',
            chords: 'I IV V I I vi IV/V I IV I ii V IV I ii/V I',
            tune: '1+:0.75 7:0.25 1+:1 5 3 | 4:0.75 5:0.25 6:1 1+:2 | 7:0.75 6:0.25 5:1 2 4 | 3 5 1+:2 | 1+:0.75 7:0.25 1+:1 5 3 | 6:0.75 5:0.25 6:1 1+:2 | 6:1 4 5 7 | 1+:2 r | ' +
                  '6:1 6 1+ 6 | 5 5 3:2 | 4:1 4 6 4 | 2:2 5 | 6:1 6 1+ 6 | 5 3+ 1+:2 | 2+:1 1+ 7 5 | 1+:2 r',
            passes: [{ lead: 'pluck', oct: 1, comp: 'epiano' }, { lead: 'musicbox', oct: 1, comp: 'epiano' }]
        }
    };
    /** Which tune a book's "ambient" asks for (older names and unknown ones get a tune too). */
    function songKey(kind) { return SONGS[kind] ? kind : 'treats'; }

    function parseTune(text, beats) {
        const notes = [];
        let len = 1;
        const bars = text.split('|');
        bars.forEach(function (barText, b) {
            let used = 0;
            barText.trim().split(/\s+/).filter(Boolean).forEach(function (tok) {
                const m = /^(r|[1-7])([+-]*)(?::(\d+(?:\.\d+)?))?$/.exec(tok);
                if (!m) throw new Error('bad note "' + tok + '"');
                if (m[3]) len = parseFloat(m[3]);
                if (m[1] !== 'r') notes.push({ beat: b * beats + used, deg: +m[1] - 1, oct: (m[2].match(/\+/g) || []).length - (m[2].match(/-/g) || []).length, len });
                used += len;
            });
            if (Math.abs(used - beats) > 1e-6) throw new Error('bar ' + (b + 1) + ' has ' + used + ' beats, not ' + beats);
        });
        return { notes, bars: bars.length };
    }
    function degMidi(key, deg, oct) { const d = ((deg % 7) + 7) % 7; return key + MAJOR[d] + 12 * (Math.floor(deg / 7) + oct); }
    function place(p, lo) { while (p < lo) p += 12; while (p >= lo + 12) p -= 12; return p; }
    function chordNotes(key, root, compLo) {
        const tri = [0, 2, 4].map(k => place(degMidi(key, root + k, 0), key + compLo)).sort((x, y) => x - y);
        const R = place(degMidi(key, root, 0), 41);
        return { a: tri[0], b: tri[1], c: tri[2], R, T: R + degMidi(key, root + 2, 0) - degMidi(key, root, 0), F: R + degMidi(key, root + 4, 0) - degMidi(key, root, 0) };
    }
    function expandStyle(rows) {
        let len = 1, part = 'comp';
        return rows.map(r => { if (r[2] !== undefined) len = r[2]; if (r[3]) part = r[3]; return { beat: r[0], notes: r[1].split(' '), len, part }; });
    }

    /** Every note of a song: [{ t, midi, len, inst, amp }] and its length in seconds. */
    function songPlan(song) {
        const tune = parseTune(song.tune, song.beats);
        const chords = song.chords.trim().split(/\s+/).map(tok => tok.split('/').map(r => {
            if (!(r in ROMAN)) throw new Error('bad chord "' + r + '"');
            return ROMAN[r];
        }));
        if (chords.length !== tune.bars) throw new Error(chords.length + ' chords for ' + tune.bars + ' bars');
        const beat = 60 / song.bpm, half = song.beats / 2, passSec = beat * song.beats * tune.bars;
        const ev = [];
        song.passes.forEach(function (pass, pi) {
            const t0 = pi * passSec;
            tune.notes.forEach(function (nt, i) {
                const accent = nt.beat % song.beats === 0 ? 1.06 : 0.96 + 0.04 * ((i * 7) % 3) / 2;
                ev.push({ t: t0 + nt.beat * beat, midi: degMidi(song.key, nt.deg, nt.oct + (pass.oct || 0)), len: nt.len * beat, inst: pass.lead, amp: 0.55 * accent });
            });
            const style = expandStyle(STYLES[pass.style || song.style]);
            const compLo = pass.compLo === undefined ? -7 : pass.compLo;
            chords.forEach(function (ch, b) {
                const rows = style.slice();
                if (ch.length > 1 && !rows.some(e => e.part === 'bass' && e.beat === half)) rows.push({ beat: half, notes: ['R'], len: half, part: 'bass' });
                if (pass.pad) {
                    if (ch.length > 1) rows.push({ beat: 0, notes: ['a', 'b', 'c'], len: half, part: 'pad' }, { beat: half, notes: ['a', 'b', 'c'], len: half, part: 'pad' });
                    else rows.push({ beat: 0, notes: ['a', 'b', 'c'], len: song.beats, part: 'pad' });
                }
                rows.forEach(function (e) {
                    const cn = chordNotes(song.key, ch[ch.length > 1 && e.beat >= half ? 1 : 0], compLo);
                    e.notes.forEach(function (tok) {
                        const up = tok.charAt(tok.length - 1) === '+', name = up ? tok.slice(0, -1) : tok;
                        ev.push({
                            t: t0 + (b * song.beats + e.beat) * beat, midi: cn[name] + (up ? 12 : 0), len: e.len * beat,
                            inst: e.part === 'bass' ? 'bass' : e.part === 'pad' ? 'pad' : pass.comp,
                            amp: e.part === 'bass' ? 0.4 : e.part === 'pad' ? 0.07 : 0.17
                        });
                    });
                });
            });
        });
        return { ev, seconds: passSec * song.passes.length };
    }

    /** Adds one note into the loop; anything that rings past the end wraps to the start. */
    function renderNote(out, e) {
        const n = out.length, inst = INST[e.inst], f = 440 * Math.pow(2, (e.midi - 69) / 12);
        const s0 = Math.round(e.t * MUS_RATE) % n, A = Math.max(1, Math.round(inst.attack * MUS_RATE));
        inst.partials.forEach(function (pt) {
            const fr = f * pt[0];
            if (fr > MUS_RATE * 0.45) return;
            const inc = fr * TABLE / MUS_RATE, lvl = pt[1] * e.amp;
            let ph = 0;
            if (inst.hold) {
                const body = Math.max(A + 1, Math.round(e.len * 0.96 * MUS_RATE)), R = Math.round(inst.release * MUS_RATE);
                const total = Math.min(n, body + R), vib = inst.vibrato, vibStart = Math.round(0.2 * MUS_RATE);
                let step = inc;
                for (let i = 0; i < total; i++) {
                    const env = i < A ? i / A : i < body ? 1 - 0.18 * (i - A) / (body - A) : 0.82 * (1 - (i - body) / R);
                    if (vib && (i & 15) === 0) step = i < vibStart ? inc : inc * (1 + vib[1] * Math.sin(TAU * vib[0] * i / MUS_RATE) * Math.min(1, (i - vibStart) / (0.3 * MUS_RATE)));
                    ph += step; if (ph >= TABLE) ph -= TABLE;
                    const k = ph | 0;
                    let pos = s0 + i; if (pos >= n) pos -= n;
                    out[pos] += (SINE[k] + (SINE[k + 1] - SINE[k]) * (ph - k)) * env * lvl;
                }
            } else {
                const total = Math.min(n, Math.round(pt[2] * MUS_RATE)), fade = Math.exp(-6.9 / (pt[2] * MUS_RATE));
                const dampAt = inst.damp ? Math.round(e.len * MUS_RATE) : Infinity;
                const dampFade = inst.damp ? Math.exp(-6.9 / (inst.damp * MUS_RATE)) : 1, stop = dampAt + (inst.damp || 0) * MUS_RATE;
                let g = 1;
                for (let i = 0; i < total && i < stop; i++) {
                    ph += inc; if (ph >= TABLE) ph -= TABLE;
                    const k = ph | 0;
                    let pos = s0 + i; if (pos >= n) pos -= n;
                    out[pos] += (SINE[k] + (SINE[k + 1] - SINE[k]) * (ph - k)) * (i < A ? i / A : 1) * g * lvl;
                    g *= fade;
                    if (i >= dampAt) g *= dampFade;
                }
            }
        });
    }

    /** Even loudness from song to song, gentle peaks. */
    function master(out) {
        let sum = 0, peak = 0;
        for (let i = 0; i < out.length; i++) { sum += out[i] * out[i]; peak = Math.max(peak, Math.abs(out[i])); }
        const rms = Math.sqrt(sum / out.length) || 1, gain = Math.min(0.16 / rms, 0.9 / (peak || 1));
        for (let i = 0; i < out.length; i++) out[i] *= gain;
        return out;
    }

    const songUrls = {}, songJobs = {}, songFailed = {};
    /** Builds a song a few milliseconds at a time (sliceMs Infinity = all at once); done(url) when ready. */
    function buildSong(kind, done, sliceMs) {
        kind = songKey(kind);
        if (songUrls[kind]) { if (done) done(songUrls[kind]); return songUrls[kind]; }
        let job = songJobs[kind];
        if (!job) {
            const plan = songPlan(SONGS[kind]);
            job = songJobs[kind] = { plan, out: new Float32Array(Math.ceil(plan.seconds * MUS_RATE)), i: 0, waiting: [], running: false };
        }
        if (done) job.waiting.push(done);
        if (job.running) return null;
        job.running = true;
        (function slice() {
            try {
                const until = sliceMs === Infinity ? Infinity : performance.now() + (sliceMs || 8);
                while (job.i < job.plan.ev.length && performance.now() < until) renderNote(job.out, job.plan.ev[job.i++]);
                if (job.i < job.plan.ev.length) { setTimeout(slice, 0); return; }
                songUrls[kind] = toWavUrl(master(job.out), MUS_RATE);
            } catch (e) {
                console.warn('[NCS] music', kind, e);
                songFailed[kind] = true;
            }
            delete songJobs[kind];
            job.waiting.forEach(fn => { try { fn(songUrls[kind] || null); } catch (e) { /* ignore */ } });
        })();
        return songUrls[kind] || null;
    }

    let musEl = null, musKind = null, musWanted = false;
    const MUSIC_TRIM = 0.7;   // under the TTS voice (2026-12-08): was 1 (the Music setting still scales it)
    function applyMusic() {
        const lvl = NCS.Settings.musicLevel();
        if (!musWanted || !musKind || lvl <= 0) { if (musEl) musEl.pause(); return; }
        const kind = songKey(musKind);
        if (!songUrls[kind]) {
            if (!songFailed[kind]) {
                try { buildSong(kind, () => { if (songKey(musKind) === kind) applyMusic(); }); } catch (e) { songFailed[kind] = true; console.warn('[NCS] music', e); }
            }
            if (musEl) musEl.pause();
            return;
        }
        try {
            if (!musEl) { musEl = new Audio(); musEl.loop = true; }
            if (musEl.dataset.kind !== kind) { musEl.src = songUrls[kind]; musEl.dataset.kind = kind; }
            musEl.volume = lvl * MUSIC_TRIM;
            const p = musEl.play();
            if (p && p.catch) p.catch(() => { /* waits for the first press */ });
        } catch (e) { console.warn('[NCS] music', e); }
    }

    return {
        init() { buildSome(); NCS.Settings.onChange(applyMusic); },
        status: () => ({ built, total: R.length }),
        play,
        tick: () => play('tick', 0.8),
        click: () => play('click', 0.8),
        splash(fill) {
            if (Math.random() < 0.25) play('swoosh-' + Math.floor(Math.random() * 3), 0.9);
            else play('splash-' + pitchOf(fill), 0.9);
        },
        colorTone: fill => play('tone-' + toneOf(fill), 0.8),
        boing: () => play('boing', 0.7),
        pageTurn: () => play('turn-' + Math.floor(Math.random() * 3)),
        bookOpen: () => play('book'),
        pop: () => play('pop', 0.7),
        sparkle: () => play('sparkle', 0.8),
        rainbow: () => play('rainbow', 0.8),
        tada: () => play('tada'),
        sticker: () => play('sticker'),
        beep: n => play('beep' + n, 0.7),
        finishSound: kind => play('fin-' + (FINISH[kind] ? kind : 'fanfare')),
        bookDone: () => play('book-done'),
        /** The music for a book (its "ambient": winter, seasons, ocean, meadow, breeze, places, go, treats); null stops it. */
        setAmbience(kind) { musKind = kind || null; applyMusic(); },
        ambienceOn(on) { musWanted = !!on; applyMusic(); },
        SONGS: Object.keys(SONGS),
        _song: kind => buildSong(kind, null, Infinity),
        _songPlan: kind => songPlan(SONGS[songKey(kind)]),
        sample() { play('splash-5'); }
    };
})();
