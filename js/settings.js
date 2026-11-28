/**
 * NARBE Color Splash - this game's own settings.
 *
 * Access settings (Text to Speech, Voice, Auto Scan, Scan Speed, input
 * sensitivity, parking) belong to the shared hub managers and are never copied
 * here. This file stores only what is Color Splash's own, under its own key.
 *
 * The plan's timing settings map onto the hub like this:
 *   auto scan speed   -> the hub's Scan Speed (1 to 5 s)
 *   press delay       -> the hub's Input Sensitivity (Hub Settings)
 *   scan loops        -> the hub's Parking and Loops Before Parking (Hub Settings)
 *   long hold         -> pauseHold here (only used by Pause: Hold Enter)
 */
window.NCS = window.NCS || {};

NCS.Settings = (function () {
    'use strict';

    const KEY = 'ncs-settings-v1';

    const LISTS = {
        mode: [
            { id: 'color', name: 'Color', say: 'Color. Every press colors the next part.' },
            { id: 'palette', name: 'Palette', say: 'Palette. Pick a set of colors, then every press colors the next part.' },
            { id: 'paint', name: 'Paint', say: 'Paint. You pick the color for each part.' }
        ],
        pauseStyle: [
            { id: 'scan', name: 'In the Scan', say: 'Pause in the scan. Color, Pause and Next Page take turns.' },
            { id: 'hold', name: 'Hold Enter', say: 'Pause, hold Enter. Every press colors. Hold Enter to pause.' }
        ],
        pauseHold: [
            { id: 1000, name: '1 second' }, { id: 1500, name: '1.5 seconds' }, { id: 2000, name: '2 seconds' },
            { id: 3000, name: '3 seconds' }, { id: 5000, name: '5 seconds' }
        ],
        highlight: [
            { id: 'yellow', name: 'Yellow', color: '#FFD400', ink: '#1A1206' },
            { id: 'red', name: 'Red', color: '#FF2D2D', ink: '#FFFFFF' },
            { id: 'cyan', name: 'Cyan', color: '#00E5FF', ink: '#1A1206' },
            { id: 'lime', name: 'Lime', color: '#76FF03', ink: '#1A1206' },
            { id: 'magenta', name: 'Magenta', color: '#FF2BD6', ink: '#FFFFFF' },
            { id: 'white', name: 'White', color: '#FFFFFF', ink: '#1A1206' }
        ],
        cviOutline: [
            { id: 'yellow', name: 'Yellow', color: '#FFD400' },
            { id: 'white', name: 'White', color: '#FFFFFF' }
        ],
        motion: [
            { id: 'full', name: 'Full', say: 'Motion full. Brush strokes, page turns and lively finishes.' },
            { id: 'calm', name: 'Calm', say: 'Motion calm. Slower, gentler movement.' },
            { id: 'off', name: 'Off', say: 'Motion off. Colors appear without movement.' }
        ],
        sfx: [
            { id: 0, name: 'Off', level: 0 }, { id: 1, name: 'Low', level: 0.35 },
            { id: 2, name: 'Medium', level: 0.65 }, { id: 3, name: 'High', level: 1 }
        ],
        music: [
            { id: 0, name: 'Off', level: 0 }, { id: 1, name: 'Low', level: 0.12 },
            { id: 2, name: 'Medium', level: 0.25 }, { id: 3, name: 'High', level: 0.42 }
        ],
        voiceRate: [
            { id: 0.8, name: 'Slow' }, { id: 1, name: 'Normal' }, { id: 1.2, name: 'Fast' }
        ],
        voiceVolume: [
            { id: 0.4, name: 'Quiet' }, { id: 0.7, name: 'Medium' }, { id: 1, name: 'Loud' }
        ]
    };

    const DEFAULTS = {
        mode: 'color',
        pauseStyle: 'scan',
        pauseHold: 1500,
        sweep: false,          // Hold to Sweep in More colors (two switches only)
        surprises: true,       // the rare rainbow and sparkle fills
        cvi: false,
        cviOutline: 'yellow',
        highlight: 'yellow',
        motion: 'full',
        captions: false,
        sfx: 2,
        music: 1,
        voiceRate: 1,
        voiceVolume: 1,
        myPagesShelf: 'places'
    };

    let settings = Object.assign({}, DEFAULTS);
    const listeners = [];

    function valid(key, value) {
        if (!LISTS[key]) return true;
        return LISTS[key].some(o => o.id === value);
    }

    function load() {
        try {
            const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
            if (raw && typeof raw === 'object') settings = Object.assign({}, DEFAULTS, raw);
        } catch (e) { settings = Object.assign({}, DEFAULTS); }
        Object.keys(DEFAULTS).forEach(k => {
            if (typeof settings[k] !== typeof DEFAULTS[k] || !valid(k, settings[k])) settings[k] = DEFAULTS[k];
        });
    }

    function save() {
        try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* storage unavailable */ }
        listeners.slice().forEach(fn => { try { fn(Object.assign({}, settings)); } catch (e) { console.warn('[NCS] settings listener', e); } });
    }

    load();

    function option(key) { return (LISTS[key] || []).find(o => o.id === settings[key]) || (LISTS[key] || [])[0]; }

    return {
        LISTS,
        get: key => settings[key],
        set(key, value) { if (!valid(key, value)) return; settings[key] = value; save(); },
        toggle(key) { settings[key] = !settings[key]; save(); return settings[key]; },
        /** Move a list setting on to its next value. */
        next(key) {
            const list = LISTS[key], i = list.findIndex(o => o.id === settings[key]);
            settings[key] = list[(i + 1) % list.length].id;
            save();
            return option(key);
        },
        option,
        name: key => option(key).name,
        sfxLevel: () => option('sfx').level,
        musicLevel: () => option('music').level,
        highlightColor: () => option('highlight').color,
        highlightInk: () => option('highlight').ink,
        outlineColor: () => option('cviOutline').color,
        onChange(fn) { if (typeof fn === 'function') listeners.push(fn); },
        reload: load
    };
})();
