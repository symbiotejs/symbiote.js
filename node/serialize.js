import { DICT } from '../core/dictionary.js';
import { hasTokens } from './authoredText.js';

/** Elements whose text is code: browsers do not decode entities in it */
const RAW_TEXT_TAGS = new Set([
  'script',
  'style',
]);

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

/**
 * @typedef {Object} SerializeOptions
 * @property {string} [nonce] CSP nonce for inline style tags
 * @property {Map<Node, string>} [authoredText] Text with {{tokens}} from the page itself, see authoredText.js
 */

/**
 * @typedef {Object} Scope
 * @property {any} owner Closest rendered component
 * @property {Set<Function>} emittedStyles Constructors with rootStyles already written in this styling root
 * @property {boolean} isPreformatted Inside <pre> or <code>, where custom elements are a part of the shown sample
 * @property {boolean} isTemplate
 */

/**
 * Extract CSS text from a stylesheet (works with both CSSStyleSheet and SSR polyfill).
 * @param {CSSStyleSheet | {cssText: string}} sheet
 * @returns {string}
 */
function extractCSS(sheet) {
  if ('cssText' in sheet && typeof sheet.cssText === 'string') {
    return sheet.cssText;
  }
  let text = '';
  try {
    // @ts-ignore
    for (let rule of sheet.cssRules) {
      text += rule.cssText + '\n';
    }
  } catch {
    // Security restrictions on some stylesheets
  }
  return text;
}

/**
 * Escape HTML special characters in text content.
 * @param {string} text
 * @returns {string}
 */
export function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Escape a value for an attribute in double quotes.
 * @param {string} value
 * @returns {string}
 */
function escapeAttr(value) {
  return escapeHtml(value).replace(/"/g, '&quot;');
}

/**
 * Serialize nodes to HTML with Declarative Shadow DOM and component styles.
 * @param {Iterable<Node>} nodes
 * @param {SerializeOptions} [options]
 * @returns {string[]} HTML chunks
 */
export function serialize(nodes, options = {}) {
  /** @type {string[]} */
  let chunks = [];
  let nonceAttr = options.nonce ? ` nonce="${options.nonce}"` : '';

  /** @param {Iterable<CSSStyleSheet>} [sheets] */
  let writeStyles = (sheets = []) => {
    for (let sheet of sheets) {
      let cssText = extractCSS(sheet);
      if (cssText) {
        chunks.push(`<style${nonceAttr}>${cssText}</style>`);
      }
    }
  };

  /** @param {Node} node */
  let writeText = (node) => {
    let text = node.textContent || '';
    let parentTag = node.parentElement?.localName || '';
    // A bound value must not close the element. `<\/` means the same in JS, JSON and CSS strings:
    chunks.push(RAW_TEXT_TAGS.has(parentTag)
      ? text.replace(new RegExp(`</(?=${parentTag})`, 'gi'), '<\\/')
      : escapeHtml(text));
  };

  /**
   * Rendered data can contain {{braces}}. The mark tells the client not to read them as bindings.
   * @param {Element} el
   * @param {Scope} scope
   * @returns {string}
   */
  let getSkipMark = (el, scope) => {
    if (scope.isTemplate || !scope.owner?.localCtx || el.hasAttribute(DICT.TEXT_NODE_SKIP_ATTR)) return '';
    let hasTokenData = [
      ...el.childNodes,
      ...(el.shadowRoot?.childNodes || []),
    ].some((node) => node.nodeType === 3 && hasTokens(node.textContent)
      && options.authoredText?.get(node) !== node.textContent);
    return hasTokenData ? ` ${DICT.TEXT_NODE_SKIP_ATTR}=""` : '';
  };

  /**
   * @param {Element} el
   * @param {Scope} scope
   */
  let writeElement = (el, scope) => {
    let tagName = el.localName;
    let isComponent = tagName.includes('-') && !scope.isPreformatted;
    /** @type {Scope} */
    let inner = {
      ...scope,
      owner: isComponent ? el : scope.owner,
      isPreformatted: scope.isPreformatted || tagName === 'pre' || tagName === 'code',
      isTemplate: scope.isTemplate || tagName === 'template',
    };
    let attrs = '';
    for (let attr of el.attributes) {
      attrs += ` ${attr.name}="${escapeAttr(attr.value)}"`;
    }
    chunks.push(`<${tagName}${attrs}${getSkipMark(el, inner)}>`);
    if (VOID_TAGS.has(tagName)) return;

    if (isComponent) {
      let ctor = /** @type {any} */ (el).constructor;
      if (ctor.rootStyleSheets && !scope.emittedStyles.has(ctor)) {
        scope.emittedStyles.add(ctor);
        writeStyles(ctor.rootStyleSheets);
      }
      if (el.shadowRoot) {
        chunks.push('<template shadowrootmode="open">');
        writeStyles(ctor.shadowStyleSheets);
        writeNodes(el.shadowRoot.childNodes, {
          ...inner,
          // Each shadow root is a separate styling root:
          emittedStyles: new Set(),
        });
        chunks.push('</template>');
      }
    }
    writeNodes(el.childNodes, inner);
    chunks.push(`</${tagName}>`);
  };

  /**
   * @param {Iterable<Node>} children
   * @param {Scope} scope
   */
  let writeNodes = (children, scope) => {
    for (let node of children) {
      if (node.nodeType === 1) {
        writeElement(/** @type {Element} */ (node), scope);
      } else if (node.nodeType === 3) {
        writeText(node);
      } else if (node.nodeType === 8) {
        chunks.push(`<!--${node.textContent}-->`);
      }
    }
  };

  writeNodes(nodes, {
    owner: null,
    emittedStyles: new Set(),
    isPreformatted: false,
    isTemplate: false,
  });
  return chunks;
}
