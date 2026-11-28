/**
 * NARBE Color Splash - colors: names to speak, the CVI version of a color,
 * and the More colors ring (12 hues and 4 neutrals, then shades).
 *
 * Colors are picked by hue and lightness, not RGB sliders: a color, then a
 * shade, is easier to scan and easier to picture (plan, "Paint Mode Color Picking").
 *
 * A fill is a hex color, or a rare surprise: "rainbow" or "sparkle:#RRGGBB".
 */
(function (root) {
    'use strict';

    function hexToRgb(hex) {
        const h = String(hex || '').replace('#', '');
        if (!/^[0-9a-f]{6}$/i.test(h)) return [255, 255, 255];
        return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }

    function rgbToHex(r, g, b) {
        const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
        return ('#' + c(r) + c(g) + c(b)).toUpperCase();
    }

    function hexToHsl(hex) {
        const [r0, g0, b0] = hexToRgb(hex), r = r0 / 255, g = g0 / 255, b = b0 / 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
        let h = 0, s = 0;
        if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
            h *= 60;
        }
        return [h, s, l];
    }

    function hslToHex(h, s, l) {
        h = ((h % 360) + 360) % 360;
        const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
        const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
        return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
    }

    function baseHex(fill) {
        if (!fill) return '#FFFFFF';
        if (fill === 'rainbow') return '#E53935';
        if (fill.indexOf('sparkle:') === 0) return fill.slice(8);
        return fill;
    }

    /** A plain spoken name: "red", "light blue", "dark green", "brown", "pink". */
    function nameOf(fill) {
        if (fill === 'rainbow') return 'rainbow';
        if (fill && fill.indexOf('sparkle:') === 0) return 'sparkly ' + nameOf(fill.slice(8));
        const [h, s, l] = hexToHsl(baseHex(fill));
        if (l >= 0.93) return 'white';
        if (l <= 0.1) return 'black';
        if (s < 0.14 || (s < 0.22 && l > 0.3 && l < 0.85)) {
            if (l > 0.78) return 'light gray';
            if (l < 0.3) return 'dark gray';
            return 'gray';
        }
        // Browns and tans: warm hues that are dark or dull.
        if (h >= 8 && h < 50 && (l < 0.42 || (s < 0.5 && l < 0.6))) return l < 0.25 ? 'dark brown' : 'brown';
        if (h >= 20 && h < 50 && s < 0.6 && l >= 0.6 && l < 0.85) return 'tan';
        let n;
        if (h < 11 || h >= 345) n = 'red';
        else if (h < 40) n = 'orange';
        else if (h < 64) n = l < 0.45 ? 'gold' : 'yellow';
        else if (h < 85) n = 'lime green';
        else if (h < 150) n = 'green';
        else if (h < 178) n = 'teal';
        else if (h < 205) n = 'sky blue';
        else if (h < 248) n = 'blue';
        else if (h < 292) n = 'purple';
        else if (h < 322) n = 'magenta';
        else n = 'pink';
        if (l > 0.74) {
            if (n === 'red' || n === 'magenta') return 'pink';
            if (n === 'pink') return 'light pink';
            if (n === 'orange') return 'peach';
            if (n === 'purple') return 'lavender';
            if (n === 'yellow' || n === 'gold') return 'light yellow';
            if (n === 'teal') return 'mint';
            return 'light ' + n;
        }
        if (l < 0.3) {
            if (n === 'blue' || n === 'sky blue') return 'navy blue';
            if (n === 'red') return 'dark red';
            return 'dark ' + n;
        }
        return n;
    }

    /** The CVI version of a color: saturated, never pastel, and never lost against black. */
    function cvi(fill) {
        const [h, s, l] = hexToHsl(baseHex(fill));
        if (s < 0.15) return hslToHex(h, s, Math.max(0.4, l));      // whites and grays stay neutral
        return hslToHex(h, Math.max(s, 0.88), Math.min(0.6, Math.max(0.42, l)));
    }

    /** Readable text (dark or white) on a color. */
    function inkOn(fill) {
        const [r, g, b] = hexToRgb(baseHex(fill));
        return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#1A1206' : '#FFFFFF';
    }

    // --- More colors: four groups of four, then four shades ------------------------------------

    const RING = [
        { id: 'warm', name: 'Warm colors', hues: [{ name: 'Red', h: 2 }, { name: 'Orange', h: 28 }, { name: 'Yellow', h: 50 }, { name: 'Lime', h: 80 }] },
        { id: 'cool', name: 'Cool colors', hues: [{ name: 'Green', h: 125 }, { name: 'Mint', h: 155 }, { name: 'Teal', h: 178 }, { name: 'Sky Blue', h: 200 }] },
        { id: 'berry', name: 'Blues and purples', hues: [{ name: 'Blue', h: 222 }, { name: 'Purple', h: 270 }, { name: 'Magenta', h: 300 }, { name: 'Pink', h: 333 }] },
        { id: 'neutral', name: 'Browns and grays', hues: [{ name: 'Brown', h: 25, s: 0.5 }, { name: 'Gray', h: 210, s: 0.06 }, { name: 'Black', h: 0, s: 0, fixed: '#1C1C1C' }, { name: 'White', h: 0, s: 0, fixed: '#FFFFFF' }] }
    ];

    /** The base (middle) color of a ring hue. */
    function hueColor(hue, cviMode) {
        if (hue.fixed) return hue.fixed;
        const s = hue.s !== undefined ? hue.s : 0.82;
        const l = hue.name === 'Yellow' ? 0.55 : hue.name === 'Brown' ? 0.36 : 0.5;
        return cviMode ? cvi(hslToHex(hue.h, s, l)) : hslToHex(hue.h, s, l);
    }

    /**
     * Four shades of a hue, scanned with the middle one first so one press keeps
     * the base color: [middle, lighter, lightest, darker] (CVI: no pastels).
     * Each has { name, color, order } where order is its place light-to-dark on screen.
     */
    function shades(hue, cviMode) {
        if (hue.fixed) return [{ name: hue.name, color: hue.fixed, order: 0 }];
        const s = hue.s !== undefined ? hue.s : 0.82;
        const mid = hue.name === 'Yellow' ? 0.55 : hue.name === 'Brown' ? 0.36 : 0.5;
        const lv = cviMode ? [mid, Math.min(0.62, mid + 0.1), mid - 0.1, mid - 0.18]
                           : [mid, Math.min(0.88, mid + 0.18), Math.min(0.94, mid + 0.34), Math.max(0.12, mid - 0.2)];
        const names = cviMode ? ['', 'Bright', 'Deep', 'Darkest'] : ['', 'Light', 'Pale', 'Dark'];
        const order = cviMode ? [1, 0, 2, 3] : [2, 1, 0, 3];
        return lv.map((l, i) => ({
            name: (names[i] ? names[i] + ' ' : '') + hue.name.toLowerCase(),
            color: hslToHex(hue.h, cviMode ? Math.max(s, 0.88) : s, l),
            order: order[i]
        }));
    }

    /** The rainbow fill (older saved pictures may have one; no press makes it any more). */
    const RAINBOW = ['#E53935', '#FB8C00', '#FDD835', '#43A047', '#1E88E5', '#8E24AA'];

    const api = { hexToRgb, rgbToHex, hexToHsl, hslToHex, baseHex, nameOf, cvi, inkOn, RING, hueColor, shades, RAINBOW };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else { root.NCS = root.NCS || {}; root.NCS.Colors = api; }
})(typeof window !== 'undefined' ? window : globalThis);
