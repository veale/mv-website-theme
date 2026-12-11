// Footnotes from Ghost markdown cards (markdown-it-footnote) → margin notes.
//
// Layer 1 (no JS / print): Ghost's own numbered list at the end of each card.
// Layer 2 (narrow screens): tap / hover a marker → popover (bottom sheet on phones).
// Layer 3 (margins wide enough): every marker gets its own note in the page
//         margin, alternating right / left. A reused footnote ([^3] cited twice)
//         is placed again beside each use.
//
// Also, regardless of layer:
//   - Each markdown card numbers its footnotes from 1 and reuses the ids fn1, fn2…,
//     so two cards on one page collide. Footnote ids in the 2nd+ cards get a
//     "c2-"-style prefix. Displayed numbers are left as written, so "supra note 8"
//     cross-references stay true.
//   - Reused markers render as "[3:1]"; they are shown as "3" like the first use.
//
// Adapted from the lawnotes sidenotes (GCDC journal / CLP site).

const SCOPE = '.gh-content';
const REF_SELECTOR = 'sup.footnote-ref > a[href^="#"]';
const NOTE_WIDTH = 220;      // preferred note width (px)
const MIN_NOTE_WIDTH = 170;  // below this the margins are too tight → popovers instead
const MIN_GAP = 28;          // min distance between text column and note
const MAX_GAP = 56;          // max distance, so notes don't drift to the window edge
const EDGE = 16;             // min distance from the window edge
const STACK_GAP = 14;        // vertical gap between notes in one column
const FOLD_HEIGHT = 240;     // taller notes fold behind a "more" toggle
// Hues of the theme's rainbow (--rainbow-stops), cycled by note number.
const HUES = [25, 55, 95, 145, 200, 265, 320];

let root = null;
let notes = [];          // [{ref, li, num, repeat, hue, aside, side}]
let layer = null;
let active = false;
let resizeTimer = null;

export default function sidenotes() {
    root = document.querySelector(SCOPE);
    if (!root) return;
    notes = prepare(root);
    if (!notes.length) return;

    document.body.classList.add('has-footnotes');
    initPopover();
    bindClicks();
    update();

    if (typeof ResizeObserver !== 'undefined') {
        let t = null;
        new ResizeObserver(() => {
            clearTimeout(t);
            t = setTimeout(update, 60);
        }).observe(root);
    }
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(update, 80);
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(update);
    window.addEventListener('load', update);
}

/* ------------------------------------------------------------------ */
/* Preparation: pair markers with notes, de-duplicate ids, tidy markers */
/* ------------------------------------------------------------------ */

function prepare(scope) {
    const sections = Array.from(scope.querySelectorAll('section.footnotes'));
    if (!sections.length) return [];

    // Give every footnote section after the first its own id namespace.
    sections.forEach((section, k) => {
        section.dataset.footnoteSet = String(k + 1);
        if (k === 0) return;
        const prefix = `c${k + 1}-`;
        section.querySelectorAll('li.footnote-item[id]').forEach((li) => {
            li.id = prefix + li.id;
        });
        section.querySelectorAll('a.footnote-backref[href^="#"]').forEach((a) => {
            a.setAttribute('href', '#' + prefix + a.getAttribute('href').slice(1));
        });
    });

    const result = [];
    scope.querySelectorAll(REF_SELECTOR).forEach((ref) => {
        if (ref.closest('section.footnotes')) return;
        // A marker belongs to the first footnote section that follows it.
        const k = sections.findIndex(
            (s) => ref.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING
        );
        if (k < 0) return;
        const section = sections[k];
        const prefix = k === 0 ? '' : `c${k + 1}-`;
        const targetId = prefix + ref.getAttribute('href').slice(1);
        const li = section.querySelector(`li[id="${CSS.escape(targetId)}"]`);
        if (!li) return;

        if (prefix) {
            ref.setAttribute('href', '#' + targetId);
            if (ref.id) ref.id = prefix + ref.id;
        }

        // "[3]" / "[3:1]" → "3"
        const raw = (ref.textContent || '').trim();
        const m = raw.match(/^\[?(\d+)(?::(\d+))?\]?$/);
        const num = m ? m[1] : raw.replace(/[[\]]/g, '');
        const repeat = !!(m && m[2]);
        ref.textContent = num;
        ref.setAttribute('aria-label', `Note ${num}`);
        ref.classList.add('fn-marker');

        const hue = HUES[(parseInt(num, 10) - 1 + HUES.length * 100) % HUES.length] || HUES[0];
        ref.parentElement.style.setProperty('--sn-hue', hue);
        li.style.setProperty('--sn-hue', hue);

        result.push({ ref, li, num, repeat, hue });
    });
    return result;
}

