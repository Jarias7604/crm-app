// =============================================================================
// i18nAutoBridge.ts — React-19-Safe In-Place ES <-> EN UI Translator Bridge
// -----------------------------------------------------------------------------
// Unlike Chrome's Google Translate (which wraps text in <font> nodes and causes
// React `NotFoundError: removeChild` crashes), this engine:
//   - NEVER inserts, removes, moves, or wraps any DOM element
//   - ONLY updates `Text.nodeValue` and UI attributes (`placeholder`, `title`, `aria-label`)
//   - Stores every original Spanish string in WeakMaps for 100% lossless ES restoration
//   - Strictly skips <script>, <style>, <code>, <pre>, <svg>, [contenteditable], [data-i18n-ignore]
//   - Disconnects cleanly (0ms overhead) whenever active language is Spanish ('es')
// =============================================================================
import { translateSpanishUiPhrase } from '../locales/uiGlossaryEn';

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'NOSCRIPT', 'SVG']);
const SKIP_TEXT_INSIDE_TAGS = new Set(['TEXTAREA']);
const ATTRS_TO_TRANSLATE = ['placeholder', 'title', 'aria-label'] as const;

const originalTextNodes = new WeakMap<Text, string>();
const translatedTextNodes = new Set<WeakRef<Text>>();
const originalAttrs = new WeakMap<Element, Record<string, string>>();
const translatedElements = new Set<WeakRef<Element>>();

let observer: MutationObserver | null = null;
let isInternalMutation = false;

function shouldSkipElement(el: Element | null): boolean {
    let cur: Element | null = el;
    while (cur) {
        if (SKIP_TAGS.has(cur.tagName)) return true;
        if (cur.hasAttribute('data-i18n-ignore') || cur.getAttribute('contenteditable') === 'true') {
            return true;
        }
        cur = cur.parentElement;
    }
    return false;
}

function applyToTextNode(node: Text) {
    if (!node.parentElement || shouldSkipElement(node.parentElement)) return;
    if (SKIP_TEXT_INSIDE_TAGS.has(node.parentElement.tagName)) return;
    const current = node.nodeValue || '';
    if (!current.trim()) return;

    const orig = originalTextNodes.get(node);
    const source = orig !== undefined ? orig : current;
    const translated = translateSpanishUiPhrase(source);
    if (translated !== source) {
        if (orig === undefined) {
            originalTextNodes.set(node, source);
            if (typeof WeakRef !== 'undefined') translatedTextNodes.add(new WeakRef(node));
        }
        if (node.nodeValue !== translated) {
            isInternalMutation = true;
            try {
                node.nodeValue = translated;
            } finally {
                isInternalMutation = false;
            }
        }
    }
}

function applyToElementAttrs(el: Element) {
    if (shouldSkipElement(el)) return;
    for (const attr of ATTRS_TO_TRANSLATE) {
        const val = el.getAttribute(attr);
        if (!val || !val.trim()) continue;
        const map = originalAttrs.get(el) || {};
        const source = map[attr] !== undefined ? map[attr] : val;
        const translated = translateSpanishUiPhrase(source);
        if (translated !== source) {
            if (map[attr] === undefined) {
                map[attr] = source;
                originalAttrs.set(el, map);
                if (typeof WeakRef !== 'undefined') translatedElements.add(new WeakRef(el));
            }
            if (val !== translated) {
                isInternalMutation = true;
                try {
                    el.setAttribute(attr, translated);
                } finally {
                    isInternalMutation = false;
                }
            }
        }
    }
}

function walkSubtree(root: Node) {
    if (root.nodeType === 3) {
        applyToTextNode(root as Text);
        return;
    }
    if (root.nodeType !== 1 && root.nodeType !== 11) return;

    if (root.nodeType === 1) {
        const el = root as Element;
        if (shouldSkipElement(el)) return;
        applyToElementAttrs(el);
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let curr: Node | null = walker.nextNode();
    while (curr) {
        if (curr.nodeType === 3) {
            applyToTextNode(curr as Text);
        } else if (curr.nodeType === 1) {
            applyToElementAttrs(curr as Element);
        }
        curr = walker.nextNode();
    }
}

export function restoreSpanishDom() {
    if (observer) {
        observer.disconnect();
        observer = null;
    }
    isInternalMutation = true;
    try {
        for (const ref of translatedTextNodes) {
            const node = ref.deref();
            if (node && node.isConnected) {
                const orig = originalTextNodes.get(node);
                if (orig !== undefined && node.nodeValue !== orig) {
                    node.nodeValue = orig;
                }
            }
            translatedTextNodes.delete(ref);
        }
        for (const ref of translatedElements) {
            const el = ref.deref();
            if (el && el.isConnected) {
                const map = originalAttrs.get(el);
                if (map) {
                    for (const [attr, origVal] of Object.entries(map)) {
                        if (el.getAttribute(attr) !== origVal) {
                            el.setAttribute(attr, origVal);
                        }
                    }
                }
            }
            translatedElements.delete(ref);
        }
    } finally {
        isInternalMutation = false;
    }
}

export function syncI18nAutoBridge(language: string, root: HTMLElement | null = typeof document !== 'undefined' ? document.body : null) {
    if (typeof document === 'undefined' || !root) return;

    const isEn = String(language || 'es').toLowerCase().startsWith('en');
    if (!isEn) {
        restoreSpanishDom();
        return;
    }

    // Translate existing mounted DOM in place
    walkSubtree(root);

    if (observer) {
        observer.disconnect();
    }

    observer = new MutationObserver((mutations) => {
        if (isInternalMutation) return;
        for (const m of mutations) {
            if (m.type === 'characterData' && m.target.nodeType === 3) {
                const textNode = m.target as Text;
                // React updated this text node to new content; refresh its source value and re-translate
                const freshVal = textNode.nodeValue || '';
                const translated = translateSpanishUiPhrase(freshVal);
                if (translated !== freshVal) {
                    originalTextNodes.set(textNode, freshVal);
                    if (typeof WeakRef !== 'undefined') translatedTextNodes.add(new WeakRef(textNode));
                    isInternalMutation = true;
                    try {
                        textNode.nodeValue = translated;
                    } finally {
                        isInternalMutation = false;
                    }
                }
            } else if (m.type === 'childList') {
                for (const added of Array.from(m.addedNodes)) {
                    walkSubtree(added);
                }
            } else if (m.type === 'attributes' && m.target.nodeType === 1) {
                applyToElementAttrs(m.target as Element);
            }
        }
    });

    observer.observe(root, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: [...ATTRS_TO_TRANSLATE],
    });
}
