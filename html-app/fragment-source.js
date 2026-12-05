import { sourceURL, SourceError } from './fetch-source.js';
import { parseInitialData } from './initial-data.js';
import { scriptPolicy, validateModule } from './fragment-scripts.js';

/** @type {WeakMap<Node, { url: string, chain: string[], scripts?: import('./fragment-scripts.js').ScriptMode }>} */
export let fragmentSources = new WeakMap();

/** @param {Node} owner */
export function fragmentSource(owner) {
  let node = owner;
  while (node) {
    let source = fragmentSources.get(node);
    if (source) {
      return source;
    }
    node = node.parentNode || (node instanceof ShadowRoot ? node.host : null);
  }
  return {
    url: owner.baseURI,
    chain: [],
  };
}

let urlAttributes = new Set([
  'href',
  'xlink:href',
  'src',
  'action',
  'formaction',
  'poster',
  'cite',
  'background',
  'longdesc',
  'sync',
]);
let blockedElements = new Set([
  'base',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'meta',
  'foreignobject',
  'animate',
  'animatemotion',
  'animatetransform',
  'set',
]);

/**
 * Resolve authored URL attributes without making executable schemes available.
 * @param {string} value
 * @param {string} base
 * @param {string} name
 * @param {boolean} [unsafe]
 * @param {boolean} [navigation]
 */
function fragmentURL(value, base, name, unsafe = false, navigation = false) {
  let url = new URL(value, base);
  let allowed = [
    'http:',
    'https:',
  ];
  if (name === 'href') {
    allowed.push('mailto:', 'tel:');
  }
  if (!unsafe && (!allowed.includes(url.protocol) || url.username || url.password)) {
    throw new SourceError('UNSAFE_TEMPLATE', 'Fragment URL attributes require non-executable URLs without credentials.');
  }
  // Fragment links, including SVG references, target the composed document.
  // Query-only navigation targets address its routes in the same way.
  let text = value.trim();
  return text.startsWith('#') || navigation && text.startsWith('?') ? value : url.href;
}

/**
 * Source sets use HTTP(S) candidates; descriptors are left to the browser.
 * URL tokens may contain commas, which are separators only after descriptors
 * or at the end of the URL token (the native source-set tokenization rule).
 * @param {string} value
 * @param {string} base
 * @param {boolean} [unsafe]
 */
function sourceSet(value, base, unsafe = false) {
  let candidates = [];
  let rest = value;
  while (rest.trim()) {
    rest = rest.replace(/^[\s,]+/, '');
    let token = /^\S+/.exec(rest)?.[0];
    if (!token) {
      break;
    }
    rest = rest.slice(token.length);
    let descriptor = '';
    if (!token.endsWith(',')) {
      let end = rest.indexOf(',');
      descriptor = (end < 0 ? rest : rest.slice(0, end)).trim();
      rest = end < 0 ? '' : rest.slice(end + 1);
    }
    candidates.push(fragmentURL(token.replace(/,+$/, ''), base, 'src', unsafe) + (descriptor ? ' ' + descriptor : ''));
  }
  return candidates.join(', ');
}

/**
 * Validate authored application templates, including otherwise inert templates.
 * This rejects common executable markup; it is not an untrusted-HTML sanitizer.
 * @param {DocumentFragment} root
 * @param {string} base
 * @param {import('./fragment-scripts.js').ScriptMode} mode
 */
function prepareElements(root, base, mode) {
  let unsafe = mode === 'unsafe';
  for (let element of root.querySelectorAll('*')) {
    let name = element.localName.toLowerCase();
    if (!unsafe && blockedElements.has(name)) {
      throw new SourceError('UNSAFE_TEMPLATE', 'Fragments cannot embed browsing contexts, plugins or document metadata.');
    }
    if (!unsafe && name === 'sym-import') { scriptPolicy(element, mode); }
    if (!unsafe && name === 'script') {
      if (element.namespaceURI === 'http://www.w3.org/1999/xhtml'
        && element.getAttribute('type') === 'application/json' && !element.hasAttribute('src')) {
        parseInitialData(element.textContent || '');
      } else if (mode === 'integrity') {
        validateModule(element);
      } else {
        throw new SourceError('UNSAFE_TEMPLATE', 'Fragments accept inert JSON scripts only unless scripts are explicitly enabled.');
      }
    }
    for (let attribute of element.getAttributeNames()) {
      let lower = attribute.toLowerCase();
      if (!unsafe && (lower.startsWith('on') || lower === 'srcdoc')) {
        throw new SourceError('UNSAFE_TEMPLATE', 'Use declarative bindings instead of executable HTML attributes.');
      }
      let value = element.getAttribute(attribute);
      if ((urlAttributes.has(lower) || unsafe && ['data', 'codebase'].includes(lower)) && value.trim()) {
        let navigation = lower === 'href' ? name === 'a' || name === 'area' : lower === 'action' || lower === 'formaction';
        element.setAttribute(attribute, fragmentURL(value, base, lower, unsafe, navigation));
      } else if (lower === 'srcset' || lower === 'imagesrcset') {
        element.setAttribute(attribute, sourceSet(value, base, unsafe));
      } else if (lower === 'ping' && value.trim()) {
        element.setAttribute(attribute, value.trim().split(/\s+/).map((url) => fragmentURL(url, base, lower, unsafe)).join(' '));
      }
    }
    if (element instanceof HTMLTemplateElement) {
      prepareElements(element.content, base, mode);
    }
  }
}

/**
 * Parse inertly before constructing custom elements in the destination registry.
 * @param {Document} document
 * @param {string} text
 * @param {string} base
 * @param {import('./fragment-scripts.js').ScriptMode} [mode]
 */
export function fragmentTemplate(document, text, base, mode = 'none') {
  let template = document.createElement('template');
  template.innerHTML = text;
  prepareElements(template.content, base, mode);
  return template.content;
}

/**
 * @param {Element} owner
 * @param {string} source
 */
export function importSource(owner, source) {
  let parent = fragmentSource(owner);
  let url = sourceURL(source, parent.url);
  if (parent.chain.includes(url) || parent.chain.length >= 16) {
    throw new SourceError('IMPORT_CYCLE', 'HTML imports cannot cycle or exceed 16 nested fragments.');
  }
  return {
    url,
    scripts: scriptPolicy(owner, parent.scripts),
    chain: [
      ...parent.chain,
      url,
    ],
  };
}
