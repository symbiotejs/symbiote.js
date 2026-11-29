import { SourceError } from './fetch-source.js';

/** @typedef {'none' | 'integrity' | 'unsafe'} ScriptMode */
let modes = ['none', 'integrity', 'unsafe'];
let marker = 'data-symbiote-script';
let inertType = 'application/x-symbiote-script';

/** @param {string | null | undefined} value */
export function scriptMode(value) {
  let mode = value?.trim().toLowerCase() || 'none';
  if (!modes.includes(mode)) {
    throw new SourceError('INVALID_CONFIG', 'scripts must be none, integrity or unsafe.');
  }
  return /** @type {ScriptMode} */ (mode);
}

/** @param {Element} owner @param {ScriptMode} [parent] */
export function scriptPolicy(owner, parent) {
  let mode = owner.hasAttribute('scripts') ? scriptMode(owner.getAttribute('scripts')) : parent ?? 'none';
  if (parent && modes.indexOf(mode) > modes.indexOf(parent)) {
    throw new SourceError('UNSAFE_TEMPLATE', 'A nested import cannot weaken its parent script policy.');
  }
  return mode;
}

/** @param {string | null} metadata */
export function validIntegrity(metadata) {
  let tokens = metadata?.trim().split(/\s+/);
  return !!metadata?.trim() && tokens.every((token) => {
    let match = /^sha(256|384|512)-([A-Za-z0-9+/]+={0,2})$/.exec(token);
    try {
      return !!match && atob(match[2]).length === Number(match[1]) / 8;
    } catch {
      return false;
    }
  });
}

/** @param {Element} script */
export function validateModule(script) {
  if (script.namespaceURI !== 'http://www.w3.org/1999/xhtml'
    || script.getAttribute('type')?.trim().toLowerCase() !== 'module'
    || !script.getAttribute('src')?.trim() || script.textContent.trim()
    || !validIntegrity(script.getAttribute('integrity')) || script.hasAttribute('bind')
    || !['', 'anonymous'].includes(script.getAttribute('crossorigin')?.trim().toLowerCase() ?? '')) {
    throw new SourceError('UNSAFE_TEMPLATE', 'Integrity mode requires static external modules with valid SRI and anonymous CORS.');
  }
  script.setAttribute('crossorigin', 'anonymous');
}

/** @param {Element} script */
function executableType(script) {
  let type = script.getAttribute('type')?.trim().toLowerCase() ?? '';
  return type === 'module' || type === 'importmap' || type === 'speculationrules' || !type
    || /^(?:application\/(?:x-)?(?:java|ecma)script|text\/(?:javascript(?:1\.[0-5])?|ecmascript|jscript|livescript|x-javascript))(?:\s*;|$)/.test(type);
}

/**
 * Make executable scripts inert before mounting, including scripts in templates.
 * Serialized declarations survive cloning and keep reusable component templates stable.
 * @param {DocumentFragment} fragment
 * @param {ScriptMode} mode
 */
export function prepareScripts(fragment, mode) {
  /** @type {Map<string, HTMLScriptElement>} */
  let scripts = new Map();
  if (mode === 'none') { return scripts; }
  /** @param {DocumentFragment} root */
  let prepare = (root) => {
    for (let element of root.querySelectorAll('script')) {
      if (element.namespaceURI !== 'http://www.w3.org/1999/xhtml' || !executableType(element)) { continue; }
      let id = element.outerHTML;
      scripts.set(id, /** @type {HTMLScriptElement} */ (element.cloneNode(true)));
      for (let name of element.getAttributeNames()) { element.removeAttribute(name); }
      element.setAttribute('type', inertType);
      element.setAttribute(marker, id);
      element.textContent = '';
    }
    for (let template of root.querySelectorAll('template')) { prepare(template.content); }
  };
  prepare(fragment);
  return scripts;
}

/** @param {Element | ShadowRoot} root @param {Map<string, HTMLScriptElement>} scripts */
function nextScript(root, scripts) {
  for (let element of root.querySelectorAll(`script[type="${inertType}"][${marker}]`)) {
    if (scripts.has(element.getAttribute(marker))) { return element; }
  }
  for (let element of root.querySelectorAll('*')) {
    if (element.shadowRoot) {
      let found = nextScript(element.shadowRoot, scripts);
      if (found) { return found; }
    }
  }
}

/**
 * @param {Element} placeholder
 * @param {HTMLScriptElement} original
 * @param {AbortSignal} signal
 * @param {number} timeout
 */
function activate(placeholder, original, signal, timeout) {
  signal.throwIfAborted();
  let script = placeholder.ownerDocument.createElement('script');
  for (let name of original.getAttributeNames()) {
    if (name !== 'src') { script.setAttribute(name, original.getAttribute(name)); }
  }
  if (original.nonce) { script.nonce = original.nonce; }
  script.textContent = original.textContent;
  script.async = false;
  let type = script.type.trim().toLowerCase();
  // Set fetch-affecting metadata before src; even detached scripts may prefetch.
  if (original.hasAttribute('src')) { script.setAttribute('src', original.getAttribute('src')); }
  // Inline modules execute asynchronously but do not fire a native load event.
  let wait = script.hasAttribute('src') && (type === 'module' || !script.noModule)
    && type !== 'importmap' && type !== 'speculationrules';
  if (!wait) {
    placeholder.replaceWith(script);
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    let finish = (failure) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      script.removeEventListener('load', loaded);
      script.removeEventListener('error', failed);
      if (failure) { script.remove(); reject(failure); }
      else { resolve(); }
    };
    let loaded = () => finish(null);
    let failed = () => finish(new SourceError('SCRIPT_ERROR', 'Fragment script failed to load: ' + (script.src || 'inline module')));
    let abort = () => finish(signal.reason);
    let timer = setTimeout(() => finish(new SourceError('TIMEOUT', 'Fragment script loading timed out.')), timeout);
    script.addEventListener('load', loaded);
    script.addEventListener('error', failed);
    signal.addEventListener('abort', abort, { once: true });
    try { placeholder.replaceWith(script); } catch (failure) { finish(failure); }
  });
}

/**
 * @param {Element} root
 * @param {Map<string, HTMLScriptElement>} scripts
 * @param {AbortSignal} signal
 * @param {number} timeout
 */
export async function activateScripts(root, scripts, signal, timeout) {
  let placeholder;
  while (root.isConnected && (placeholder = nextScript(root, scripts))) {
    signal.throwIfAborted();
    await activate(placeholder, scripts.get(placeholder.getAttribute(marker)), signal, timeout);
  }
}
