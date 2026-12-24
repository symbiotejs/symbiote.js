/**
 * @module SSR
 * Server-side rendering for Symbiote.js components.
 * Requires `linkedom` as a peer dependency.
 *
 * Usage (basic):
 * ```js
 * import { SSR } from '@symbiotejs/symbiote/node/SSR.js';
 * await import('./my-component.js');
 * let html = await SSR.processHtml('<my-page><my-component></my-component></my-page>');
 * ```
 *
 * Usage (advanced):
 * ```js
 * import { SSR } from '@symbiotejs/symbiote/node/SSR.js';
 * await SSR.init();
 * await import('./my-component.js');
 * let html = SSR.renderToString('my-component', { title: 'Hello' });
 * SSR.destroy();
 * ```
 */

import { PubSub } from '../core/PubSub.js';
import { extensions } from '../core/extensions.js';
import { ItemClassPool } from './ItemClassPool.js';
import { collectAuthoredText, resolveAuthoredText } from './authoredText.js';
import { fixParser } from './parserFixes.js';
import { serialize } from './serialize.js';

export class SSR {

  static #doc = null;
  static #win = null;
  /** @type {Set<any> | null} Components created by the current render */
  static #owners = null;
  static #itemClasses = new ItemClassPool();

  /**
   * Initialize the SSR environment using linkedom.
   * Called automatically by processHtml(). Call manually only for renderToString/renderToStream.
   */
  static async init() {
    // @ts-ignore
    let { parseHTML } = /** @type {any} */ (await import('linkedom'));
    let { document, window, HTMLElement, customElements, DocumentFragment, NodeFilter, MutationObserver, Text } = parseHTML('<!DOCTYPE html><html><head></head><body></body></html>');

    SSR.#doc = document;
    SSR.#win = window;

    // Polyfill splitText for linkedom:
    if (!Text.prototype.splitText) {
      Text.prototype.splitText = function(offset) {
        let nextNode = document.createTextNode(this.textContent.substring(offset));
        this.textContent = this.textContent.substring(0, offset);
        if (this.parentNode) {
          this.parentNode.insertBefore(nextNode, this.nextSibling);
        }
        return nextNode;
      };
    }

    // Polyfill textContent on DocumentFragment for linkedom:
    if (!('textContent' in DocumentFragment.prototype) || !Object.getOwnPropertyDescriptor(DocumentFragment.prototype, 'textContent')?.get) {
      Object.defineProperty(DocumentFragment.prototype, 'textContent', {
        get() {
          return this.childNodes.map(n => n.nodeType === 3 ? n.textContent : (n.textContent || '')).join('');
        },
        set(val) {
          while (this.firstChild) this.removeChild(this.firstChild);
          this.appendChild(document.createTextNode(val));
        }
      });
    }

    fixParser(document);

    // Polyfill CSSStyleSheet for linkedom:
    if (!window.CSSStyleSheet || !('replaceSync' in (window.CSSStyleSheet?.prototype || {}))) {
      class SSRStyleSheet {
        #cssText = '';
        replaceSync(text) {
          this.#cssText = text;
        }
        replace(text) {
          this.#cssText = text;
          return Promise.resolve(this);
        }
        get cssText() {
          return this.#cssText;
        }
        get cssRules() {
          return [];
        }
      }
      // @ts-ignore
      window.CSSStyleSheet = SSRStyleSheet;
      // @ts-ignore
      globalThis.CSSStyleSheet = SSRStyleSheet;
    }

    // Polyfill NodeFilter:
    let nodeFilter = NodeFilter || {
      SHOW_ALL: 0xFFFFFFFF,
      SHOW_ELEMENT: 0x1,
      SHOW_TEXT: 0x4,
      SHOW_COMMENT: 0x80,
      FILTER_ACCEPT: 1,
      FILTER_REJECT: 2,
      FILTER_SKIP: 3,
    };

    // Polyfill MutationObserver:
    let mutationObserver = MutationObserver || class {
      observe() {}
      disconnect() {}
      takeRecords() { return []; }
    };

    // Polyfill adoptedStyleSheets (linkedom doesn't support it):
    if (!document.adoptedStyleSheets) {
      document.adoptedStyleSheets = [];
    }

    // Patch globals:
    globalThis.__SYMBIOTE_SSR = true;
    globalThis.document = document;
    globalThis.window = window;
    globalThis.HTMLElement = HTMLElement;
    globalThis.customElements = customElements;
    globalThis.DocumentFragment = DocumentFragment;
    globalThis.NodeFilter = nodeFilter;
    globalThis.MutationObserver = mutationObserver;

    // Classes belong to the element registry of one environment:
    SSR.#itemClasses = new ItemClassPool();
    extensions.set('ssr', {
      beforeInit: (owner) => {
        SSR.#owners?.add(owner);
      },
      itemClass: (...args) => SSR.#owners && SSR.#itemClasses.take(...args),
    });

    return { document, window };
  }

