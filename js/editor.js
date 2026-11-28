/**
 * NARBE Color Splash - Page Maker (the plan's authoring tool: make your own coloring pages).
 *
 *   1. Draw your own (pen, line, circle, box, eraser, undo), load a line drawing,
 *      or open a page from the library.
 *   2. The areas are found the same way the shipped library's are (js/regions.js):
 *      flood-filling between the lines and tracing each area into an SVG path.
 *   3. Click an area to name it and group it, and set its color, two more Paint
 *      choices, its colors in the two other palettes, and its high contrast part; or
 *      turn on Click to paint and paint areas straight from the color swatches.
 *      Change the Drawing goes back to the drawing; areas that stay the same keep
 *      their names and colors when the areas are found again.
 *   4. Steps are worked out automatically, largest areas first (5 to 8 presses
 *      for a simple page, up to 30 for a detailed one).
 *   5. Save to My Pages (this browser; it appears on the bookshelf at once) or
 *      Download Files (the page's JSON and SVGs, for adding to the shipped library).
 * It needs a mouse and keyboard; the game warns before opening it.
 */
(function () {
    'use strict';

    const R = NCS.Regions, C = NCS.Colors;
    const W = 1536, H = 1024;
    const OVERLAYS = ['sparkles', 'bubbles', 'snow', 'leaves', 'petals', 'stars', 'fireworks', 'confetti', 'hearts', 'rain', 'sunbeams', 'birds', 'none'];
    const SOUNDS = ['fanfare', 'waves', 'birds', 'bells', 'chimes', 'crickets', 'cheer', 'honk', 'party', 'rocket'];
    // What the chosen thing does at the finish (the game's moves, art-source/actors.json), and where it turns.
    // The whole thing moves (every area with that "Part of" name), never a piece of it.
    const MOVES = ['sway', 'rock', 'hop', 'bounce', 'float', 'drift', 'swim', 'scuttle', 'swing', 'flap', 'flutter', 'flicker', 'glow', 'shine', 'twinkle', 'spin', 'rumble', 'puff', 'breathe', 'lift', 'gush'];
    const PIVOTS = { sway: 'base', rock: 'base', hop: 'base', bounce: 'base', swing: 'top', flicker: 'base', rumble: 'base', puff: 'base', breathe: 'base', lift: 'base', gush: 'base' };
    const OLD_MOVES = { bob: 'float', wobble: 'rock', drive: 'rumble' };
    const START = ['#7EC8F2', '#8BD17C', '#FFD166', '#F78C6B', '#C792EA', '#4FC3F7', '#AED581', '#FFB74D', '#E57373', '#BA68C8', '#4DB6AC', '#F06292', '#A1887F', '#90A4AE', '#FFF176', '#81C784'];
    const $ = id => document.getElementById(id);

    const E = { source: null, result: null, regions: [], paths: [], ink: '', lib: null, selected: null, name: 'page' };

    // --- colors for a new page --------------------------------------------------------------------
    function around(hex, turn) { const [h, s, l] = C.hexToHsl(hex); return C.hslToHex(h + turn, Math.max(0.45, s), Math.min(0.75, Math.max(0.35, l))); }
    function sunset(hex) {
        const [h, s, l] = C.hexToHsl(hex);
        if (s < 0.12) return C.hslToHex(25, 0.35, Math.min(0.85, l));
        const warm = [10, 25, 40, 330, 345, 280];
        const target = warm.reduce((b, w) => Math.abs(((h - w + 540) % 360) - 180) < Math.abs(((h - b + 540) % 360) - 180) ? w : b, warm[0]);
        return C.hslToHex(target, 0.78, Math.min(0.72, Math.max(0.42, l)));
    }
    function neon(hex) {
        const [h, s, l] = C.hexToHsl(hex);
        if (s < 0.12) return l > 0.6 ? '#F5F5F5' : '#3A3A55';
        const set = [320, 190, 90, 55, 275, 25];
        const target = set.reduce((b, w) => Math.abs(((h - w + 540) % 360) - 180) < Math.abs(((h - b + 540) % 360) - 180) ? w : b, set[0]);
        return C.hslToHex(target, 1, 0.55);
    }

    function defaults(result) {
        let bg = 0;
        return result.regions.map((r, i) => {
            const color = START[i % START.length];
            const back = r.edge && bg++ < 3;
            const name = back ? 'background' + (bg > 1 ? ' ' + bg : '') : 'part ' + r.id;
            return {
                id: 'r' + r.id, n: r.id, label: name, object: name, group: back ? 'Background' : 'Picture', cvi: back ? 'Background' : 'Picture',
                color, suggest: [color, around(color, 120), around(color, 240)], pal: [sunset(color), neon(color)],
                area: r.area, share: +(r.area / (result.width * result.height)).toFixed(5), box: r.box, cx: r.cx, cy: r.cy, px: r.px, py: r.py, depth: r.depth, edge: r.edge
            };
        });
    }

    // --- loading a drawing --------------------------------------------------------------------------
    function loadImage(file) {
        const img = new Image();
        img.onload = function () {
            const c = document.createElement('canvas');
            c.width = W; c.height = H;
            const g = c.getContext('2d');
            g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
            const k = Math.min(W / img.width, H / img.height);
            const w = img.width * k, h = img.height * k;
            g.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
            E.pixels = g.getImageData(0, 0, W, H).data;
            E.baseCanvas = c;            // kept, so lines can be drawn on top of it (Change the Drawing)
            D.ops = [];
            E.result = null;
            E.source = 'image';
            E.lib = null;
            E.name = (file.name || 'page').replace(/\.[a-z]+$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'page';
            $('pm-title').value = E.name.replace(/-/g, ' ').replace(/\b\w/g, m => m.toUpperCase());
            $('pm-desc').value = '';
            detect();
            URL.revokeObjectURL(img.src);
        };
        img.onerror = () => status('That picture could not be read.');
        img.src = URL.createObjectURL(file);
    }

    function detect() {
        if (!E.pixels) return;
        status('Finding the areas…');
        const old = E.result && E.result.labels && E.regions.length ? { labels: E.result.labels, regions: E.regions } : null;
        setTimeout(function () {
            E.result = R.extract(E.pixels, W, H, { inkLevel: +$('pm-ink').value, closeGaps: +$('pm-gaps').value, minArea: +$('pm-min').value / 10000 });
            E.regions = defaults(E.result);
            const kept = old ? keepNames(old, E.result, E.regions) : 0;
            E.paths = R.regionPaths(E.result);
            E.ink = R.inkPath(E.result);
            $('pm-kind').value = E.regions.length <= 8 ? 'simple' : 'detailed';
            $('pm-detect').hidden = false;
            ready();
            status(E.regions.length + ' areas found' + (kept ? ' (' + kept + ' kept their names and colors)' : '') + '. Click one to name it and pick its colors, or turn on Click to paint.' + (E.result.regions[0] && E.result.regions[0].area / (W * H) > 0.65 ? ' One area is very big: a line may have a gap; try "Close small gaps" or Change the Drawing.' : ''));
        }, 30);
    }

    /** After the areas are found again, each new area that is mostly one old area takes its names and colors. */
    function keepNames(old, result, regions) {
        const counts = new Map(), nl = result.labels, ol = old.labels;
        for (let p = 0; p < nl.length; p++) {
            const a = nl[p], b = ol[p];
            if (a > 0 && b > 0) { const k = a * 65536 + b; counts.set(k, (counts.get(k) || 0) + 1); }
        }
        const best = new Map();
        counts.forEach((c, k) => { const a = Math.floor(k / 65536), b = k % 65536; if (!best.has(a) || best.get(a).c < c) best.set(a, { b, c }); });
        let kept = 0;
        regions.forEach(r => {
            const m = best.get(r.n), was = m && old.regions[m.b - 1];
            if (!was || m.c < r.area * 0.5) return;
            ['label', 'object', 'group', 'cvi', 'color'].forEach(k => { r[k] = was[k]; });
            r.suggest = was.suggest.slice(); r.pal = was.pal.slice();
            kept++;
        });
        return kept;
    }

    // --- drawing your own -------------------------------------------------------------------------
    // A blank page (or the loaded picture underneath) with a pen, straight lines, circles, boxes and
    // an eraser. The drawing is kept as a list of strokes, so Undo is exact and Change the Drawing
    // picks up where it left off. Find the Areas hands the pixels to the same area finder.
    const D = { ops: [], cur: null, tool: 'pen', size: 14, open: false };
    function drawCanvas() { return $('pm-draw-canvas'); }
    function paintOp(g, op) {
        const p = op.pts;
        g.save();
        g.lineCap = 'round'; g.lineJoin = 'round';
        g.strokeStyle = op.tool === 'eraser' ? '#ffffff' : '#111111';
        g.lineWidth = op.tool === 'eraser' ? op.size * 2.5 : op.size;
        g.beginPath();
        if (op.tool === 'pen' || op.tool === 'eraser') {
            g.moveTo(p[0][0], p[0][1]);
            if (p.length === 1) g.lineTo(p[0][0] + 0.5, p[0][1]);
            for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
            if (p.length > 1) g.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
        } else {
            const a = p[0], b = p[1] || p[0];
            if (op.tool === 'line') { g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
            else if (op.tool === 'circle') g.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(1, Math.abs(b[0] - a[0]) / 2), Math.max(1, Math.abs(b[1] - a[1]) / 2), 0, 0, Math.PI * 2);
            else g.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
        }
        g.stroke();
        g.restore();
    }
    function redraw() {
        const g = drawCanvas().getContext('2d');
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, W, H);
        if (E.baseCanvas) g.drawImage(E.baseCanvas, 0, 0);
        D.ops.forEach(op => paintOp(g, op));
        $('pm-undo').disabled = !D.ops.length;
    }
    function previewOp() {
        const g = $('pm-draw-preview').getContext('2d');
        g.clearRect(0, 0, W, H);
        if (D.cur) paintOp(g, D.cur);
    }
    function pagePoint(e) {
        const r = drawCanvas().getBoundingClientRect();
        if (!r.width || !r.height) return [0, 0];
        return [Math.max(0, Math.min(W, (e.clientX - r.left) / r.width * W)), Math.max(0, Math.min(H, (e.clientY - r.top) / r.height * H))];
    }
    function penDown(e) {
        if (e.button !== undefined && e.button > 0) return;
        e.preventDefault();
        const pad = $('pm-draw-preview');
        if (e.pointerId !== undefined && pad.setPointerCapture) { try { pad.setPointerCapture(e.pointerId); } catch (x) { /* not capturable */ } }
        D.cur = { tool: D.tool, size: D.size, pts: [pagePoint(e)] };
        previewOp();
    }
    function penMove(e) {
        if (!D.cur) return;
        const p = pagePoint(e), pts = D.cur.pts;
        if (D.cur.tool === 'pen' || D.cur.tool === 'eraser') {
            const last = pts[pts.length - 1];
            if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= 2) pts.push(p);
        } else pts[1] = p;
        previewOp();
    }
    function penUp() {
        const op = D.cur;
        if (!op) return;
        D.cur = null;
        previewOp();
        const a = op.pts[0], b = op.pts[op.pts.length - 1];
        if (op.tool !== 'pen' && op.tool !== 'eraser' && Math.hypot(b[0] - a[0], b[1] - a[1]) < 6) return;   // a click, not a shape
        D.ops.push(op);
        paintOp(drawCanvas().getContext('2d'), op);
        $('pm-undo').disabled = false;
    }
    function undo() { if (D.ops.length) { D.ops.pop(); redraw(); } }
    function pressed(sel, attr, value) { document.querySelectorAll(sel).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[attr] === String(value)))); }

    /** Open the drawing page: fresh (a new blank page) or to change the current drawing. */
    function openDraw(fresh) {
        if (fresh) {
            if (E.result && !confirm('Start a new drawing? The page you are working on is not saved unless you saved it.')) return;
            D.ops = []; E.baseCanvas = null; E.result = null; E.regions = []; E.paths = []; E.ink = ''; E.lib = null;
            E.source = 'drawing'; E.name = 'my-drawing';
            $('pm-title').value = 'My Drawing'; $('pm-desc').value = '';
        }
        D.open = true;
        ['pm-empty', 'pm-view', 'pm-tools', 'pm-detect', 'pm-paint', 'pm-side'].forEach(id => { $(id).hidden = true; });
        $('pm-draw').hidden = false;
        $('pm-save').disabled = true; $('pm-download').disabled = true;
        redraw();
        status(fresh ? 'Draw your picture. Close every shape, then press Find the Areas.' : 'Change the drawing, then press Find the Areas. Areas that stay the same keep their names and colors.');
    }
    function closeDraw() {
        D.open = false; D.cur = null;
        $('pm-draw').hidden = true;
        if (E.result) ready(); else { $('pm-empty').hidden = false; status(''); }
    }
    function finishDrawing() {
        if (!D.ops.length && !E.baseCanvas) { status('Draw something first.'); return; }
        E.pixels = drawCanvas().getContext('2d').getImageData(0, 0, W, H).data;
        D.open = false;
        $('pm-draw').hidden = true;
        detect();
    }

    // --- painting areas the colors you want -----------------------------------------------------------
    let brushColor = '#E53935';
    function swatches() {
        const list = [];
        C.RING.forEach(g => g.hues.forEach(h => list.push({ name: h.name, color: C.hueColor(h) })));
        $('pm-swatches').innerHTML = list.map(s => '<button class="pm-swatch" type="button" title="' + s.name + '" aria-label="' + s.name + '" data-color="' + s.color + '" style="background:' + s.color + '"></button>').join('');
        $('pm-swatches').querySelectorAll('.pm-swatch').forEach(b => b.addEventListener('click', () => setBrush(b.dataset.color)));
    }
    function setBrush(hex) {
        brushColor = hex.toUpperCase();
        $('pm-brushcolor').value = brushColor.toLowerCase();
        $('pm-paintmode').checked = true;
        document.querySelectorAll('.pm-swatch').forEach(b => b.classList.toggle('on', b.dataset.color.toUpperCase() === brushColor));
        status('Click to paint is on: click an area to make it ' + C.nameOf(brushColor) + '.');
    }
    /** An area painted by hand: its color, Paint choices and palette colors all follow from it. */
    function paintArea(n) {
        const r = E.regions[n - 1];
        if (!r) return;
        r.color = brushColor;
        r.suggest = [brushColor, around(brushColor, 120), around(brushColor, 240)];
        r.pal = [sunset(brushColor), neon(brushColor)];
        select(n);
    }
    function clickArea(n) { if ($('pm-paintmode').checked) paintArea(n); else select(n); }

    // --- opening a library page -----------------------------------------------------------------------
    function fillLibraryList() {
        NCS.Library._getText('library/library.json').then(JSON.parse).then(lib => Promise.all(lib.books.map(b =>
            NCS.Library._getText('library/books/' + b.id + '/book.json').then(JSON.parse).then(book => book.pages.forEach(p => {
                const o = document.createElement('option');
                o.value = b.id + '/' + p.id; o.textContent = b.title + ' — ' + p.title;
                $('pm-open').appendChild(o);
            })).catch(() => { })))).catch(() => { });
    }

    function openLibrary(value) {
        const [book, id] = value.split('/');
        const dir = 'library/books/' + book + '/pages/';
        NCS.Library._getText(dir + id + '.json').then(JSON.parse).then(page => Promise.all([
            NCS.Library._getText(dir + page.svg), NCS.Library._getText(dir + page.cviSvg), NCS.Library._getText(dir + page.thumb)
        ]).then(([svg, cviSvg, thumb]) => {
            E.source = 'library';
            E.pixels = null;
            E.baseCanvas = null;
            D.ops = [];
            E.lib = { page, svg, cviSvg, thumb, book };
            E.name = page.id;
            const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
            E.paths = page.regions.map(r => (doc.getElementById(r.id) || { getAttribute: () => '' }).getAttribute('d'));
            const ink = doc.querySelector('.cs-ink');
            E.ink = ink ? ink.getAttribute('d') : '';
            const cviName = new Map(page.cvi.map(c => [c.id, c.label]));
            E.regions = page.regions.map((r, i) => ({
                id: r.id, n: i + 1, label: r.label, object: r.object, group: r.group, cvi: cviName.get(r.cvi) || r.group,
                color: r.color, suggest: r.suggest.slice(), pal: r.paletteColors.slice(1, 3),
                area: Math.round(r.share * W * H), share: r.share, box: r.box, cx: r.cx, cy: r.cy, px: r.px, py: r.py, depth: r.depth, edge: r.edge
            }));
            E.result = rasterize();
            $('pm-title').value = page.title;
            $('pm-desc').value = page.description;
            $('pm-kind').value = page.kind;
            $('pm-overlay').value = page.finishAnimation;
            $('pm-sound').value = page.finishSound;
            $('pm-pal1').value = page.palettes[1] || 'Sunset';
            $('pm-pal2').value = page.palettes[2] || 'Neon';
            const a = (page.actors || [])[0];
            $('pm-detect').hidden = true;
            ready();
            if (a) { $('pm-actor').value = a.object; $('pm-move').value = OLD_MOVES[a.move] || a.move; }
            status('Opened ' + page.title + ' from ' + book + '. Change names and colors, then Download Files to replace it in the library.');
        })).catch(e => status('That page could not be opened: ' + e.message));
    }

    /** A library page has no picture to flood-fill, so draw its regions to get the area of each pixel. */
    function rasterize() {
        const c = document.createElement('canvas');
        c.width = W; c.height = H;
        const g = c.getContext('2d');
        E.regions.forEach((r, i) => {
            if (!E.paths[i] || typeof Path2D === 'undefined') return;
            g.fillStyle = 'rgb(' + (r.n & 255) + ',' + ((r.n >> 8) & 255) + ',7)';
            g.fill(new Path2D(E.paths[i]));
        });
        const d = g.getImageData(0, 0, W, H).data, labels = new Int32Array(W * H);
        for (let p = 0; p < W * H; p++) {
            const o = p * 4;
            if (d[o + 2] === 7 && d[o + 3] === 255) { const n = d[o] + (d[o + 1] << 8); if (n >= 1 && n <= E.regions.length) labels[p] = n; }
        }
        R.spread(labels, W, H);
        return { width: W, height: H, labels, ink: null, regions: E.regions.map(r => ({ id: r.n, area: r.area })) };
    }

    // --- the view ------------------------------------------------------------------------------------
    const NS = 'http://www.w3.org/2000/svg';
    function render() {
        const view = $('pm-view');
        const showCvi = $('pm-cvi').checked;
        let html = '<svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="' + NS + '">';
        if (showCvi) {
            const built = cviSections();
            html += built.map(c => '<path data-n="' + c.first + '" d="' + c.path + '" fill="' + C.cvi(c.color) + '"/>').join('');
            html += '<g fill="none" stroke="#FFD400" stroke-width="18">' + built.map(c => '<path d="' + c.path + '"/>').join('') + '</g>';
        } else {
            html += E.regions.map((r, i) => '<path data-n="' + r.n + '" d="' + (E.paths[i] || '') + '" fill="' + r.color + '"' + (E.selected === r.n ? ' class="sel"' : '') + '/>').join('');
            html += '<path class="ink" d="' + E.ink + '" fill="#111"/>';
            if (E.selected) {
                const i = E.selected - 1;
                html += '<path class="pm-sel" d="' + E.paths[i] + '" fill="none" stroke="#FFD400" stroke-width="12"/>';
            }
            if ($('pm-numbers').checked) {
                html += E.regions.map(r => {
                    const s = Math.max(16, Math.min(34, (r.depth || 20)));
                    return '<g class="num"><circle cx="' + r.px + '" cy="' + r.py + '" r="' + s + '"/><text x="' + r.px + '" y="' + (r.py + s * 0.38) + '" font-size="' + s + '">' + r.n + '</text></g>';
                }).join('');
            }
        }
        html += '</svg>';
        view.innerHTML = html;
        view.querySelectorAll('path[data-n]').forEach(p => p.addEventListener('click', () => clickArea(+p.dataset.n)));
        view.querySelectorAll('g.num').forEach((g, i) => g.addEventListener('click', () => clickArea(E.regions[i].n)));
        const steps = R.makeSteps(E.regions, $('pm-kind').value, C.nameOf);
        $('pm-stats').textContent = E.regions.length + ' areas · ' + steps.length + ' presses in Color mode · ' + new Set(E.regions.map(r => r.cvi)).size + ' high contrast parts';
        refreshLists();
    }

    function refreshLists() {
        const groups = [...new Set(E.regions.map(r => r.group))], cvis = [...new Set(E.regions.map(r => r.cvi))];
        $('pm-groups').innerHTML = groups.map(g => '<option value="' + esc(g) + '">').join('');
        $('pm-cvis').innerHTML = cvis.map(g => '<option value="' + esc(g) + '">').join('');
        const objs = [...new Set(E.regions.map(r => r.object))];
        const cur = $('pm-actor').value;
        $('pm-actor').innerHTML = '<option value="">Nothing</option>' + objs.map(o => '<option>' + esc(o) + '</option>').join('');
        if (objs.indexOf(cur) >= 0) $('pm-actor').value = cur;
    }
    function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

    function select(n) {
        E.selected = n;
        const r = E.regions[n - 1];
        $('pm-region').disabled = !r;
        if (!r) return;
        $('pm-rnum').textContent = n;
        const steps = R.makeSteps(E.regions, $('pm-kind').value, C.nameOf);
        const k = steps.findIndex(s => s.members.indexOf(r) >= 0);
        $('pm-rstep').textContent = '(press ' + (k + 1) + ' of ' + steps.length + ')';
        $('pm-label').value = r.label; $('pm-object').value = r.object; $('pm-group').value = r.group; $('pm-cvisec').value = r.cvi;
        $('pm-c0').value = r.color.toLowerCase(); $('pm-c1').value = r.suggest[1].toLowerCase(); $('pm-c2').value = r.suggest[2].toLowerCase();
        $('pm-p1').value = r.pal[0].toLowerCase(); $('pm-p2').value = r.pal[1].toLowerCase();
        render();
    }

    function readRegion() {
        const r = E.regions[E.selected - 1];
        if (!r) return;
        r.label = $('pm-label').value.trim().toLowerCase() || r.label;
        r.object = $('pm-object').value.trim().toLowerCase() || r.object;
        r.group = $('pm-group').value.trim() || r.group;
        r.cvi = $('pm-cvisec').value.trim() || r.cvi;
        r.color = $('pm-c0').value.toUpperCase();
        r.suggest = [r.color, $('pm-c1').value.toUpperCase(), $('pm-c2').value.toUpperCase()];
        r.pal = [$('pm-p1').value.toUpperCase(), $('pm-p2').value.toUpperCase()];
        render();
    }

    function sameForAll() {
        const r = E.regions[E.selected - 1];
        if (!r) return;
        let n = 0;
        E.regions.forEach(x => { if (x !== r && x.label === r.label) { x.color = r.color; x.suggest = r.suggest.slice(); x.pal = r.pal.slice(); x.group = r.group; x.cvi = r.cvi; n++; } });
        render();
        status(n ? n + ' more areas named "' + r.label + '" now match.' : 'No other areas are named "' + r.label + '".');
    }

    // --- building the page ----------------------------------------------------------------------------
    function cviSections() {
        const names = [...new Set(E.regions.map(r => r.cvi))];
        const index = new Map(names.map((n, i) => [n, i + 1]));
        const merged = R.mergedPaths(E.result, id => index.get(E.regions[id - 1].cvi) || 1);
        return names.map((name, i) => {
            const members = E.regions.filter(r => r.cvi === name);
            const byColor = new Map();
            members.forEach(r => byColor.set(r.color, (byColor.get(r.color) || 0) + r.area));
            const top = [...byColor.entries()].sort((a, b) => b[1] - a[1])[0][0];
            const big = members.filter(r => r.color === top).sort((a, b) => b.area - a.area)[0];
            let area = 0;
            for (let p = 0; p < W * H; p++) if (merged.labels[p] === i + 1) area++;
            return { label: name.toLowerCase(), members, big, area, path: merged.paths[i], first: members[0].n, color: big.color };
        }).sort((a, b) => b.area - a.area);
    }

    function svgDoc(w, h, body, cls) {
        return '<svg xmlns="http://www.w3.org/2000/svg" class="' + cls + '" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '">' + body + '</svg>\n';
    }

    /** The drawing's line width (twice the ink's area over its edge length); 10 when there is no ink to measure. */
    function lineWidth() {
        const ink = E.result && E.result.ink;
        if (!ink) return 10;
        let area = 0, edge = 0;
        for (let p = 0; p < W * H; p++) {
            if (!ink[p]) continue;
            area++;
            const x = p % W;
            if ((x > 0 && !ink[p - 1]) || (x < W - 1 && !ink[p + 1]) || (p >= W && !ink[p - W]) || (p < W * (H - 1) && !ink[p + W])) edge++;
        }
        return edge ? Math.max(4, Math.min(24, Math.round(2 * area / edge))) : 10;
    }

    function build(id, book) {
        const kind = $('pm-kind').value;
        const palettes = ['Classic', $('pm-pal1').value.trim() || 'Sunset', $('pm-pal2').value.trim() || 'Neon'];
        const steps = R.makeSteps(E.regions, kind, C.nameOf);
        steps.forEach((s, i) => s.members.forEach(r => { r.step = i + 1; }));
        const sections = cviSections();
        sections.forEach((c, i) => { c.id = 'c' + (i + 1); c.members.forEach(r => { r.cviId = c.id; }); });
        const actorObj = $('pm-actor').value;
        const actorRegions = E.regions.filter(r => r.object === actorObj);
        const move = $('pm-move').value;
        let actor = null;
        if (actorRegions.length && E.result && E.result.labels) {
            const geo = R.actorGeometry(E.result.labels, W, H, actorRegions.map(r => r.n), PIVOTS[move] || 'center', { close: 10, margin: lineWidth() + 2, line: lineWidth() });
            if (geo) actor = { object: actorObj, move, regions: actorRegions.map(r => r.id), pivot: geo.pivot, zone: geo.zone, own: geo.own, seams: geo.seams, under: geo.under.map(u => ({ r: 'r' + u.id, d: u.d })) };
        }
        const page = {
            id, book, kind, title: $('pm-title').value.trim() || 'My Page', description: $('pm-desc').value.trim() || ($('pm-title').value.trim() || 'My page') + '.',
            svg: id + '.svg', cviSvg: id + '-cvi.svg', thumb: id + '-thumb.svg', width: W, height: H,
            finishAnimation: $('pm-overlay').value, finishSound: $('pm-sound').value,
            actors: actor ? [actor] : [],
            palettes, steps: steps.length,
            stepLabels: R.stepLabels(steps, E.regions),
            regions: E.regions.map(r => ({ id: r.id, label: r.label, object: r.object, group: r.group, step: r.step, color: r.color, suggest: r.suggest, paletteColors: [r.color].concat(r.pal),
                cvi: r.cviId, share: r.share, cx: r.cx, cy: r.cy, px: r.px, py: r.py, depth: r.depth, box: r.box, edge: r.edge })),
            cvi: sections.map((c, i) => ({ id: c.id, label: c.label, step: i + 1, regions: c.members.map(r => r.id), color: c.big.color, suggest: c.big.suggest, paletteColors: [c.big.color].concat(c.big.pal), share: +(c.area / (W * H)).toFixed(5) }))
        };
        const fills = E.regions.map((r, i) => '<path id="' + r.id + '" d="' + E.paths[i] + '"/>').join('');
        const svg = E.lib ? E.lib.svg : svgDoc(W, H, '<g class="cs-fills" fill="#fff">' + fills + '</g><path class="cs-ink" fill="#111" d="' + E.ink + '"/>', 'cs-page');
        const cviSvg = svgDoc(W, H, '<g class="cs-fills" fill="#000">' + sections.map(c => '<path id="' + c.id + '" d="' + c.path + '"/>').join('') + '</g>' +
            '<g class="cs-cvi-lines" fill="none" stroke="#ffd400" stroke-width="18" stroke-linejoin="round">' + sections.map(c => '<path d="' + c.path + '"/>').join('') + '</g>', 'cs-page cs-cvi');
        let thumb;
        if (E.lib) thumb = E.lib.thumb;
        else {
            const small = R.shrink(E.result, 4), tp = R.regionPaths(small, { eps: 0.8 }), ti = R.inkPath(small, { eps: 0.3, minLoop: 2, passes: 1 });
            thumb = svgDoc(small.width, small.height, '<g class="cs-fills" fill="#fff">' + E.regions.map((r, i) => tp[i] ? '<path id="' + r.id + '" d="' + tp[i] + '"/>' : '').join('') + '</g><path class="cs-ink" fill="#111" d="' + ti + '"/>', 'cs-thumb');
        }
        return { page, svg, cviSvg, thumb };
    }

    function save() {
        const id = 'my-' + (E.name || 'page').slice(0, 30) + '-' + Date.now().toString(36);
        const out = build(id, 'my-pages');
        NCS.Library.custom.put({ id, created: Date.now(), page: out.page, svg: out.svg, cviSvg: out.cviSvg, thumb: out.thumb })
            .then(() => {
                const shelf = NCS.Settings.get('myPagesShelf').replace(/-/g, ' ');
                status('Saved to My Pages: ' + out.page.title + '. It is in the book "My Pages" on the ' + shelf + ' shelf (Settings > My Pages Shelf).');
                listMine();
            })
            .catch(e => status('Could not save: ' + (e && e.message)));
    }

    function download() {
        const id = E.lib ? E.lib.page.id : E.name;
        const out = build(id, E.lib ? E.lib.book : 'my-pages');
        const files = [[id + '.json', JSON.stringify(out.page), 'application/json'], [id + '.svg', out.svg, 'image/svg+xml'], [id + '-cvi.svg', out.cviSvg, 'image/svg+xml'], [id + '-thumb.svg', out.thumb, 'image/svg+xml']];
        files.forEach(([name, text, type], i) => setTimeout(() => {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([text], { type }));
            a.download = name;
            document.body.appendChild(a); a.click(); a.remove();
        }, i * 300));
        status('Downloading ' + files.length + ' files. Put them in library/books/<book>/pages/ and list the page in that book\'s book.json.');
    }

    function listMine() {
        NCS.Library.custom.all().then(list => {
            const ul = $('pm-list');
            ul.innerHTML = list.length ? '' : '<li>No pages yet.</li>';
            list.sort((a, b) => a.created - b.created).forEach(rec => {
                const li = document.createElement('li');
                li.textContent = rec.page.title + ' ';
                const del = document.createElement('button');
                del.className = 'pm-btn pm-small'; del.textContent = 'Delete';
                del.addEventListener('click', () => { if (confirm('Delete "' + rec.page.title + '" from My Pages? Its colors are erased too.')) NCS.Library.custom.remove(rec.id).then(listMine); });
                li.appendChild(del);
                ul.appendChild(li);
            });
        });
    }

    // --- wiring ---------------------------------------------------------------------------------------
    function ready() {
        $('pm-empty').hidden = true; $('pm-view').hidden = false; $('pm-tools').hidden = false; $('pm-side').hidden = false;
        $('pm-draw').hidden = true; $('pm-paint').hidden = false; D.open = false;
        $('pm-editdraw').hidden = !(E.source === 'drawing' || E.source === 'image');
        $('pm-save').disabled = false; $('pm-download').disabled = false;
        E.selected = null; $('pm-region').disabled = true; $('pm-rnum').textContent = '-'; $('pm-rstep').textContent = '';
        render();
    }
    function status(t) { $('pm-status').textContent = t; }

    function init() {
        $('pm-overlay').innerHTML = OVERLAYS.map(o => '<option>' + o + '</option>').join('');
        $('pm-sound').innerHTML = SOUNDS.map(o => '<option>' + o + '</option>').join('');
        $('pm-move').innerHTML = MOVES.map(o => '<option>' + o + '</option>').join('');
        $('pm-file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadImage(f); });
        $('pm-drawnew').addEventListener('click', () => openDraw(true));
        $('pm-drawstart').addEventListener('click', () => openDraw(true));
        $('pm-editdraw').addEventListener('click', () => openDraw(false));
        $('pm-drawdone').addEventListener('click', finishDrawing);
        $('pm-drawcancel').addEventListener('click', closeDraw);
        $('pm-undo').addEventListener('click', undo);
        $('pm-clear').addEventListener('click', () => { if (D.ops.length && confirm('Start the drawing over?')) { D.ops = []; E.baseCanvas = null; redraw(); } });
        document.querySelectorAll('.pm-tool').forEach(b => b.addEventListener('click', () => { D.tool = b.dataset.tool; pressed('.pm-tool', 'tool', D.tool); }));
        document.querySelectorAll('.pm-size').forEach(b => b.addEventListener('click', () => { D.size = +b.dataset.size; pressed('.pm-size', 'size', D.size); }));
        const pad = $('pm-draw-preview');
        pad.addEventListener('pointerdown', penDown);
        pad.addEventListener('pointermove', penMove);
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => pad.addEventListener(t, penUp));
        document.addEventListener('keydown', e => { if (D.open && (e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); undo(); } });
        swatches();
        $('pm-brushcolor').addEventListener('input', e => setBrush(e.target.value));
        $('pm-paintmode').addEventListener('change', e => { if (e.target.checked) setBrush(brushColor); else status('Click to paint is off: clicking an area selects it.'); });
        $('pm-open').addEventListener('change', e => { if (e.target.value) openLibrary(e.target.value); e.target.value = ''; });
        $('pm-redetect').addEventListener('click', detect);
        ['pm-numbers', 'pm-cvi', 'pm-kind'].forEach(id => $(id).addEventListener('change', render));
        ['pm-label', 'pm-object', 'pm-group', 'pm-cvisec', 'pm-c0', 'pm-c1', 'pm-c2', 'pm-p1', 'pm-p2'].forEach(id => $(id).addEventListener('change', readRegion));
        ['pm-pal1', 'pm-pal2'].forEach((id, i) => $(id).addEventListener('input', () => { $('pm-p' + (i + 1) + 'name').textContent = $(id).value || '-'; }));
        $('pm-same').addEventListener('click', sameForAll);
        $('pm-save').addEventListener('click', save);
        $('pm-download').addEventListener('click', download);
        $('pm-back').addEventListener('click', () => { location.href = 'index.html'; });
        fillLibraryList();
        listMine();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
    window.__pm = E;
    window.__pmDraw = D;
})();
