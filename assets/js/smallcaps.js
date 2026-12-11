// Pandoc-style small caps in markdown cards: `[Harv. L. Rev.]{.smallcaps}`.
// Ghost's markdown renderer doesn't know this syntax and prints it literally, so
// turn it into <span class="smallcaps">…</span> in the browser. Must run before
// sidenotes(), which copies footnote content into the margin.
//
// Only handles spans whose text has no other formatting inside (no *italics* within
// the brackets), and leaves code blocks alone.

const PATTERN = /\[([^[\]]+)\]\{\.smallcaps\}/g;

export default function smallcaps() {
    const root = document.querySelector('.gh-content');
    if (!root || !root.textContent.includes(']{.smallcaps}')) return;

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) =>
            node.nodeValue.includes(']{.smallcaps}') && !node.parentElement.closest('code, pre')
                ? NodeFilter.FILTER_ACCEPT
                : NodeFilter.FILTER_REJECT,
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);

    nodes.forEach((node) => {
        const text = node.nodeValue;
        const frag = document.createDocumentFragment();
        let last = 0;
        text.replace(PATTERN, (match, inner, offset) => {
            frag.appendChild(document.createTextNode(text.slice(last, offset)));
            const span = document.createElement('span');
            span.className = 'smallcaps';
            span.textContent = inner;
            frag.appendChild(span);
            last = offset + match.length;
            return match;
        });
        frag.appendChild(document.createTextNode(text.slice(last)));
        node.replaceWith(frag);
    });
}
