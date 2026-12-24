import { DICT } from '../core/dictionary.js';

/** Elements whose text is shown or kept as written */
const VERBATIM_TAGS = new Set([
  'pre',
  'code',
  'template',
]);

/**
 * @param {string | null} text
 * @returns {boolean}
 */
export function hasTokens(text) {
  return !!text && text.includes(DICT.TEXT_NODE_OPEN_TOKEN) && text.includes(DICT.TEXT_NODE_CLOSE_TOKEN);
}

/**
 * Remember which text with {{tokens}} belongs to the page itself. Collected before components render, so the same
 * characters in rendered data are never taken for a binding.
 * @param {Node} root
 * @param {Map<Node, string>} [texts]
 * @returns {Map<Node, string>}
 */
export function collectAuthoredText(root, texts = new Map()) {
  for (let node of root.childNodes) {
    if (node.nodeType === 3 && hasTokens(node.textContent)) {
      texts.set(node, node.textContent);
    }
    collectAuthoredText(node, texts);
  }
  return texts;
}

/**
 * @param {string} text
 * @param {any} owner
 * @returns {string}
 */
function resolveTokens(text, owner) {
  return text.replace(/\{\{([^}]+)\}\}/g, (match, prop) => {
    let val = owner.localCtx.has(prop) ? owner.localCtx.read(prop) : undefined;
    // Fallback to own class properties (mirrors initPropFallback logic):
    if (val === undefined || val === null) {
      if (Object.hasOwn(owner, prop) && owner[prop] !== undefined) {
        val = owner[prop];
      } else if (typeof owner[prop] === 'function') {
        val = owner[prop]();
      }
    }
    return val !== undefined && val !== null ? String(val) : '';
  });
}

/**
 * Fill the tokens that no component has processed, with values of the closest component around them.
 * @param {Map<Node, string>} texts
 */
export function resolveAuthoredText(texts) {
  for (let [node, text] of texts) {
    if (node.textContent !== text || node.parentElement?.hasAttribute(DICT.TEXT_NODE_SKIP_ATTR)) continue;
    let owner = node.parentElement;
    while (owner && !owner.localName.includes('-') && !VERBATIM_TAGS.has(owner.localName)) {
      owner = owner.parentElement;
    }
    if (/** @type {any} */ (owner)?.localCtx) {
      node.textContent = resolveTokens(text, owner);
    }
  }
}