function noteContent(li) {
    const clone = li.cloneNode(true);
    clone.querySelectorAll('.footnote-backref').forEach((a) => a.remove());
    clone.removeAttribute('id');
    clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    return clone;
}

/* ------------------------------------------------------------------ */
/* Layer 3: margin notes                                               */
/* ------------------------------------------------------------------ */

// The text column: first child sitting in the main grid column.
function textColumn() {
    const probe = Array.from(root.children).find(
        (el) => !el.matches('.kg-width-wide, .kg-width-full, section.footnotes, hr.footnotes-sep')
            && el.getBoundingClientRect().width > 0
    );
    const r = (probe || root).getBoundingClientRect();
    return { left: r.left + window.scrollX, right: r.right + window.scrollX };
}

function geometry() {
    const col = textColumn();
    const vw = document.documentElement.clientWidth;
    const slack = Math.min(col.left - window.scrollX, vw - (col.right - window.scrollX));
    const width = Math.min(NOTE_WIDTH, slack - MIN_GAP - EDGE);
    if (width < MIN_NOTE_WIDTH) return null;
    const gap = Math.max(MIN_GAP, Math.min(MAX_GAP, (slack - width) / 2));
    return {
        width,
        right: col.right + gap,
        left: col.left - gap - width,
    };
}

function update() {
    const geo = geometry();
    if (!geo) {
        teardown();
        return;
    }
    if (!active) build();
    layout(geo);
}

function build() {
    hidePopover();
    layer = document.createElement('div');
    layer.className = 'sidenote-layer';
    document.body.appendChild(layer);

    notes.forEach((n, i) => {
        const side = i % 2 === 0 ? 'right' : 'left';
        const aside = document.createElement('aside');
        aside.className = `sidenote sidenote--${side}` + (n.repeat ? ' sidenote--repeat' : '');
        aside.id = `sidenote-${i}`;
        aside.dataset.idx = String(i);
        aside.style.setProperty('--sn-hue', n.hue);

        const body = document.createElement('div');
        body.className = 'sidenote-body';
        const num = document.createElement('span');
        num.className = 'sidenote-number';
        num.textContent = n.num;
        body.appendChild(num);
        const content = noteContent(n.li);
        while (content.firstChild) body.appendChild(content.firstChild);
        aside.appendChild(body);

        aside.addEventListener('click', onAsideClick);
        aside.addEventListener('mouseenter', () => pair(i, true));
        aside.addEventListener('mouseleave', () => pair(i, false));
        n.ref.dataset.sidenoteIdx = String(i);

        layer.appendChild(aside);
        n.aside = aside;
        n.side = side;
    });

    notes.forEach((n) => {
        n.ref.addEventListener('mouseenter', onRefEnter);
        n.ref.addEventListener('mouseleave', onRefLeave);
    });

    document.body.classList.add('sidenotes-active');
    active = true;
    foldLongNotes();
}

function teardown() {
    if (!active) return;
    notes.forEach((n) => {
        n.ref.removeEventListener('mouseenter', onRefEnter);
        n.ref.removeEventListener('mouseleave', onRefLeave);
        n.ref.classList.remove('sn-hover');
        delete n.ref.dataset.sidenoteIdx;
        n.aside = null;
    });
    if (layer) layer.remove();
    layer = null;
    root.style.paddingBottom = '';
    document.body.classList.remove('sidenotes-active');
    active = false;
}

