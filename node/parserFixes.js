import { escapeHtml } from './serialize.js';

/** Replaces the name of an `is` attribute while linkedom parses the markup */
const IS_MARK = 'data-symbiote-is';
const CUSTOM_TAG_RE = /<[a-z][^\s<>/]*-(?:"[^"]*"|'[^']*'|[^"'<>])*>/gi;
const IS_ATTR_RE = /"[^"]*"|'[^']*'|(\s)is(?=[\s=/>])/gi;

/**
 * @param {string} html
 * @returns {string}
 */
function markIsAttributes(html) {
  return html.replace(CUSTOM_TAG_RE, (tag) => {
    return tag.replace(IS_ATTR_RE, (match, space) => space ? space + IS_MARK : match);
  });
}

/**
 * Return the attribute names, and any text, comment or value that only looked like a tag.
 * @param {any} node
 */
function restoreIsAttributes(node) {
  if (node.nodeType !== 1) {
    if (node.textContent.includes(IS_MARK)) {
      node.textContent = node.textContent.replaceAll(IS_MARK, 'is');
    }
    return;
  }
  for (let attr of [...node.attributes]) {
    if (attr.name === IS_MARK) {
      node.removeAttribute(IS_MARK);
      node.setAttribute('is', attr.value);
    } else if (attr.value.includes(IS_MARK)) {
      node.setAttribute(attr.name, attr.value.replaceAll(IS_MARK, 'is'));
    }
  }
}

/**
 * Unlike `querySelectorAll()`, this includes the content of <template>.
 * @param {any} root
 * @param {(node: any) => void} callback
 */
function walk(root, callback) {
  for (let node of root.childNodes) {
    callback(node);
    walk(node, callback);
  }
}

/** @type {WeakSet<object>} */
let fixedPrototypes = new WeakSet();

/**
 * linkedom loses two things that browsers keep when they parse HTML:
 * - the `is` attribute of registered custom elements, which `sym-conditional` needs
 * - character references in <textarea>, so its text was escaped once more in the output
 * @param {any} document
 */
export function fixParser(document) {
  let area = document.createElement('textarea');
  let areaProto = Object.getPrototypeOf(area);
  let elementProto = areaProto;
  while (!Object.hasOwn(elementProto, 'outerHTML')) {
    elementProto = Object.getPrototypeOf(elementProto);
  }
  if (fixedPrototypes.has(elementProto)) return;
  fixedPrototypes.add(elementProto);

  let innerHTML = Object.getOwnPropertyDescriptor(elementProto, 'innerHTML');
  let probe = document.createElement('div');
  probe.innerHTML = '<textarea>&amp;</textarea>';
  let keepsReferences = probe.textContent !== '&';

  /** @param {string} text */
  let decode = (text) => {
    innerHTML.set.call(probe, text.replaceAll('<', '&lt;'));
    return probe.textContent;
  };

  Object.defineProperty(elementProto, 'innerHTML', {
    ...innerHTML,
    set(value) {
      let html = String(value ?? '');
      let marked = markIsAttributes(html);
      let hasReferences = keepsReferences && /<textarea[^]*&/i.test(html);
      if (marked === html && !hasReferences) {
        innerHTML.set.call(this, html);
        return;
      }
      let container = this.ownerDocument.createElement('div');
      innerHTML.set.call(container, marked);
      walk(container, (node) => {
        if (marked !== html) {
          restoreIsAttributes(node);
        }
        if (hasReferences && node.localName === 'textarea') {
          node.textContent = decode(node.textContent);
        }
      });
      this.replaceChildren(...container.childNodes);
    },
  });

  if (keepsReferences) {
    // `innerHTML` of a parent must return the decoded text escaped, as it can be parsed again:
    let elementToString = elementProto.toString;
    areaProto.toString = function() {
      return elementToString.call(this.cloneNode()).replace('><', () => `>${escapeHtml(this.textContent)}<`);
    };
  }
}
