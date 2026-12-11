// Pandoc-style small caps in markdown cards: `[Harv. L. Rev.]{.smallcaps}`.
// Ghost's markdown renderer doesn't know this syntax and prints it literally, so
// turn it into <span class="smallcaps">…</span> in the browser. Must run before
// sidenotes(), which copies footnote content into the margin.
//
// By the time this runs, Ghost has already turned any *italics* / **bold** / links
// inside the brackets into elements, so the opening "[" and the closing
// "]{.smallcaps}" can sit in different text nodes with elements between them:
//     "[" <em>Harv. L. Rev.</em> "]{.smallcaps}"
// For each closing marker we therefore search backwards through the preceding
// text in the same paragraph for the nearest "[", and wrap everything in between.
// Code blocks are left alone.

const CLOSE = ']{.smallcaps}';

export default function smallcaps() {
    const root = document.querySelector('.gh-content');
    if (!root || !root.textContent.includes(CLOSE)) return;

    // Keep converting the first remaining closing marker until none are left.
    // (Each pass changes the DOM, so re-scan rather than reuse a node list.)
    for (let guard = 0; guard < 1000; guard++) {
        const close = findClosing(root);
        if (!close || !wrap(close.node, close.index)) break;
    }
}

function textNodes(scope) {
    const out = [];
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => (n.parentElement.closest('code, pre')
            ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    while (walker.nextNode()) out.push(walker.currentNode);
    return out;
}

function findClosing(root) {
    for (const node of textNodes(root)) {
        const index = node.nodeValue.indexOf(CLOSE);
        if (index !== -1 && !node.parentElement.closest('.smallcaps-skip')) return { node, index };
    }
    return null;
}

// The block the span may not reach outside of (a paragraph, list item, heading…).
function blockOf(node) {
    return node.parentElement.closest('p, li, h1, h2, h3, h4, h5, h6, td, th, dd, dt, blockquote, figcaption')
        || node.parentElement;
}

function wrap(closeNode, closeIndex) {
    const block = blockOf(closeNode);
    const nodes = textNodes(block);
    const at = nodes.indexOf(closeNode);

    // Search backwards (same node first, then earlier text in the block) for the
    // matching "[", skipping balanced pairs such as "[2024]" inside the span.
    let open = null;
    let depth = 0;
    for (let i = at; i >= 0 && !open; i--) {
        const text = i === at ? nodes[i].nodeValue.slice(0, closeIndex) : nodes[i].nodeValue;
        for (let j = text.length - 1; j >= 0; j--) {
            if (text[j] === ']') depth++;
            else if (text[j] === '[') {
                if (depth === 0) { open = { node: nodes[i], index: j }; break; }
                depth--;
            }
        }
    }
    if (!open) {
        // Stray marker with no "[": leave it visible but fence off just the marker
        // itself, so it isn't retried and any later span in the same text still is.
        const marker = closeNode.splitText(closeIndex);
        marker.splitText(CLOSE.length);
        const span = document.createElement('span');
        span.className = 'smallcaps-skip';
        marker.parentNode.insertBefore(span, marker);
        span.appendChild(marker);
        return true;
    }

    // Remove the closing marker first, so the opening offsets stay valid even
    // when both are in the same text node.
    closeNode.deleteData(closeIndex, CLOSE.length);

    const range = document.createRange();
    range.setStart(open.node, open.index + 1);
    range.setEnd(closeNode, closeIndex);
    const span = document.createElement('span');
    span.className = 'smallcaps';
    // extractContents splits any element the range only partly covers (e.g. an
    // <em> that starts before the "["), so the result is always well-formed.
    span.appendChild(range.extractContents());
    range.insertNode(span);
    open.node.deleteData(open.index, 1);
    return true;
}
