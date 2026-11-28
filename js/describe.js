/**
 * NARBE Color Splash - image descriptions, built from the page data (section
 * labels and objects) plus the player's own colors, so they work in every mode
 * and a player can finish a page without seeing the screen.
 *
 *   intro(page)          "A sea turtle swims past coral near the beach. Let's color it!"
 *   confirm(label, fill) "The hat is red!"
 *   hearIt(page, fills)  what has been colored so far, and what is still white
 *   finished(page, fills) "Your sea turtle is finished! The turtle is green with a brown shell, ..."
 */
(function (root) {
    'use strict';

    function C() { return root.NCS.Colors; }
    const colorName = fill => C().nameOf(fill);

    function plural(label) {
        const l = String(label).trim(), w = l.split(' ').pop();
        if (/ and /.test(l)) return true;                                  // "stems and leaves", "door and chimney"
        if (/^(feet|teeth|mice|children|people|geese)$/.test(w)) return true;
        return /[^s]s$/.test(w) && !/(us|is|ss)$/.test(w) && w !== 'glass';
    }
    function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
    function list(items) {
        if (items.length <= 1) return items.join('');
        return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
    }
    /** "fish 2" -> "fish" */
    function base(object) { return String(object || '').replace(/\s+\d+$/, '').trim(); }

    function intro(page) {
        const d = String(page.description || page.title || '').trim();
        return (d ? d + (/[.!?]$/.test(d) ? ' ' : '. ') : '') + "Let's color it!";
    }

    function confirm(label, fill) {
        return 'The ' + label + (plural(label) ? ' are ' : ' is ') + colorName(fill) + '!';
    }

    /**
     * Summaries per kind of thing, biggest first:
     * [{ name, count, colored: [{ label, color, area }], white: [labels], area }]
     */
    function things(page, fills) {
        const by = new Map();
        page.regions.forEach(r => {
            const name = base(r.object) || r.label;
            if (!by.has(name)) by.set(name, { name, objects: new Set(), parts: [], area: 0 });
            const t = by.get(name);
            t.objects.add(r.object);
            t.area += r.share || 0;
            t.parts.push({ label: r.label, fill: fills[r.id] || null, area: r.share || 0, object: r.object });
        });
        return [...by.values()].sort((a, b) => b.area - a.area);
    }

    /** One clause about one kind of thing, or null when none of it is colored. */
    function clause(t) {
        const colored = t.parts.filter(p => p.fill);
        if (!colored.length) return null;
        const many = t.objects.size > 1;
        // Several of the same thing: "the fish are yellow, orange and pink".
        if (many) {
            const perObject = new Map();
            colored.forEach(p => {
                const m = perObject.get(p.object) || new Map();
                m.set(colorName(p.fill), (m.get(colorName(p.fill)) || 0) + p.area);
                perObject.set(p.object, m);
            });
            const names = [...new Set([...perObject.values()].map(m => [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]))];
            const noun = plural(t.name) || /fish|sheep|deer$/.test(t.name) ? t.name : t.name + 's';
            return 'the ' + noun + ' are ' + list(names);
        }
        // One thing in one color: "the water is purple".
        const byColor = new Map();
        colored.forEach(p => byColor.set(colorName(p.fill), (byColor.get(colorName(p.fill)) || 0) + p.area));
        const ranked = [...byColor.entries()].sort((a, b) => b[1] - a[1]);
        const verb = plural(t.name) ? ' are ' : ' is ';
        if (ranked.length === 1) return 'the ' + t.name + verb + ranked[0][0];
        // A thing with parts: "the turtle is green with a brown shell".
        const main = ranked[0][0];
        const extras = [];
        const seen = new Set([main]);
        colored.slice().sort((a, b) => b.area - a.area).forEach(p => {
            const n = colorName(p.fill);
            if (seen.has(n) || extras.length >= 2) return;
            seen.add(n);
            const part = p.label.replace(new RegExp('\\b' + t.name + "('s)?\\b", 'g'), '').replace(/\s+/g, ' ').trim() || p.label;
            extras.push((plural(part) ? '' : 'a ') + n + ' ' + part);
        });
        return 'the ' + t.name + verb + main + (extras.length ? ' with ' + list(extras) : '');
    }

    function hearIt(page, fills) {
        const ts = things(page, fills);
        const said = ts.map(clause).filter(Boolean);
        const white = ts.filter(t => !t.parts.some(p => p.fill)).map(t => t.name);
        const done = page.regions.filter(r => fills[r.id]).length;
        if (!done) return page.title + '. Nothing is colored yet. ' + (page.description || '');
        let text = page.title + '. ' + cap(list(said.slice(0, 6))) + '.';
        if (said.length > 6) text += ' And more.';
        if (white.length) text += ' Still to color: the ' + list(white.slice(0, 4)) + (white.length > 4 ? ', and more' : '') + '.';
        else if (done < page.regions.length) text += ' Almost done!';
        return text;
    }

    function finished(page, fills) {
        const said = things(page, fills).map(clause).filter(Boolean).slice(0, 4);
        return 'Your ' + String(page.title).toLowerCase() + ' is finished! ' + (said.length ? cap(list(said)) + '.' : '');
    }

    const api = { intro, confirm, hearIt, finished, colorName, plural, base };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else { root.NCS = root.NCS || {}; root.NCS.Describe = api; }
})(typeof window !== 'undefined' ? window : globalThis);
