/**
 * NARBE Color Splash - turn black line art into colorable regions.
 *
 * This is the plan's "line art with automatic regions" step. It runs in Node
 * (tools/build-pages.cjs, for the shipped library) and in the browser (the
 * Page Maker, for anyone's own pages), so it is plain JavaScript with no
 * DOM and no dependencies.
 *
 *   extract(rgba, width, height, options) -> {
 *       width, height,
 *       labels: Int32Array      every pixel's region (1..n); the lines are split
 *                               between the regions on each side, so the fills
 *                               tile the whole picture and go under the ink
 *       regions: [{ id, area, box, cx, cy, px, py, edge }]
 *                               area = visible (white) pixels; px,py = the point
 *                               deepest inside the region (for numbers and splashes)
 *       ink: Uint8Array         1 where the line art is
 *   }
 *   regionPaths(result, options)  -> ['M..Z', ...]  one SVG path per region (index = id - 1)
 *   inkPath(result, options)      -> 'M..Z'          the line art as one filled path
 *   mergedPaths(result, groupOf, options) -> paths for groups of regions (the CVI pages)
 *
 * The game never runs this while coloring: the regions are saved as SVG paths,
 * and coloring only changes a path's fill.
 */
(function (root) {
    'use strict';

    const DEFAULTS = {
        inkLevel: 150,      // luminance below this is a line
        closeGaps: 2,       // grow the lines this many pixels before finding areas (closes small breaks)
        minArea: 0.00035,   // areas smaller than this share of the picture join their neighbour
        maxRegions: 400
    };

    // --- finding the areas -----------------------------------------------------------

    function inkMask(rgba, w, h, level) {
        const ink = new Uint8Array(w * h);
        for (let i = 0, o = 0; i < w * h; i++, o += 4) {
            const a = rgba[o + 3] / 255;
            // Transparent pixels count as white paper.
            const lum = (0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]) * a + 255 * (1 - a);
            ink[i] = lum < level ? 1 : 0;
        }
        return ink;
    }

    /** Grow a mask by r pixels (a square brush, done as two 1-D passes). */
    function dilate(mask, w, h, r) {
        if (r <= 0) return mask.slice();
        const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
        for (let y = 0; y < h; y++) {
            let run = -1e9;
            for (let x = 0; x < w; x++) { if (mask[y * w + x]) run = x; if (x - run <= r) tmp[y * w + x] = 1; }
            run = 1e9;
            for (let x = w - 1; x >= 0; x--) { if (mask[y * w + x]) run = x; if (run - x <= r) tmp[y * w + x] = 1; }
        }
        for (let x = 0; x < w; x++) {
            let run = -1e9;
            for (let y = 0; y < h; y++) { if (tmp[y * w + x]) run = y; if (y - run <= r) out[y * w + x] = 1; }
            run = 1e9;
            for (let y = h - 1; y >= 0; y--) { if (tmp[y * w + x]) run = y; if (run - y <= r) out[y * w + x] = 1; }
        }
        return out;
    }

    /** Label the 4-connected areas that are not blocked. Returns { labels, count, areas }. */
    function label(blocked, w, h) {
        const labels = new Int32Array(w * h), stack = new Int32Array(w * h);
        const areas = [0];
        let count = 0;
        for (let start = 0; start < w * h; start++) {
            if (blocked[start] || labels[start]) continue;
            count++;
            let top = 0, area = 0;
            stack[top++] = start;
            labels[start] = count;
            while (top) {
                const p = stack[--top], x = p % w;
                area++;
                if (x > 0 && !blocked[p - 1] && !labels[p - 1]) { labels[p - 1] = count; stack[top++] = p - 1; }
                if (x < w - 1 && !blocked[p + 1] && !labels[p + 1]) { labels[p + 1] = count; stack[top++] = p + 1; }
                if (p >= w && !blocked[p - w] && !labels[p - w]) { labels[p - w] = count; stack[top++] = p - w; }
                if (p < w * (h - 1) && !blocked[p + w] && !labels[p + w]) { labels[p + w] = count; stack[top++] = p + w; }
            }
            areas.push(area);
        }
        return { labels, count, areas };
    }

    /** Give every unlabeled pixel (the lines, and dropped specks) to the nearest region. */
    function spread(labels, w, h) {
        let queue = new Int32Array(w * h), next = new Int32Array(w * h), n = 0;
        for (let p = 0; p < w * h; p++) {
            if (!labels[p]) continue;
            const x = p % w;
            if ((x > 0 && !labels[p - 1]) || (x < w - 1 && !labels[p + 1]) || (p >= w && !labels[p - w]) || (p < w * (h - 1) && !labels[p + w])) queue[n++] = p;
        }
        while (n) {
            let m = 0;
            for (let i = 0; i < n; i++) {
                const p = queue[i], L = labels[p], x = p % w;
                if (x > 0 && !labels[p - 1]) { labels[p - 1] = L; next[m++] = p - 1; }
                if (x < w - 1 && !labels[p + 1]) { labels[p + 1] = L; next[m++] = p + 1; }
                if (p >= w && !labels[p - w]) { labels[p - w] = L; next[m++] = p - w; }
                if (p < w * (h - 1) && !labels[p + w]) { labels[p + w] = L; next[m++] = p + w; }
            }
            const t = queue; queue = next; next = t; n = m;
        }
        // A picture that was all ink has nothing to spread from.
        for (let p = 0; p < w * h; p++) if (!labels[p]) labels[p] = 1;
    }

    /** Distance (in pixels, chamfer 3-4) from each pixel to the nearest pixel outside its own core. */
    function depth(core, w, h) {
        const d = new Float32Array(w * h), BIG = 1e9;
        for (let p = 0; p < w * h; p++) d[p] = core[p] ? BIG : 0;
        const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : d[y * w + x];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const p = y * w + x;
            if (!d[p]) continue;
            const L = core[p];
            const same = (xx, yy) => xx >= 0 && yy >= 0 && xx < w && yy < h && core[yy * w + xx] === L;
            let v = d[p];
            v = Math.min(v, (same(x - 1, y) ? at(x - 1, y) : 0) + 3, (same(x, y - 1) ? at(x, y - 1) : 0) + 3,
                (same(x - 1, y - 1) ? at(x - 1, y - 1) : 0) + 4, (same(x + 1, y - 1) ? at(x + 1, y - 1) : 0) + 4);
            d[p] = v;
        }
        for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
            const p = y * w + x;
            if (!d[p]) continue;
            const L = core[p];
            const same = (xx, yy) => xx >= 0 && yy >= 0 && xx < w && yy < h && core[yy * w + xx] === L;
            let v = d[p];
            v = Math.min(v, (same(x + 1, y) ? at(x + 1, y) : 0) + 3, (same(x, y + 1) ? at(x, y + 1) : 0) + 3,
                (same(x + 1, y + 1) ? at(x + 1, y + 1) : 0) + 4, (same(x - 1, y + 1) ? at(x - 1, y + 1) : 0) + 4);
            d[p] = v;
        }
        return d;
    }

    function extract(rgba, w, h, options) {
        const o = Object.assign({}, DEFAULTS, options || {});
        const ink = inkMask(rgba, w, h, o.inkLevel);
        const blocked = dilate(ink, w, h, o.closeGaps);
        const found = label(blocked, w, h);
        // Keep the areas big enough to color, biggest first, and renumber them 1..n.
        const minArea = Math.max(24, Math.round(o.minArea * w * h));
        const keep = [];
        for (let L = 1; L <= found.count; L++) if (found.areas[L] >= minArea) keep.push(L);
        keep.sort((a, b) => found.areas[b] - found.areas[a]);
        keep.length = Math.min(keep.length, o.maxRegions);
        const remap = new Int32Array(found.count + 1);
        keep.forEach((L, i) => { remap[L] = i + 1; });
        const core = new Int32Array(w * h);
        for (let p = 0; p < w * h; p++) core[p] = remap[found.labels[p]];
        const labels = core.slice();
        spread(labels, w, h);

        // Region facts, from the visible core.
        const n = keep.length;
        const regions = [];
        for (let i = 0; i < n; i++) regions.push({ id: i + 1, area: 0, box: [w, h, 0, 0], sx: 0, sy: 0, px: 0, py: 0, best: -1, edge: false });
        const d = depth(core, w, h);
        for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
            const L = core[p];
            if (!L) continue;
            const r = regions[L - 1];
            r.area++; r.sx += x; r.sy += y;
            if (x < r.box[0]) r.box[0] = x; if (y < r.box[1]) r.box[1] = y;
            if (x > r.box[2]) r.box[2] = x; if (y > r.box[3]) r.box[3] = y;
            if (x === 0 || y === 0 || x === w - 1 || y === h - 1) r.edge = true;
            if (d[p] > r.best) { r.best = d[p]; r.px = x; r.py = y; }
        }
        regions.forEach(r => {
            r.cx = Math.round(r.sx / Math.max(1, r.area)); r.cy = Math.round(r.sy / Math.max(1, r.area));
            r.depth = Math.round(r.best / 3);
            delete r.sx; delete r.sy; delete r.best;
        });
        return { width: w, height: h, labels, ink, regions };
    }

    // --- tracing outlines ---------------------------------------------------------------

    /**
     * Trace the outline loops of every label in `labels` along pixel edges.
     * Each loop keeps its label on the right (outer loops clockwise on screen,
     * holes the other way), so a nonzero fill gives back exactly the pixels.
     * Returns a Map: label -> array of loops, each loop a flat [x0,y0,x1,y1,...].
     */
    function traceAll(labels, w, h, only) {
        const W1 = w + 1;
        const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];   // right, down, left, up
        const edges = new Map();       // label -> Map(vertex -> [dir, dir])
        function add(L, vx, vy, dir) {
            let m = edges.get(L);
            if (!m) { m = new Map(); edges.set(L, m); }
            const v = vy * W1 + vx, list = m.get(v);
            if (list) list.push(dir); else m.set(v, [dir]);
        }
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const L = labels[y * w + x];
            if (only && !only(L)) continue;
            if (y === 0 || labels[(y - 1) * w + x] !== L) add(L, x, y, 0);                 // top: right
            if (x === w - 1 || labels[y * w + x + 1] !== L) add(L, x + 1, y, 1);           // right side: down
            if (y === h - 1 || labels[(y + 1) * w + x] !== L) add(L, x + 1, y + 1, 2);     // bottom: left
            if (x === 0 || labels[y * w + x - 1] !== L) add(L, x, y + 1, 3);               // left side: up
        }
        const out = new Map();
        edges.forEach(function (m, L) {
            const loops = [];
            m.forEach(function (list, v0) {
                while (list.length) {
                    let dir = list.pop();
                    let vx = v0 % W1, vy = (v0 - vx) / W1;
                    const pts = [vx, vy];
                    let guard = 0;
                    // Every vertex has as many edges in as out, so a walk can only end where it began.
                    for (;;) {
                        vx += DX[dir]; vy += DY[dir];
                        const v = vy * W1 + vx;
                        if (v === v0) break;
                        const next = m.get(v);
                        if (!next || !next.length) break;
                        // Prefer turning right (hugging the region), then straight, then left.
                        const prefs = [(dir + 1) & 3, dir, (dir + 3) & 3];
                        let pick = -1;
                        for (const want of prefs) { const k = next.indexOf(want); if (k >= 0) { pick = k; break; } }
                        if (pick < 0) pick = 0;
                        const nd = next.splice(pick, 1)[0];
                        if (nd !== dir) pts.push(vx, vy);
                        dir = nd;
                        if (++guard > 4 * (w + 1) * (h + 1)) break;
                    }
                    if (pts.length >= 6) loops.push(pts);
                }
            });
            out.set(L, loops);
        });
        return out;
    }

    /** Douglas-Peucker on a closed loop. */
    function simplify(pts, eps) {
        const n = pts.length / 2;
        if (n <= 4) return pts.slice();
        // Split the loop at its two most distant corners so both halves are open polylines.
        let far = 0, best = -1;
        for (let i = 1; i < n; i++) {
            const dx = pts[i * 2] - pts[0], dy = pts[i * 2 + 1] - pts[1], dd = dx * dx + dy * dy;
            if (dd > best) { best = dd; far = i; }
        }
        const keep = new Uint8Array(n + 1);
        keep[0] = keep[far] = keep[n] = 1;
        const P = i => (i % n) * 2;
        const stack = [[0, far], [far, n]];
        const e2 = eps * eps;
        while (stack.length) {
            const [a, b] = stack.pop();
            if (b - a < 2) continue;
            const ax = pts[P(a)], ay = pts[P(a) + 1], bx = pts[P(b)], by = pts[P(b) + 1];
            const vx = bx - ax, vy = by - ay, len2 = vx * vx + vy * vy;
            let worst = -1, at = -1;
            for (let i = a + 1; i < b; i++) {
                const px = pts[P(i)] - ax, py = pts[P(i) + 1] - ay;
                let dd;
                if (len2 === 0) dd = px * px + py * py;
                else { const c = px * vy - py * vx; dd = c * c / len2; }
                if (dd > worst) { worst = dd; at = i; }
            }
            if (worst > e2) { keep[at] = 1; stack.push([a, at], [at, b]); }
        }
        const out = [];
        for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i * 2], pts[i * 2 + 1]);
        return out;
    }

    /**
     * Take the pixel staircase out of a traced loop: resample it about once a
     * pixel, then average each point with its neighbours (weights 1 2 3 2 1),
     * `passes` times. Curves come out round and need far fewer points.
     */
    function presmooth(pts, passes) {
        const n0 = pts.length / 2;
        if (n0 < 3 || !passes) return pts;
        const xs = [], ys = [];
        for (let i = 0; i < n0; i++) {
            const ax = pts[i * 2], ay = pts[i * 2 + 1], bx = pts[((i + 1) % n0) * 2], by = pts[((i + 1) % n0) * 2 + 1];
            const len = Math.abs(bx - ax) + Math.abs(by - ay), k = Math.max(1, Math.round(len));
            for (let j = 0; j < k; j++) { xs.push(ax + (bx - ax) * j / k); ys.push(ay + (by - ay) * j / k); }
        }
        let X = xs, Y = ys;
        const n = X.length;
        if (n < 8) return pts;
        for (let p = 0; p < passes; p++) {
            const nx = new Array(n), ny = new Array(n);
            for (let i = 0; i < n; i++) {
                const a = (i - 2 + n) % n, b = (i - 1 + n) % n, c = (i + 1) % n, d = (i + 2) % n;
                nx[i] = (X[a] + 2 * X[b] + 3 * X[i] + 2 * X[c] + X[d]) / 9;
                ny[i] = (Y[a] + 2 * Y[b] + 3 * Y[i] + 2 * Y[c] + Y[d]) / 9;
            }
            X = nx; Y = ny;
        }
        const out = new Array(n * 2);
        for (let i = 0; i < n; i++) { out[i * 2] = X[i]; out[i * 2 + 1] = Y[i]; }
        return out;
    }

    function num(v, places) {
        const k = Math.pow(10, places || 0);
        return String(Math.round(v * k) / k);
    }

    /** A loop as straight segments. */
    function polyD(pts, scale, places) {
        let d = 'M' + num(pts[0] * scale, places) + ' ' + num(pts[1] * scale, places);
        for (let i = 2; i < pts.length; i += 2) d += 'L' + num(pts[i] * scale, places) + ' ' + num(pts[i + 1] * scale, places);
        return d + 'Z';
    }

    /** A loop as a smooth curve: corners become the control points of quadratic curves through the midpoints. */
    function smoothD(pts, scale, places) {
        const n = pts.length / 2;
        if (n < 3) return polyD(pts, scale, places);
        const mx = i => (pts[(i % n) * 2] + pts[((i + 1) % n) * 2]) / 2 * scale;
        const my = i => (pts[(i % n) * 2 + 1] + pts[((i + 1) % n) * 2 + 1]) / 2 * scale;
        let d = 'M' + num(mx(n - 1), places) + ' ' + num(my(n - 1), places);
        for (let i = 0; i < n; i++) {
            d += 'Q' + num(pts[i * 2] * scale, places) + ' ' + num(pts[i * 2 + 1] * scale, places) + ' ' + num(mx(i), places) + ' ' + num(my(i), places);
        }
        return d + 'Z';
    }

    function loopArea(pts) {
        let a = 0;
        for (let i = 0, n = pts.length; i < n; i += 2) {
            const j = (i + 2) % n;
            a += pts[i] * pts[j + 1] - pts[j] * pts[i + 1];
        }
        return a / 2;
    }

    /** One SVG path per region. Their edges sit under the ink, so a lightly smoothed polyline is plenty. */
    function regionPaths(result, options) {
        const o = Object.assign({ eps: 1.5, scale: 1, places: 0, passes: 1 }, options || {});
        const loops = traceAll(result.labels, result.width, result.height);
        return result.regions.map(function (r) {
            return (loops.get(r.id) || []).map(function (loop) {
                return polyD(simplify(presmooth(loop, o.passes), o.eps), o.scale, o.places);
            }).join('');
        });
    }

    /** The line art itself as one filled path (holes cut out by winding), smoothed so curves stay round. */
    function inkPath(result, options) {
        const o = Object.assign({ eps: 0.55, scale: 1, places: 1, minLoop: 6, passes: 2 }, options || {});
        const w = result.width, h = result.height;
        const lab = new Int32Array(w * h);
        for (let p = 0; p < w * h; p++) lab[p] = result.ink[p] ? 1 : 2;
        const loops = traceAll(lab, w, h, L => L === 1).get(1) || [];
        let d = '';
        loops.forEach(function (loop) {
            if (Math.abs(loopArea(loop)) < o.minLoop) return;
            d += polyD(simplify(presmooth(loop, o.passes), o.eps), o.scale, o.places);
        });
        return d;
    }

    /**
     * Paths for groups of regions merged together (the CVI version of a page has
     * 4 to 6 big sections). groupOf(regionId) -> group number 1..k, or 0 to fold
     * the region into whichever group surrounds it. Returns { paths: [k paths], labels }.
     */
    function mergedPaths(result, groupOf, options) {
        const o = Object.assign({ eps: 1.5, scale: 1, places: 0, passes: 4 }, options || {});
        const w = result.width, h = result.height;
        const map = new Int32Array(result.regions.length + 1);
        let k = 0;
        result.regions.forEach(r => { map[r.id] = groupOf(r.id) || 0; k = Math.max(k, map[r.id]); });
        const merged = new Int32Array(w * h);
        for (let p = 0; p < w * h; p++) merged[p] = map[result.labels[p]];
        spread(merged, w, h);
        const loops = traceAll(merged, w, h);
        const paths = [];
        for (let g = 1; g <= k; g++) {
            paths.push((loops.get(g) || []).filter(l => Math.abs(loopArea(l)) > 30)
                .map(l => polyD(simplify(presmooth(l, o.passes), o.eps), o.scale, o.places)).join(''));
        }
        return { paths, labels: merged };
    }

    // --- page building helpers (shared by tools/build-library.cjs and the Page Maker) -------------

    /**
     * Group regions into steps, largest first: simple pages at most 8, detailed at most 30.
     * One thing, one press: the parts of a thing that share a color are colored together (the
     * gift box's sides and lid, a sunflower's petals, six patches of the same water), and so are
     * look-alike things of the same color (apple 1, apple 2...). Only then, if there are still
     * too many, the smallest step folds into the same thing, else the same group, else the next
     * smallest. regions: [{ area (or share), label, object, group, color }] -> [{ members, area }]
     * colorKey(hex) says when two colors count as the same (the game passes the spoken color name,
     * so a fox's slightly different oranges are one press); without it, the exact color.
     */
    function makeSteps(regions, kind, colorKey) {
        const max = kind === 'simple' ? 8 : 30;
        const byKey = new Map();
        regions.forEach(r => {
            const key = baseName(r.object) + '|' + (colorKey ? colorKey(r.color) : String(r.color || '').toUpperCase());
            if (!byKey.has(key)) byKey.set(key, { members: [], area: 0, key, object: baseName(r.object), group: r.group });
            const s = byKey.get(key);
            s.members.push(r);
            s.area += r.area !== undefined ? r.area : (r.share || 0);
        });
        const steps = [...byKey.values()];
        while (steps.length > max) {
            steps.sort((a, b) => b.area - a.area);
            const small = steps.pop();
            const into = steps.find(s => s.object === small.object) || steps.find(s => s.group === small.group) || steps[steps.length - 1];
            into.members.push(...small.members);
            into.area += small.area;
        }
        steps.sort((a, b) => b.area - a.area);
        return steps;
    }

    // --- naming a step ("The gift box is red!", "The petals are yellow!") ---------------------------------
    const MASS = /^(water|sky|sand|grass|snow|ground|background|wall|floor|road|frosting|sea|smoke|steam|ice|cheese|dough|hay|mud|fur|fire|light|space|rain|ocean|lake|river|dirt|soil|wood|track|path|foam|lava|lemonade|night sky|sunlit water|bread|candy|cotton candy|ice cream|sauce|jam|glass)$/;
    const SAME = /^(fish|sheep|deer|moose|glasses|scissors|pants|clothes)$/;
    const POSITION = /^(left|right|upper|lower|top|bottom|middle|front|back|far|near|inner|outer|rear|first|second|third|fourth|fifth|big|small|large|little|tall|short|hind|fore|main|other|distant|foreground)$/;
    const PREP = / (of|on|in|inside|behind|beneath|under|below|above|between|through|beside|near|at|around|over|along|across) .*$/;
    function baseName(o) { return String(o || '').replace(/\s+\d+$/, '').trim(); }
    function pluralize(phrase) {
        const words = String(phrase).trim().split(/\s+/), w = words[words.length - 1];
        let p;
        if (MASS.test(phrase) || MASS.test(w) || SAME.test(w) || /[^su]s$/.test(w) || /(feet|teeth|mice|children|people)$/.test(w)) p = w;
        else if (w === 'foot') p = 'feet';
        else if (w === 'tooth') p = 'teeth';
        else if (w === 'mouse') p = 'mice';
        else if (w === 'child') p = 'children';
        else if (w === 'person') p = 'people';
        else if (/(leaf|loaf|shelf|half|wolf|calf)$/.test(w)) p = w.slice(0, -1) + 'ves';
        else if (/(knife|life)$/.test(w)) p = w.slice(0, -2) + 'ves';
        else if (/[^aeiou]y$/.test(w)) p = w.slice(0, -1) + 'ies';
        else if (/(s|x|z|ch|sh)$/.test(w)) p = w + 'es';
        else p = w + 's';
        words[words.length - 1] = p;
        return words.join(' ');
    }
    function pluralCompound(phrase) { return String(phrase).split(' and ').map(pluralize).join(' and '); }
    function joinNames(names) { return names.length < 2 ? names[0] || '' : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]; }
    /**
     * The noun of a part's label: "upper right petal" -> "petal", "fox tail tip" -> "tail tip",
     * "rib of the tall cactus" -> "rib", "water behind splash" -> "water", "stem and leaves" stays.
     */
    function headNoun(label, object) {
        let l = String(label).trim().toLowerCase();
        const ob = baseName(object).toLowerCase();
        if (ob && l.indexOf(ob + "'s ") === 0) l = l.slice(ob.length + 3);
        else if (ob && l.indexOf(ob + ' ') === 0) l = l.slice(ob.length + 1);
        return l.split(' and ').map(part => {
            const words = part.replace(PREP, '').trim().split(/\s+/);
            while (words.length > 1 && POSITION.test(words[0])) words.shift();
            return words.join(' ');
        }).join(' and ');
    }
    /**
     * What to call a step: the thing itself when the step is all of it or most of it ("gift box",
     * "fox"); look-alike things in the plural ("apples", "mesas"); otherwise its parts ("petals",
     * "deer legs", "stems and leaves", "barn front and side"). Pieces of one part stay one part
     * (a whale's belly cut in two by a flipper is still "belly"). all = every region on the page.
     */
    function stepLabel(members, all) {
        const areaOf = rs => rs.reduce((s, r) => s + (r.area !== undefined ? r.area : (r.share || 0)), 0);
        const objs = [...new Set(members.map(r => r.object))];
        const own = o => all.filter(r => r.object === o);
        const mostly = o => { const parts = own(o), mine = members.filter(r => r.object === o); return mine.length === parts.length || (mine.length > 1 && areaOf(mine) >= 0.6 * areaOf(parts)); };
        const bases = [...new Set(objs.map(baseName))];
        if (bases.length === 1 && bases[0] && objs.every(mostly)) return objs.length > 1 ? pluralize(bases[0]) : bases[0];
        if (members.length === 1) return members[0].label;
        const single = objs.length === 1 ? baseName(objs[0]) : null, low = single ? single.toLowerCase() : null;
        let stripped = false;
        const heads = new Map();                       // head noun -> the different parts it names
        members.forEach(r => {
            const h = headNoun(r.label, r.object), l = String(r.label).toLowerCase(), b = baseName(r.object).toLowerCase();
            if (b && (l.indexOf(b + ' ') === 0 || l.indexOf(b + "'s ") === 0)) stripped = true;
            if (!heads.has(h)) heads.set(h, new Set());
            heads.get(h).add(r.object + '|' + r.label.replace(PREP, ''));
        });
        const keys = [...heads.keys()];
        if (single && keys.every(h => h === low || low.endsWith(' ' + h))) return single;   // pieces of the thing itself
        let out;
        if (keys.length > 1 && !keys.some(k => / and /.test(k)) && keys.map(k => k.split(' ').pop()).every((x, i, a) => x === a[0])) {
            out = pluralize(keys[0].split(' ').pop());                                       // "hind leg" + "front leg" -> "legs"
        } else {
            const names = keys.map(h => heads.get(h).size > 1 ? pluralCompound(h) : h);
            if (names.length > 4) return bases.length === 1 ? (objs.length > 1 ? pluralize(bases[0]) : bases[0]) + ' parts' : joinNames(names.slice(0, 2));
            out = joinNames(names);
        }
        if (single && stripped && out.toLowerCase().indexOf(low) < 0) out = single + ' ' + out;   // "barn front and side"
        return out;
    }
    /** The words every label shares, in order: "upper right wing" + "upper left wing" -> "upper wing". */
    function commonWords(labels) {
        const lists = labels.map(l => String(l).toLowerCase().replace(PREP, '').split(/\s+/));
        return lists[0].filter(w => lists.every(x => x.indexOf(w) >= 0)).join(' ');
    }
    /** Every step's name; two steps that would sound the same are told apart by the words their parts share. */
    function stepLabels(steps, all) {
        const labels = steps.map(s => stepLabel(s.members, all));
        const groups = new Map();
        labels.forEach((l, i) => { if (!groups.has(l)) groups.set(l, []); groups.get(l).push(i); });
        groups.forEach(idx => {
            if (idx.length < 2) return;
            const tries = idx.map(i => {
                const ls = [...new Set(steps[i].members.map(r => r.label))];
                const parts = new Set(steps[i].members.map(r => r.object + '|' + r.label.toLowerCase().replace(PREP, '')));
                const c = ls.length === 1 ? ls[0] : commonWords(ls);
                return c && parts.size > 1 ? pluralize(c) : c;          // pieces of one part stay one part

            });
            if (tries.every(Boolean) && new Set(tries).size === tries.length) idx.forEach((i, k) => { labels[i] = tries[k]; });
        });
        return labels;
    }

    /** Downsample labels and ink by k for a thumbnail (each block takes its most common region). */
    function shrink(result, k) {
        const w = result.width, h = result.height, W = Math.floor(w / k), H = Math.floor(h / k);
        const labels = new Int32Array(W * H), ink = new Uint8Array(W * H);
        const count = new Map();
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            count.clear();
            let inks = 0;
            for (let yy = 0; yy < k; yy++) for (let xx = 0; xx < k; xx++) {
                const p = (y * k + yy) * w + x * k + xx, L = result.labels[p];
                count.set(L, (count.get(L) || 0) + 1);
                inks += result.ink ? result.ink[p] : 0;
            }
            let best = 0, bestN = -1;
            count.forEach((n, L) => { if (n > bestN) { bestN = n; best = L; } });
            labels[y * W + x] = best;
            ink[y * W + x] = inks >= Math.ceil(k * k * 0.3) ? 1 : 0;
        }
        return { width: W, height: H, labels, ink, regions: result.regions };
    }

    /**
     * A thing that moves at the finish: where it turns, and what shows in the space it leaves.
     *   labels   the page's region label per pixel (numbers, every pixel labeled)
     *   ids      the labels of the thing's regions
     *   pivot    'base' (bottom middle, where it stands), 'top' (where it hangs), 'center',
     *            'left' / 'right' (a flag's pole side), or an array of labels it is attached to
     *            (it turns where it touches them: a tail on a body)
     * options: close (px: pieces this far apart still move together, so the lines between them, like a
     * balloon's ropes, move too), margin (a line's width round the thing), line (the page's line width).
     * Returns { pivot: [x, y], box, zone, own, under: [{ id, d }], seams }. own = the outline of the lines
     * that move with it (its own outline: half a line round it); zone = where it is hidden
     * (the thing, the gaps it closes and a line's width round it): its lines go with it. under =
     * patches over the zone, one per region round the thing: each part of the gap is filled by the
     * region nearest it (a gift's gap is wall above the floor line and floor below it). seams = the
     * lines between those patches, to draw back over them.
     */
    function actorGeometry(labels, w, h, ids, pivot, options) {
        const o = Object.assign({ margin: 10, eps: 1.5, close: 10, line: 10 }, options || {});
        const mine = new Set(ids), A = new Uint8Array(w * h);
        let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
        for (let p = 0; p < w * h; p++) {
            if (!mine.has(labels[p])) continue;
            A[p] = 1; n++;
            const x = p % w, y = (p - x) / w;
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        if (!n) return null;
        const band = Math.max(2, Math.round(Math.max(x1 - x0, y1 - y0) * 0.04));
        function mean(test, axis) {
            let s = 0, c = 0;
            for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (A[y * w + x] && test(x, y)) { s += axis === 'x' ? x : y; c++; }
            return c ? s / c : null;
        }
        let pv = null;
        if (Array.isArray(pivot) && pivot.length) {
            const at = new Set(pivot);
            let sx = 0, sy = 0, c = 0;
            for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
                const p = y * w + x;
                if (!A[p]) continue;
                if ((x > 0 && at.has(labels[p - 1])) || (x < w - 1 && at.has(labels[p + 1])) || (y > 0 && at.has(labels[p - w])) || (y < h - 1 && at.has(labels[p + w]))) { sx += x; sy += y; c++; }
            }
            if (c) pv = [sx / c, sy / c];
        }
        if (!pv) {
            if (pivot === 'top') pv = [mean((x, y) => y <= y0 + band, 'x'), y0];
            else if (pivot === 'left') pv = [x0, mean((x) => x <= x0 + band, 'y')];
            else if (pivot === 'right') pv = [x1, mean((x) => x >= x1 - band, 'y')];
            else if (pivot === 'center') pv = [(x0 + x1) / 2, (y0 + y1) / 2];
            else pv = [mean((x, y) => y >= y1 - band, 'x'), y1 + 1];
        }
        // What moves: the thing with small gaps between its pieces closed, and a line's width round it.
        let solid = A;
        if (o.close > 0) {
            const grown = dilate(A, w, h, o.close), outside = new Uint8Array(w * h);
            for (let p = 0; p < w * h; p++) outside[p] = grown[p] ? 0 : 1;
            const shrunk = dilate(outside, w, h, o.close);
            solid = new Uint8Array(w * h);
            for (let p = 0; p < w * h; p++) solid[p] = A[p] || !shrunk[p] ? 1 : 0;
        }
        const zone = dilate(solid, w, h, o.margin), U = new Int32Array(w * h);
        // The gap. Row by row, each stretch of the thing takes what is either side of it (half and half
        // if they differ), so a floor line carries on straight behind a gift; anything left (rows with
        // nothing beside them) takes the nearest region. Round it, every pixel keeps its own region.
        for (let p = 0; p < w * h; p++) if (zone[p] && !A[p]) U[p] = labels[p];
        for (let y = y0; y <= y1; y++) {
            let x = x0;
            while (x <= x1) {
                if (!A[y * w + x]) { x++; continue; }
                const xa = x;
                while (x <= x1 && A[y * w + x]) x++;
                const xb = x - 1, Ll = xa > 0 ? labels[y * w + xa - 1] : 0, Lr = xb < w - 1 ? labels[y * w + xb + 1] : 0;
                if (!Ll && !Lr) continue;
                const mid = (xa + xb) / 2;
                for (let xx = xa; xx <= xb; xx++) U[y * w + xx] = Ll && Lr ? (xx <= mid ? Ll : Lr) : (Ll || Lr);
            }
        }
        let queue = [], next;
        for (let p = 0; p < w * h; p++) {
            if (!U[p] || !zone[p]) continue;
            const x = p % w;
            if ((x > 0 && A[p - 1] && !U[p - 1]) || (x < w - 1 && A[p + 1] && !U[p + 1]) || (p >= w && A[p - w] && !U[p - w]) || (p < w * (h - 1) && A[p + w] && !U[p + w])) queue.push(p);
        }
        while (queue.length) {
            next = [];
            for (const p of queue) {
                const x = p % w, L = U[p];
                const ns = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p < w * (h - 1) ? p + w : -1];
                for (const q of ns) if (q >= 0 && A[q] && !U[q]) { U[q] = L; next.push(q); }
            }
            queue = next;
        }
        const order = [], index = new Map(), K = new Int32Array(w * h);
        for (let p = 0; p < w * h; p++) {
            const L = U[p];
            if (!L) continue;
            if (!index.has(L)) { index.set(L, order.length + 1); order.push(L); }
            K[p] = index.get(L);
        }
        const paths = regionPaths({ width: w, height: h, labels: K, regions: order.map((L, i) => ({ id: i + 1 })) }, { eps: o.eps });
        const Z = new Int32Array(w * h);
        for (let p = 0; p < w * h; p++) Z[p] = zone[p] ? 1 : 0;
        // Seams: the lines between those patches (the floor line behind the gift, and any other line
        // the hidden zone covered), drawn back at the page's own line width.
        // Only real lines: boundaries round the thing (lines the zone hid), and, inside it, a change from one
        // row to the next (a line coming in from the side). Never the thing's own edge, never the halfway
        // split of a row (that is a guess, not a line).
        const edge = new Uint8Array(w * h);
        for (let p = 0; p < w * h; p++) {
            if (!K[p]) continue;
            const x = p % w, q = p + 1, v = p + w;
            if (x < w - 1 && K[q] && K[q] !== K[p] && !A[p] && !A[q]) edge[p] = 1;
            if (p < w * (h - 1) && K[v] && K[v] !== K[p] && A[p] === A[v]) edge[p] = 1;
        }
        const seam = dilate(edge, w, h, Math.max(1, Math.round(o.line / 2) - 1)), S = new Int32Array(w * h);
        let any = false;
        for (let p = 0; p < w * h; p++) if (seam[p] && zone[p]) { S[p] = 1; any = true; }
        return {
            pivot: [Math.round(pv[0]), Math.round(pv[1])], box: [x0, y0, x1 + 1, y1 + 1],
            zone: regionPaths({ width: w, height: h, labels: Z, regions: [{ id: 1 }] }, { eps: o.eps })[0],
            own: (function () {                 // its own outline only (what moves with it), half a line round it
                const m = dilate(solid, w, h, Math.ceil(o.line / 2) + 1), O = new Int32Array(w * h);
                for (let p = 0; p < w * h; p++) O[p] = m[p] ? 1 : 0;
                return regionPaths({ width: w, height: h, labels: O, regions: [{ id: 1 }] }, { eps: o.eps })[0];
            })(),
            under: order.map((L, i) => ({ id: L, d: paths[i] })).filter(u => u.d),
            seams: any ? regionPaths({ width: w, height: h, labels: S, regions: [{ id: 1 }] }, { eps: 0.8 })[0] : ''
        };
    }

    /** The region that most surrounds a set of regions (shown where a moving thing was). */
    function behind(result, ids) {
        const w = result.width, h = result.height, mine = new Set(ids), around = new Map();
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const p = y * w + x;
            if (!mine.has(result.labels[p])) continue;
            const ns = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
            for (const q of ns) if (q >= 0 && !mine.has(result.labels[q])) around.set(result.labels[q], (around.get(result.labels[q]) || 0) + 1);
        }
        let best = null, n = -1;
        around.forEach((c, id) => { if (c > n) { n = c; best = id; } });
        return best;
    }

    const api = { DEFAULTS, extract, regionPaths, inkPath, mergedPaths, traceAll, simplify, presmooth, inkMask, dilate, spread, makeSteps, stepLabel, stepLabels, commonWords, pluralize, baseName, headNoun, shrink, behind, actorGeometry };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else { root.NCS = root.NCS || {}; root.NCS.Regions = api; }
})(typeof window !== 'undefined' ? window : globalThis);