  /**
   * Clean up the SSR environment.
   * Called automatically by processHtml(). Call manually only after renderToString/renderToStream.
   */
  static destroy() {
    delete globalThis.__SYMBIOTE_SSR;
    delete globalThis.document;
    delete globalThis.window;
    delete globalThis.HTMLElement;
    delete globalThis.customElements;
    delete globalThis.DocumentFragment;
    delete globalThis.NodeFilter;
    delete globalThis.MutationObserver;
    delete globalThis.CSSStyleSheet;
    extensions.delete('ssr');
    SSR.#doc = null;
    SSR.#win = null;
  }

  /**
   * Render synchronously, then remove everything that belongs to this page: its nodes, its components and the
   * contexts they registered. The next page, and any render that starts between two streamed chunks, begins clean.
   * @param {(body: any) => { nodes?: Iterable<Node>, authoredText?: Map<Node, string> }} mount Adds the page to the
   * document. Without `nodes`, everything that appeared in the body is a part of the page.
   * @param {{ nonce?: string }} options
   * @returns {string[]} HTML chunks
   */
  static #render(mount, options) {
    let body = SSR.#doc.body;
    let contexts = new Set(PubSub.globalStore.keys());
    let existingNodes = new Set(body.childNodes);
    let getNewNodes = () => [...body.childNodes].filter((node) => !existingNodes.has(node));
    let owners = SSR.#owners = new Set();
    try {
      let page = mount(body);
      return serialize(page.nodes || getNewNodes(), {
        nonce: options.nonce,
        authoredText: page.authoredText,
      });
    } finally {
      SSR.#owners = null;
      getNewNodes().forEach((node) => node.remove());
      [...owners].reverse().forEach((owner) => owner.destroy());
      SSR.#itemClasses.release();
      for (let name of PubSub.globalStore.keys()) {
        if (!contexts.has(name)) {
          PubSub.deleteCtx(name);
        }
      }
    }
  }

  /**
   * @param {string} tagName
   * @param {Object<string, string>} attrs
   * @param {{ nonce?: string }} options
   * @returns {string[]} HTML chunks
   */
  static #renderComponent(tagName, attrs, options) {
    return SSR.#render((body) => {
      let el = SSR.#doc.createElement(tagName);
      for (let [key, val] of Object.entries(attrs)) {
        el.setAttribute(key, String(val));
      }
      body.appendChild(el);
      // isVirtual replaces the element with its template fragment:
      return el.isVirtual ? {} : {
        nodes: [el],
      };
    }, options);
  }

  /**
   * Process an arbitrary HTML string, rendering all Symbiote components found within.
   * Initializes and destroys the SSR environment automatically.
   *
   * @param {string} html - Any HTML string containing custom element tags
   * @param {{ nonce?: string }} [options] - SSR options
   * @returns {Promise<string>} Processed HTML with rendered components
   *
   * @example
   * ```js
   * await import('./my-components.js');
   * let result = await SSR.processHtml('<div><my-header></my-header><main>content</main></div>');
   * // With CSP nonce:
   * let safe = await SSR.processHtml('<my-app></my-app>', { nonce: 'abc123' });
   * ```
   */
  static async processHtml(html, options = {}) {
    let doctype = '';
    let doctypeMatch = html.match(/^(\s*<!doctype[^>]*>\s*)/i);
    if (doctypeMatch) {
      doctype = doctypeMatch[1];
      html = html.slice(doctypeMatch[0].length);
    }

    let autoInited = !SSR.#doc;
    if (autoInited) {
      await SSR.init();
    }
    try {
      let chunks = SSR.#render((body) => {
        let page = SSR.#doc.createElement('div');
        page.innerHTML = html;
        let authoredText = collectAuthoredText(page);
        body.replaceChildren(...page.childNodes);
        resolveAuthoredText(authoredText);
        return {
          authoredText,
        };
      }, options);
      return doctype + chunks.join('');
    } finally {
      if (autoInited) {
        SSR.destroy();
      }
    }
  }

  /**
   * Render a single Symbiote component to an HTML string.
   * Requires manual init()/destroy() lifecycle.
   *
   * @param {string} tagName - Custom element tag name
   * @param {Object<string, string>} [attrs] - Attributes to set on the element
   * @param {{ nonce?: string }} [options] - SSR options
   * @returns {string}
   */
  static renderToString(tagName, attrs = {}, options = {}) {
    if (!SSR.#doc) {
      throw new Error('[Symbiote SSR] Call SSR.init() before renderToString()');
    }
    return SSR.#renderComponent(tagName, attrs, options).join('');
  }

  /**
   * Render a single Symbiote component as a stream of HTML chunks.
   * Requires manual init()/destroy() lifecycle.
   *
   * @param {string} tagName - Custom element tag name
   * @param {Object<string, string>} [attrs] - Attributes to set on the element
   * @param {{ nonce?: string }} [options] - SSR options
   * @returns {AsyncGenerator<string>}
   */
  static async *renderToStream(tagName, attrs = {}, options = {}) {
    if (!SSR.#doc) {
      throw new Error('[Symbiote SSR] Call SSR.init() before renderToStream()');
    }
    yield* SSR.#renderComponent(tagName, attrs, options);
  }
}

export default SSR;