function foldLongNotes() {
    notes.forEach((n) => {
        const aside = n.aside;
        if (aside.offsetHeight <= FOLD_HEIGHT) return;
        aside.classList.add('sidenote--folded');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sidenote-expand';
        btn.textContent = 'more';
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('aria-controls', aside.id);
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const expanded = aside.classList.toggle('sidenote--expanded');
            btn.textContent = expanded ? 'less' : 'more';
            btn.setAttribute('aria-expanded', String(expanded));
            update();
        });
        aside.appendChild(btn);
    });
}

function layout(geo) {
    // Wide / full-width cards span the margins: notes must jump past them.
    const obstacles = Array.from(root.querySelectorAll(':scope > .kg-width-wide, :scope > .kg-width-full'))
        .map((el) => {
            const r = el.getBoundingClientRect();
            return { top: r.top + window.scrollY, bottom: r.bottom + window.scrollY };
        })
        .sort((a, b) => a.top - b.top);

    const lastBottom = { left: -Infinity, right: -Infinity };
    let maxBottom = 0;

    notes.forEach((n) => {
        const aside = n.aside;
        aside.style.width = geo.width + 'px';
        aside.style.left = (n.side === 'right' ? geo.right : geo.left) + 'px';
        const h = aside.offsetHeight;

        const markerTop = n.ref.getBoundingClientRect().top + window.scrollY;
        let top = Math.max(markerTop - 4, lastBottom[n.side] + STACK_GAP);
        obstacles.forEach((ob) => {
            if (top < ob.bottom && top + h > ob.top) top = ob.bottom + STACK_GAP;
        });

        aside.style.top = top + 'px';
        lastBottom[n.side] = top + h;
        maxBottom = Math.max(maxBottom, top + h);
    });

    // If the last notes run past the end of the text, grow the content area so
    // they don't collide with the post footer.
    const currentPad = parseFloat(root.style.paddingBottom) || 0;
    const contentBottom = root.getBoundingClientRect().bottom + window.scrollY - currentPad;
    const needed = Math.max(0, Math.ceil(maxBottom - contentBottom + STACK_GAP));
    if (Math.abs(needed - currentPad) > 1) root.style.paddingBottom = needed ? needed + 'px' : '';
}

function pair(i, on) {
    const n = notes[i];
    if (!n) return;
    n.ref.classList.toggle('sn-hover', on);
    if (n.aside) n.aside.classList.toggle('sn-hover', on);
}
function onRefEnter(e) { pair(+e.currentTarget.dataset.sidenoteIdx, true); }
function onRefLeave(e) { pair(+e.currentTarget.dataset.sidenoteIdx, false); }

function flashAside(aside) {
    const r = aside.getBoundingClientRect();
    if (r.top < 8 || r.bottom > window.innerHeight - 8) {
        window.scrollTo({ top: Math.max(0, window.scrollY + r.top - 96), behavior: 'smooth' });
    }
    aside.classList.add('sidenote--flash');
    setTimeout(() => aside.classList.remove('sidenote--flash'), 900);
}

// Clicking a note takes the reader back to its marker (but real links still work).
function onAsideClick(e) {
    const link = e.target.closest('a[href]');
    if (link && !link.getAttribute('href').startsWith('#')) return;
    if (link) e.preventDefault();
    const n = notes[+e.currentTarget.dataset.idx];
    if (!n) return;
    const r = n.ref.getBoundingClientRect();
    if (r.top < 8 || r.bottom > window.innerHeight - 8) {
        window.scrollTo({ top: Math.max(0, window.scrollY + r.top - 120), behavior: 'smooth' });
    }
    n.ref.classList.add('sn-flash');
    setTimeout(() => n.ref.classList.remove('sn-flash'), 900);
}

