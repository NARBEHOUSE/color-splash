/**
 * NARBE Color Splash - a coloring page on screen, and everything that moves on it.
 *
 * The page is the SVG the art pipeline made: one path per region (fill only),
 * then the line art on top. Coloring changes a path's fill, nothing else, so it
 * is instant even on a Chromebook. The movement is SVG and CSS, never a canvas
 * redrawn every frame (plan, "Light animation"):
 *   brush()      a paintbrush colors the section in, stroke by stroke, under the lines
 *   highlight()  a thick pulsing outline round the current section (Paint, Fix a Spot, CVI)
 *   preview()    shows a color on a section while it is scanned
 *   celebrate()  the finish: snow, bubbles, fireworks... and the main things come alive
 *   drawOutline() Surprise Me: the outline draws itself
 *   turnLeaf()   (module) the page turns over like a coloring book's, or the cover opens
 * Everything respects Settings > Motion (Full, Calm, Off).
 */
window.NCS = window.NCS || {};

NCS.Page = (function () {
    'use strict';

    const NS = 'http://www.w3.org/2000/svg';
    // Moves from pages made before 2026-11-27 (My Pages), by what they became.
    const OLD_MOVES = { bob: 'float', wobble: 'rock', drive: 'rumble' };
    let uid = 0;

    function el(tag, attrs, parent) {
        const n = document.createElementNS(NS, tag);
        if (attrs) Object.keys(attrs).forEach(k => n.setAttribute(k, attrs[k]));
        if (parent) parent.appendChild(n);
        return n;
    }
    function motion() { return NCS.Settings.get('motion'); }
    function animate(node, frames, opts) {
        try {
            if (node.animate) { const a = node.animate(frames, opts); return a.finished ? a.finished.catch(() => {}) : Promise.resolve(); }
        } catch (e) { /* no Web Animations */ }
        return Promise.resolve();
    }
    const wait = ms => new Promise(r => setTimeout(r, ms));

    function create(host, opts) {
        const page = opts.page, cvi = !!opts.cvi;
        host.innerHTML = opts.svg;
        const svg = host.querySelector('svg');
        svg.removeAttribute('width'); svg.removeAttribute('height');
        svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', page.title);
        const W = page.width, H = page.height;
        const id = 'p' + (++uid);
        const defs = el('defs', null);
        svg.insertBefore(defs, svg.firstChild);
        const fillsG = svg.querySelector('.cs-fills');
        const paths = new Map();
        fillsG.querySelectorAll('path').forEach(p => paths.set(p.id, p));
        // The line art goes in a wrapper so finishes and Surprise Me can mask it without
        // touching the path itself (a <use> of the path then copies it unmasked).
        const ink = svg.querySelector('.cs-ink') || svg.querySelector('.cs-cvi-lines');
        if (ink) ink.id = id + '-ink';
        const inkWrap = el('g', { class: 'ncs-ink-wrap' });
        if (ink) { ink.parentNode.insertBefore(inkWrap, ink); inkWrap.appendChild(ink); }
        const fx = el('g', { class: 'ncs-fx' }, svg);
        const hl = el('g', { class: 'ncs-hl' }, svg);
        const overlay = document.createElement('div');
        overlay.className = 'ncs-overlay';
        host.appendChild(overlay);

        // Rainbow and sparkle fills: no press makes them any more (2026-11-28), but older saved pictures may have them.
        const rainbow = el('linearGradient', { id: id + '-rainbow', gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: W, y2: H }, defs);
        NCS.Colors.RAINBOW.forEach((c, i, a) => el('stop', { offset: (i / (a.length - 1)).toFixed(2), 'stop-color': c }, rainbow));
        const sparkles = new Map();
        function sparklePattern(hex) {
            if (sparkles.has(hex)) return sparkles.get(hex);
            const pid = id + '-sp' + sparkles.size;
            const pat = el('pattern', { id: pid, patternUnits: 'userSpaceOnUse', width: 90, height: 90 }, defs);
            el('rect', { width: 90, height: 90, fill: hex }, pat);
            const star = (x, y, r, c) => el('path', { d: 'M' + x + ' ' + (y - r) + 'Q' + x + ' ' + y + ' ' + (x + r) + ' ' + y + 'Q' + x + ' ' + y + ' ' + x + ' ' + (y + r) + 'Q' + x + ' ' + y + ' ' + (x - r) + ' ' + y + 'Q' + x + ' ' + y + ' ' + x + ' ' + (y - r) + 'Z', fill: c }, pat);
            star(20, 22, 11, '#FFFFFF'); star(64, 58, 8, '#FFF6B0'); star(70, 16, 5, '#FFFFFF'); star(28, 72, 6, '#FFF6B0');
            sparkles.set(hex, pid);
            return pid;
        }
        function paint(fill) {
            if (!fill) return cvi ? '#000000' : '#FFFFFF';
            if (fill === 'rainbow') return 'url(#' + id + '-rainbow)';
            if (fill.indexOf('sparkle:') === 0) return 'url(#' + sparklePattern(fill.slice(8)) + ')';
            return fill;
        }

        const current = {};          // what each path shows (fills, not previews)
        function setFill(rid, fill) {
            const p = paths.get(rid);
            if (!p) return;
            current[rid] = fill || null;
            p.setAttribute('fill', paint(fill));
        }
        function setAll(fills) { paths.forEach((p, rid) => setFill(rid, fills[rid] || null)); }
        setAll({});

        // Where a section is: its deepest point and its box.
        const info = new Map();
        (cvi ? page.cvi : page.regions).forEach(r => info.set(r.id, r));
        function spot(rid) {
            const r = info.get(rid);
            if (r && r.px !== undefined) return { x: r.px, y: r.py, box: r.box };
            // CVI sections: use their biggest member region.
            if (r && r.regions) {
                const m = page.regions.filter(x => r.regions.indexOf(x.id) >= 0).sort((a, b) => b.share - a.share)[0];
                const box = r.regions.reduce((b, id2) => {
                    const x = page.regions.find(q => q.id === id2);
                    return x ? [Math.min(b[0], x.box[0]), Math.min(b[1], x.box[1]), Math.max(b[2], x.box[2]), Math.max(b[3], x.box[3])] : b;
                }, [W, H, 0, 0]);
                return { x: m ? m.px : W / 2, y: m ? m.py : H / 2, box };
            }
            return { x: W / 2, y: H / 2, box: [0, 0, W, H] };
        }
        function centerOf(rids) {
            let b = [W, H, 0, 0];
            rids.forEach(r => { const s = spot(r); b = [Math.min(b[0], s.box[0]), Math.min(b[1], s.box[1]), Math.max(b[2], s.box[2]), Math.max(b[3], s.box[3])]; });
            return { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, box: b };
        }

        // --- brush: a paintbrush colors a section in, stroke by stroke ------------------------------
        // The strokes sit under the line art (so the lines never thin or flicker) and are clipped to
        // the section, so paint never goes over the lines. The brush itself rides on top.
        const under = el('g', { class: 'ncs-under' });
        fillsG.parentNode.insertBefore(under, fillsG.nextSibling);
        const svgPt = svg.createSVGPoint ? svg.createSVGPoint() : null;
        const firstPath = paths.values().next().value;
        const canTest = !!(svgPt && firstPath && typeof firstPath.isPointInFill === 'function');
        function insideOf(rids) {
            const list = rids.map(r => paths.get(r)).filter(Boolean);
            if (!canTest) return null;
            return function (x, y) {
                svgPt.x = x; svgPt.y = y;
                for (let i = 0; i < list.length; i++) {
                    try { if (list[i].isPointInFill(svgPt)) return true; } catch (e) { return true; }
                }
                return false;
            };
        }
        /** The box round some sections, a line's width bigger: their shapes run in under the lines. */
        function boxOf(rids) {
            const b = rids.reduce((b, r) => { const s = spot(r).box; return b ? [Math.min(b[0], s[0]), Math.min(b[1], s[1]), Math.max(b[2], s[2]), Math.max(b[3], s[3])] : s.slice(); }, null) || [0, 0, W, H];
            const m = 8 * W / 1536;
            return [Math.max(0, b[0] - m), Math.max(0, b[1] - m), Math.min(W, b[2] + m), Math.min(H, b[3] + m)];
        }

        let brushing = null;
        function brush(fills) {
            if (brushing) brushing.finish();
            const m = motion(), ids = Object.keys(fills).filter(rid => paths.has(rid));
            if (m === 'off' || !ids.length) { Object.keys(fills).forEach(rid => setFill(rid, fills[rid])); return Promise.resolve(); }
            const unit = W / 1536;
            // One run of strokes per color, the biggest first.
            const byColor = new Map();
            ids.forEach(rid => { const k = String(fills[rid]); if (!byColor.has(k)) byColor.set(k, []); byColor.get(k).push(rid); });
            const runs = [...byColor.values()].map(rids => {
                const s = scribble(boxOf(rids), insideOf(rids), unit);
                return Object.assign(s, { rids, fill: fills[rids[0]], area: rids.reduce((a, r) => a + ((info.get(r) || {}).share || 0), 0) });
            }).sort((a, b) => b.area - a.area);
            const total = runs.reduce((s, r) => s + r.len, 0) || 1;
            const ms = Math.min(1700, Math.max(550, 380 + Math.sqrt(total / unit) * 9)) * (m === 'calm' ? 1.5 : 1);
            let at = 0;
            const g = el('g', { class: 'ncs-brushing' }, under);
            runs.forEach(r => {
                r.t0 = at / total * ms; at += r.len; r.t1 = at / total * ms;
                const cid = id + '-c' + (++uid);
                r.clip = el('clipPath', { id: cid }, defs);
                // The section's own outline (never <use href=#r5>: that can find a bookshelf thumbnail's r5).
                r.rids.forEach(rid => el('path', { d: paths.get(rid).getAttribute('d') }, r.clip));
                const cg = el('g', { 'clip-path': 'url(#' + cid + ')' }, g);
                r.stroke = el('path', {
                    d: r.d, fill: 'none', stroke: paint(r.fill), 'stroke-width': r.w.toFixed(1), 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
                    'stroke-dasharray': r.len.toFixed(1) + ' ' + (r.len + 10).toFixed(1), 'stroke-dashoffset': r.len.toFixed(1)
                }, cg);
            });
            const tool = brushTool();
            const now = () => (window.performance && performance.now ? performance.now() : Date.now());
            const raf = window.requestAnimationFrame ? fn => window.requestAnimationFrame(fn) : fn => setTimeout(fn, 16);
            return new Promise(function (resolve) {
                const t0 = now();
                let done = false, toolFill = null;
                const me = { finish };
                brushing = me;
                const safety = setTimeout(finish, ms + 600);      // never wait on a paused animation clock
                function frame() {
                    if (done) return;
                    const t = now() - t0;
                    let cur = null;
                    runs.forEach(r => {
                        const u = Math.max(0, Math.min(1, (t - r.t0) / Math.max(1, r.t1 - r.t0)));
                        r.stroke.setAttribute('stroke-dashoffset', (r.len * (1 - u)).toFixed(1));
                        if (u > 0 && u < 1) cur = { r, u };
                        if (u >= 1 && !r.set) { r.set = true; r.rids.forEach(rid => setFill(rid, fills[rid])); }
                    });
                    if (cur) {
                        const p = pointAt(cur.r, cur.u * cur.r.len);
                        if (toolFill !== cur.r.fill) { toolFill = cur.r.fill; tool.tip.setAttribute('fill', paint(toolFill)); }
                        tool.outer.setAttribute('transform', 'translate(' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ')');
                        tool.rot.setAttribute('transform', 'rotate(' + (-40 + 7 * Math.sin(t / 70)).toFixed(1) + ')');
                        tool.outer.style.opacity = '1';
                    }
                    if (t >= ms) { finish(); return; }
                    raf(frame);
                }
                function finish() {
                    if (done) return;
                    done = true;
                    clearTimeout(safety);
                    ids.forEach(rid => setFill(rid, fills[rid]));
                    g.remove();
                    runs.forEach(r => r.clip.remove());
                    tool.outer.style.transition = 'opacity .25s ease-out';
                    tool.outer.style.opacity = '0';
                    setTimeout(() => tool.outer.remove(), 300);
                    if (brushing === me) brushing = null;
                    resolve();
                }
                me.finish = finish;
                raf(frame);
            });
        }
        function pointAt(r, d) {
            let i = 1;
            while (i < r.cum.length - 1 && r.cum[i] < d) i++;
            const a = r.pts[i - 1], b = r.pts[i], seg = (r.cum[i] - r.cum[i - 1]) || 1, u = Math.max(0, Math.min(1, (d - r.cum[i - 1]) / seg));
            return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
        }
        /** The paintbrush: bristles dipped in the color, a silver ferrule, a red handle (tip at 0,0). */
        function brushTool() {
            const k = (W / 1536) * (cvi ? 2 : 1.5);
            const outer = el('g', { class: 'ncs-brush' }, fx);
            outer.style.opacity = '0';
            const sc = el('g', { transform: 'scale(' + k.toFixed(3) + ')' }, outer);
            const rot = el('g', { transform: 'rotate(-40)' }, sc);
            const line = { stroke: '#2B1B3D', 'stroke-width': 3, 'stroke-linejoin': 'round' };
            el('path', { d: 'M8 6 L180 -2 Q196 10 180 18 L8 16 Z', fill: 'rgba(0,0,0,.16)' }, rot);
            el('path', Object.assign({ d: 'M58 -8 L176 -10 Q192 0 176 10 L58 8 Z', fill: '#E8573F' }, line), rot);
            el('path', { d: 'M66 -4 L170 -6', stroke: 'rgba(255,255,255,.45)', 'stroke-width': 3, 'stroke-linecap': 'round' }, rot);
            el('rect', Object.assign({ x: 30, y: -10, width: 30, height: 20, rx: 3, fill: '#D9DEE5' }, line), rot);
            el('path', { d: 'M40 -9 V9 M50 -9 V9', stroke: '#9AA3AD', 'stroke-width': 2 }, rot);
            const tip = el('path', Object.assign({ d: 'M32 -9 C18 -10 6 -5 0 0 C6 5 18 10 32 9 Z', fill: '#fff' }, line), rot);
            return { outer, rot, tip };
        }

        // --- lifted copies (a section with its own lines), for the finish -------------------------------
        /** A lifted copy of some sections with their lines (zone: the outline whose lines go with them). */
        function lift(rids, keepFills, zone) {
            const g = el('g', { class: 'ncs-lift' }, fx);
            rids.forEach(rid => {
                const p = paths.get(rid);
                if (!p) return;
                const c = p.cloneNode(false);
                c.removeAttribute('id');
                c.setAttribute('fill', paint(keepFills ? keepFills[rid] : current[rid]));
                g.appendChild(c);
            });
            if (ink) {
                const mid = id + '-m' + (++uid);
                const mask = el('mask', { id: mid, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: W, height: H }, defs);
                const mg = el('g', { fill: '#fff', stroke: '#fff', 'stroke-width': 14, 'stroke-linejoin': 'round' }, mask);
                if (zone) el('path', { d: zone, stroke: 'none' }, mg);
                else rids.forEach(rid => { const p = paths.get(rid); if (p) el('path', { d: p.getAttribute('d') }, mg); });
                el('use', { href: '#' + ink.id, mask: 'url(#' + mid + ')' }, g);
                g._mask = mask;
            }
            const c = centerOf(rids);
            g.style.transformBox = 'view-box';
            g.style.transformOrigin = c.x + 'px ' + c.y + 'px';
            g._center = c;
            return g;
        }
        function drop(g) { if (!g) return; if (g._mask) g._mask.remove(); g.remove(); }

        // --- highlight and preview ------------------------------------------------------------------
        let hlIds = [];
        function highlight(rids) {
            hl.innerHTML = '';
            hlIds = rids || [];
            if (!hlIds.length) return;
            const color = NCS.Settings.highlightColor();
            const big = cvi ? 1.6 : 1;
            const under = el('g', { class: 'ncs-hl-under', fill: 'none', stroke: '#000', 'stroke-width': 22 * big, 'stroke-linejoin': 'round', opacity: 0.55 }, hl);
            const over = el('g', { class: 'ncs-hl-over', fill: 'none', stroke: color, 'stroke-width': 12 * big, 'stroke-linejoin': 'round' }, hl);
            hlIds.forEach(rid => { const p = paths.get(rid); if (!p) return; el('path', { d: p.getAttribute('d') }, under); el('path', { d: p.getAttribute('d') }, over); });
            hl.setAttribute('data-motion', motion());
            const c = centerOf(hlIds);
            hl.style.transformBox = 'view-box';
            hl.style.transformOrigin = c.x + 'px ' + c.y + 'px';
        }

        let previewing = null;
        function preview(rids, fill) {
            endPreview();
            if (!rids || !rids.length || !fill) return;
            previewing = rids.slice();
            rids.forEach(rid => { const p = paths.get(rid); if (p) p.setAttribute('fill', paint(fill)); });
        }
        function endPreview() {
            if (!previewing) return;
            previewing.forEach(rid => setFill(rid, current[rid]));
            previewing = null;
        }

        // --- the finish: the page comes alive --------------------------------------------------------
        let finishing = null;
        function celebrate(kind, actors) {
            stopCelebrate();
            const m = motion();
            const state = { lifts: [], restore: {}, mask: null, particles: [] };
            finishing = state;
            overlay.dataset.kind = kind;
            overlay.dataset.motion = m;
            // Particles (CSS animations in style.css; few and slow in Calm and CVI).
            const counts = { snow: 40, bubbles: 22, leaves: 18, petals: 22, stars: 26, fireworks: 7, confetti: 50, hearts: 16, rain: 46, sparkles: 26, sunbeams: 1, birds: 6, none: 0 };
            let n = counts[kind] === undefined ? 20 : counts[kind];
            if (m === 'off') n = Math.min(n, kind === 'sunbeams' ? 1 : 0);
            else if (m === 'calm' || cvi) n = Math.ceil(n / 3);
            for (let i = 0; i < n; i++) {
                const d = document.createElement('i');
                d.className = 'ncs-p ncs-p-' + kind;
                d.style.setProperty('--x', (Math.random() * 100).toFixed(1) + '%');
                d.style.setProperty('--y', (Math.random() * 100).toFixed(1) + '%');
                d.style.setProperty('--d', (Math.random() * (kind === 'fireworks' ? 3 : 6)).toFixed(2) + 's');
                d.style.setProperty('--s', (0.6 + Math.random() * 0.9).toFixed(2));
                d.style.setProperty('--h', Math.floor(Math.random() * 360));
                overlay.appendChild(d);
                state.particles.push(d);
            }
            if (m === 'off' || cvi || !actors || !actors.length) return;
            // Each thing that comes alive is a whole thing (tools/actors.cjs). Where it stands, its lines
            // are masked out and patches show what is round it (each spot the nearest region's color);
            // a lifted copy, with the lines inside its zone, moves on top, turning on its pivot.
            const hideMask = el('mask', { id: id + '-hide', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: W, height: H }, defs);
            el('rect', { width: W, height: H, fill: '#fff' }, hideMask);
            const hg = el('g', { fill: '#000', stroke: '#000', 'stroke-width': 14, 'stroke-linejoin': 'round' }, hideMask);
            const patches = el('g', { class: 'ncs-behind' }, under);
            state.patches = patches;
            const keep = Object.assign({}, current);
            actors.forEach(function (a, i) {
                const rids = a.regions.filter(r => paths.has(r));
                if (!rids.length) return;
                if (a.zone) {
                    (a.under || []).forEach(u => el('path', { d: u.d, fill: paint(keep[u.r] || null) }, patches));
                    if (a.seams) el('path', { d: a.seams, fill: (ink && ink.getAttribute('fill')) || '#111' }, patches);
                    el('path', { d: a.zone, stroke: 'none' }, hg);
                } else {
                    // A page made before 2026-11-27 (My Pages): one color where it stood.
                    const behind = a.behind && current[a.behind] !== undefined ? current[a.behind] : null;
                    rids.forEach(rid => {
                        state.restore[rid] = current[rid];
                        const p = paths.get(rid);
                        p.setAttribute('fill', paint(behind));
                        el('path', { d: p.getAttribute('d') }, hg);
                    });
                }
                const g = lift(rids, keep, a.own || a.zone);
                if (a.pivot) g.style.transformOrigin = a.pivot[0] + 'px ' + a.pivot[1] + 'px';
                g.classList.add('ncs-act', 'ncs-act-' + (OLD_MOVES[a.move] || a.move));
                g.style.animationDelay = (i * 0.35).toFixed(2) + 's';
                state.lifts.push(g);
            });
            inkWrap.setAttribute('mask', 'url(#' + hideMask.id + ')');
            state.mask = hideMask;
        }
        function stopCelebrate() {
            const s = finishing;
            if (!s) return;
            finishing = null;
            s.particles.forEach(p => p.remove());
            s.lifts.forEach(drop);
            Object.keys(s.restore).forEach(rid => { const p = paths.get(rid); if (p) p.setAttribute('fill', paint(current[rid])); });
            if (s.mask) { inkWrap.removeAttribute('mask'); s.mask.remove(); }
            if (s.patches) s.patches.remove();
            delete overlay.dataset.kind;
        }

        // --- Surprise Me: the outline draws itself ---------------------------------------------------
        let drawing = null;
        function drawOutline(seconds, onPop) {
            stopDrawing();
            const m = motion();
            const st = { timers: [], anims: [], done: false };
            drawing = st;
            const order = (cvi ? page.cvi : page.regions).slice();
            // The main things first, then the background, so it is a mystery for longer.
            order.sort((a, b) => (a.edge ? 1 : 0) - (b.edge ? 1 : 0) || (a.share || 0) - (b.share || 0));
            const mask = el('mask', { id: id + '-draw', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: W, height: H }, defs);
            const mg = el('g', { fill: 'none', stroke: '#fff', 'stroke-width': cvi ? 40 : 24, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, mask);
            inkWrap.setAttribute('mask', 'url(#' + mask.id + ')');
            st.mask = mask;
            const items = order.map(r => {
                const p = paths.get(r.id);
                if (!p) return null;
                const c = el('path', { d: p.getAttribute('d') }, mg);
                let len = 0;
                try { len = c.getTotalLength ? c.getTotalLength() : 0; } catch (e) { len = 0; }
                if (!len) { const b = r.box || [0, 0, W, H]; len = 2 * ((b[2] - b[0]) + (b[3] - b[1])); }
                c.setAttribute('stroke-dasharray', len + ' ' + len);
                c.setAttribute('stroke-dashoffset', String(len));
                return { c, len };
            }).filter(Boolean);
            const total = items.reduce((s, x) => s + Math.sqrt(x.len), 0) || 1;
            const ms = Math.max(4000, seconds * 1000);
            let t = 0;
            const pencil = document.createElement('div');
            pencil.className = 'ncs-pencil';
            if (m !== 'off') overlay.appendChild(pencil);
            st.pencil = pencil;
            return new Promise(function (resolve) {
                st.resolve = resolve;
                items.forEach(function (x, i) {
                    const dur = ms * Math.sqrt(x.len) / total;
                    const start = t;
                    t += dur;
                    st.anims.push(animate(x.c, [{ strokeDashoffset: x.len }, { strokeDashoffset: 0 }], { duration: dur, delay: start, fill: 'forwards', easing: 'linear' }));
                    st.timers.push(setTimeout(() => { if (!st.done) { x.c.setAttribute('stroke-dashoffset', '0'); if (onPop) onPop(i, items.length); } }, start + dur));
                    // Move the pencil along this path while it is drawn.
                    if (m !== 'off' && x.c.getPointAtLength) {
                        st.timers.push(setTimeout(function () {
                            const t0 = performance.now();
                            (function follow() {
                                if (st.done) return;
                                const u = Math.min(1, (performance.now() - t0) / dur);
                                try {
                                    const pt = x.c.getPointAtLength(x.len * u);
                                    const r = svg.getBoundingClientRect(), hr = host.getBoundingClientRect();
                                    const sc = Math.min(r.width / W, r.height / H), ox = r.left - hr.left + (r.width - W * sc) / 2, oy = r.top - hr.top + (r.height - H * sc) / 2;
                                    pencil.style.transform = 'translate(' + (ox + pt.x * sc) + 'px,' + (oy + pt.y * sc) + 'px)';
                                } catch (e) { /* no layout */ }
                                if (u < 1) requestAnimationFrame(follow);
                            })();
                        }, start));
                    }
                });
                st.timers.push(setTimeout(() => finishDrawing(), t + 200));
            });
        }
        function finishDrawing() {
            const st = drawing;
            if (!st || st.done) return;
            st.done = true;
            st.timers.forEach(clearTimeout);
            inkWrap.removeAttribute('mask');
            if (st.mask) st.mask.remove();
            if (st.pencil) st.pencil.remove();
            drawing = null;
            if (st.resolve) st.resolve();
        }
        function stopDrawing() { finishDrawing(); }

        // --- Save Picture ---------------------------------------------------------------------------
        function toPngBlob(scale) {
            return new Promise(function (resolve, reject) {
                const clone = svg.cloneNode(true);
                clone.querySelectorAll('.ncs-fx, .ncs-hl, .ncs-under').forEach(n => n.remove());
                clone.removeAttribute('class');
                clone.setAttribute('width', W); clone.setAttribute('height', H);
                clone.setAttribute('xmlns', NS);
                const text = new XMLSerializer().serializeToString(clone);
                const img = new Image();
                img.onload = function () {
                    const k = scale || 1, c = document.createElement('canvas');
                    c.width = W * k; c.height = H * k;
                    const g = c.getContext('2d');
                    g.fillStyle = cvi ? '#000' : '#fff';
                    g.fillRect(0, 0, c.width, c.height);
                    g.drawImage(img, 0, 0, c.width, c.height);
                    c.toBlob(b => b ? resolve(b) : reject(new Error('no picture')), 'image/png');
                };
                img.onerror = () => reject(new Error('could not draw the picture'));
                img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
            });
        }

        return {
            svg, page, cvi, paths,
            setFill, setAll, brush, highlight, preview, endPreview,
            celebrate, stopCelebrate, drawOutline, skipDrawing: finishDrawing, drawing: () => !!drawing,
            toPngBlob,
            fillOf: rid => current[rid] || null,
            destroy() { if (brushing) brushing.finish(); stopCelebrate(); stopDrawing(); host.innerHTML = ''; }
        };
    }

    /** A small picture of a page for the bookshelf, with the player's colors (or a palette). */
    function thumb(svgText, fills, opts) {
        const box = document.createElement('div');
        box.className = 'ncs-thumb-pic';
        box.innerHTML = svgText;
        const s = box.querySelector('svg');
        if (!s) return box;
        s.removeAttribute('width'); s.removeAttribute('height');
        s.setAttribute('aria-hidden', 'true');
        s.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        const cvi = opts && opts.cvi;
        let rb = null;
        s.querySelectorAll('.cs-fills path').forEach(function (p) {
            let f = fills ? fills[p.id] : null;
            if (f === 'rainbow') {
                if (!rb) {
                    rb = 't' + (++uid);
                    const defs = el('defs', null); s.insertBefore(defs, s.firstChild);
                    const g = el('linearGradient', { id: rb, x1: 0, y1: 0, x2: 1, y2: 1 }, defs);
                    NCS.Colors.RAINBOW.forEach((c, i, a) => el('stop', { offset: (i / (a.length - 1)).toFixed(2), 'stop-color': c }, g));
                }
                p.setAttribute('fill', 'url(#' + rb + ')');
                return;
            }
            if (f && f.indexOf('sparkle:') === 0) f = f.slice(8);
            if (f && cvi) f = NCS.Colors.cvi(f);
            p.setAttribute('fill', f || (cvi ? '#000' : '#fff'));
        });
        // A thumbnail's paths share the page's ids (r1, r2...): drop them so nothing on the page
        // (a clip, a reference) can ever find the little copy instead of the real one.
        s.querySelectorAll('[id]').forEach(n => { if (n.id !== rb) n.removeAttribute('id'); });
        if (cvi) { const ink = s.querySelector('.cs-ink'); if (ink) ink.setAttribute('fill', NCS.Settings.outlineColor()); }
        return box;
    }

    /**
     * The back-and-forth strokes that color a section in. They run along the long side of its box,
     * a brush width apart, only where the section is (inside(x, y); the whole box when the browser
     * cannot tell), leaning a little like a hand's. Returns { pts, cum, len, d, w }.
     */
    function scribble(box, inside, unit) {
        unit = unit || 1;
        const across = (box[2] - box[0]) >= (box[3] - box[1]);
        const a0 = across ? box[0] : box[1], a1 = across ? box[2] : box[3];      // along a stroke
        const b0 = across ? box[1] : box[0], b1 = across ? box[3] : box[2];      // stroke to stroke
        const short = Math.max(1, b1 - b0);
        const w = Math.max(12 * unit, Math.min(130 * unit, short / 4.5));
        const passes = Math.max(1, Math.ceil(short / (w * 0.72)));
        const gap = short / passes, step = Math.max(3 * unit, w / 3), pad = w * 0.45, lean = gap * 0.3;
        const xy = (a, b) => across ? [a, b] : [b, a];
        function build(test) {
            const pts = [];
            for (let i = 0; i < passes; i++) {
                const off = b0 + gap * (i + 0.5);
                let runs = [];
                if (test) {
                    let start = null, last = null;
                    for (let u = a0; u <= a1 + 0.001; u += step) {
                        let hit = false;
                        for (const d of [0, -gap * 0.4, gap * 0.4]) { const p = xy(u, off + d); if (test(p[0], p[1])) { hit = true; break; } }
                        if (!hit) continue;
                        if (start !== null && u - last > w) { runs.push([start, last]); start = null; }
                        if (start === null) start = u;
                        last = u;
                    }
                    if (start !== null) runs.push([start, last]);
                } else runs = [[a0, a1]];
                runs = runs.map(r => [Math.max(a0, r[0] - pad), Math.min(a1, Math.max(r[1] + pad, r[0] - pad + 1))]);
                if (i % 2) runs = runs.reverse().map(r => [r[1], r[0]]);
                runs.forEach(r => { pts.push(xy(r[0], off - lean / 2), xy(r[1], off + lean / 2)); });
            }
            return pts;
        }
        let pts = inside ? build(inside) : [];
        if (pts.length < 2) pts = build(null);
        const cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
        const len = Math.max(1, cum[cum.length - 1]);
        const d = 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L');
        return { pts, cum, len, d, w };
    }

    /** Gives every id in a page that is leaving its own name, so the next page's ids never clash. */
    function isolate(root) {
        const map = {};
        root.querySelectorAll('[id]').forEach(n => { map[n.id] = n.id + '-x' + (++uid); n.id = map[n.id]; });
        root.querySelectorAll('*').forEach(n => {
            Array.prototype.slice.call(n.attributes).forEach(a => {
                if (a.value.indexOf('#') < 0) return;
                const v = a.value.replace(/#([\w-]+)/g, (m, k) => map[k] ? '#' + map[k] : m);
                if (v !== a.value) n.setAttribute(a.name, v);
            });
        });
    }

    /**
     * Turning the page, like a real coloring book. Call it before the next page goes into `host`:
     * the page on it now (or the book's cover, opts.cover with title and color) moves onto a leaf.
     * Returns play(), which turns the leaf over on the spine at the left to show the new page
     * underneath and resolves when it has gone; null when Motion is off or there is nothing to turn.
     */
    function turnLeaf(host, opts) {
        opts = opts || {};
        const slot = host.parentNode;
        if (!slot) return null;
        slot.querySelectorAll('.ncs-leaf').forEach(n => n.remove());
        if (NCS.Settings.get('motion') === 'off') return null;
        const leaf = document.createElement('div');
        leaf.className = 'ncs-leaf';
        const front = document.createElement('div');
        front.className = 'ncs-leaf-front';
        if (opts.cover) {
            front.classList.add('ncs-cover');
            if (opts.color) front.style.setProperty('--book', opts.color);
            const lab = document.createElement('div');
            lab.className = 'ncs-cover-label';
            const kick = document.createElement('span');
            kick.className = 'ncs-cover-kicker';
            kick.textContent = 'Coloring Book';
            const title = document.createElement('span');
            title.className = 'ncs-cover-title';
            title.textContent = opts.title || '';
            lab.appendChild(kick); lab.appendChild(title);
            front.appendChild(lab);
        } else {
            const old = host.querySelector('svg');
            if (!old) return null;
            old.querySelectorAll('.ncs-fx, .ncs-hl, .ncs-under').forEach(n => { n.innerHTML = ''; });
            isolate(old);
            front.appendChild(old);          // moved, not copied: it is already drawn, so nothing flashes
        }
        const shade = document.createElement('div');
        shade.className = 'ncs-leaf-shade';
        front.appendChild(shade);
        const back = document.createElement('div');
        back.className = 'ncs-leaf-back';
        leaf.appendChild(front); leaf.appendChild(back);
        slot.appendChild(leaf);
        return function play() {
            const dur = NCS.Settings.get('motion') === 'calm' ? 1500 : 950;
            setTimeout(() => leaf.remove(), dur + 500);
            if (!leaf.animate) { leaf.remove(); return Promise.resolve(); }
            const a = leaf.animate([
                { transform: 'perspective(2600px) rotateY(0deg)', opacity: 1 },
                { transform: 'perspective(2600px) rotateY(-95deg)', opacity: 1, offset: 0.55 },
                { transform: 'perspective(2600px) rotateY(-165deg)', opacity: 0 }
            ], { duration: dur, easing: 'cubic-bezier(.45,.05,.35,1)', fill: 'forwards' });
            if (shade.animate) shade.animate([{ opacity: 0 }, { opacity: 0.35, offset: 0.5 }, { opacity: 0.35 }], { duration: dur, fill: 'forwards' });
            return (a.finished || Promise.resolve()).catch(() => {}).then(() => leaf.remove());
        };
    }

    return { create, thumb, wait, scribble, turnLeaf };
})();