/* ------------------------------------------------------------------ */
/* Layer 2: popover                                                    */
/* ------------------------------------------------------------------ */

let popover = null;
let popRef = null;
let pinned = false;
let hideTimer = null;
const canHover = window.matchMedia('(hover: hover) and (pointer: fine)');

function initPopover() {
    popover = document.createElement('div');
    popover.id = 'fn-popover';
    popover.className = 'fn-popover';
    popover.setAttribute('role', 'tooltip');
    popover.setAttribute('aria-hidden', 'true');
    document.body.appendChild(popover);

    notes.forEach((n) => {
        n.ref.addEventListener('mouseenter', () => {
            if (active || !canHover.matches) return;
            clearTimeout(hideTimer);
            if (!pinned) showPopover(n);
        });
        n.ref.addEventListener('mouseleave', () => {
            if (!pinned) scheduleHide();
        });
    });
    popover.addEventListener('mouseenter', () => clearTimeout(hideTimer));
    popover.addEventListener('mouseleave', () => { if (!pinned) scheduleHide(); });

    document.addEventListener('click', (e) => {
        if (!pinned) return;
        if (popover.contains(e.target) && !e.target.closest('.fn-popover-close')) return;
        if (popRef && popRef.contains(e.target)) return;
        hidePopover();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && popRef) {
            const ref = popRef;
            hidePopover();
            ref.focus();
        }
    });
    const reposition = () => { if (popRef) positionPopover(popRef); };
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, { passive: true });
}

function showPopover(n, pin = false) {
    pinned = pin;
    popover.innerHTML = '';
    popover.style.setProperty('--sn-hue', n.hue);

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'fn-popover-close';
    close.setAttribute('aria-label', 'Close note');
    close.textContent = '×';
    popover.appendChild(close);

    const num = document.createElement('span');
    num.className = 'sidenote-number';
    num.textContent = n.num;
    popover.appendChild(num);
    const content = noteContent(n.li);
    while (content.firstChild) popover.appendChild(content.firstChild);

    if (popRef && popRef !== n.ref) popRef.removeAttribute('aria-describedby');
    popRef = n.ref;
    popRef.setAttribute('aria-describedby', popover.id);
    popover.classList.add('fn-popover--visible');
    popover.setAttribute('aria-hidden', 'false');
    positionPopover(n.ref);
}

function positionPopover(ref) {
    if (window.matchMedia('(max-width: 600px)').matches) {
        popover.style.left = popover.style.top = '';
        return; // CSS docks it to the bottom of the screen
    }
    popover.style.left = '0px';
    popover.style.top = '0px';
    const r = ref.getBoundingClientRect();
    const p = popover.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    let left = Math.min(Math.max(8, r.left - 24), vw - p.width - 8);
    let top = r.bottom + 10;
    if (top + p.height + 8 > vh && r.top - p.height - 10 > 8) top = r.top - p.height - 10;
    popover.style.left = left + window.scrollX + 'px';
    popover.style.top = top + window.scrollY + 'px';
}

function hidePopover() {
    if (!popover) return;
    popover.classList.remove('fn-popover--visible');
    popover.setAttribute('aria-hidden', 'true');
    if (popRef) popRef.removeAttribute('aria-describedby');
    popRef = null;
    pinned = false;
}

function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { if (!pinned) hidePopover(); }, 200);
}

/* ------------------------------------------------------------------ */
/* Marker clicks (both layers)                                         */
/* ------------------------------------------------------------------ */

function bindClicks() {
    root.addEventListener('click', (e) => {
        const ref = e.target.closest(REF_SELECTOR);
        if (!ref || ref.closest('section.footnotes')) return;
        const n = notes.find((x) => x.ref === ref);
        if (!n) return; // unpaired marker: let the browser jump as normal
        e.preventDefault();
        if (active && n.aside) {
            flashAside(n.aside);
        } else if (popRef === ref && pinned) {
            hidePopover();
        } else {
            clearTimeout(hideTimer);
            showPopover(n, true);
        }
    });
}
