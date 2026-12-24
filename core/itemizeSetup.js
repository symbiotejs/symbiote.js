import { DICT } from './dictionary.js';
import { ownElements } from './ownElements.js';
import { initPropFallback } from './initPropFallback.js';
import { resolveTemplate } from './resolveTemplate.js';
import { warnFor } from './warn.js';
import { extensions } from './extensions.js';

/**
 * @param {any} itemEl
 * @param {any} item
 * @param {number} idx
 * @param {unknown} [key]
 */
export function setItemMetadata(itemEl, item, idx, key = item && Object.hasOwn(item, '_KEY_') ? item._KEY_ : undefined) {
  if (!itemEl) { return; }
  let previous = itemEl[DICT.ITEM_KEY_KEY] ?? itemEl[DICT.ITEM_INDEX_KEY];
  itemEl[DICT.ITEM_INDEX_KEY] = idx;
  if (key !== undefined) {
    itemEl[DICT.ITEM_KEY_KEY] = key;
  } else {
    delete itemEl[DICT.ITEM_KEY_KEY];
  }
  if (itemEl.isConnected && previous !== (key ?? idx)) {
    for (let extension of extensions.values()) {
      extension.itemChanged?.(itemEl);
    }
  }
}

/**
 * @typedef {Object} ItemizeDescriptor
 * @property {Element} el
 * @property {*} itemClass
 * @property {string} repeatDataKey
 * @property {boolean} clientSSR
 * @property {boolean} isLazy
 */

/**
 * Shared setup for itemize processors.
 * Handles element discovery, class creation, SSR hydration, template derivation,
 * child clearing, initPropFallback, and attribute cleanup.
 *
 * @template {import('./Symbiote.js').Symbiote} T
 * @param {DocumentFragment} fr
 * @param {T} fnCtx
 * @param {(desc: ItemizeDescriptor) => void} handler
 */
export function setupItemize(fr, fnCtx, handler) {
  let clientSSR = fnCtx.ssrMode && !globalThis.__SYMBIOTE_SSR;

  ownElements(fr, `[${DICT.LIST_ATTR}]`).filter((el) => {
    return !el.matches(`[${DICT.LIST_ATTR}] [${DICT.LIST_ATTR}]`);
  }).forEach((el) => {
    let itemTag = el.getAttribute(DICT.LIST_ITEM_TAG_ATTR);
    let repeatDataKey = el.getAttribute(DICT.LIST_ATTR);
    let selector = el.getAttribute(DICT.USE_TPL_ATTR);
    let selected = selector ? resolveTemplate(el, selector) : null;
    if (selector && !selected) {
      warnFor(fnCtx, 5, fnCtx.localName, selector);
    }
    let itemClass;
    if (itemTag) {
      itemClass = window.customElements.get(itemTag);
    }
    if (!itemClass) {
      if (clientSSR && el.children.length > 0) {
        let ssrTag = el.children[0].localName;
        itemClass = window.customElements.get(ssrTag);
        if (!itemClass) {
          itemClass = class extends fnCtx.Symbiote {
            constructor() {
              super();
              this.isoMode = true;
              if (!itemTag) {
                this.style.display = 'contents';
              }
            }
          };
          let tpl = document.createElement('template');
          // @ts-expect-error
          tpl.innerHTML = fnCtx.constructor.template;
          let staticEl = tpl.content.querySelector(
            `[${DICT.LIST_ATTR}="${repeatDataKey}"]`
          );
          itemClass.template = selected?.innerHTML ?? (staticEl?.querySelector('template')?.innerHTML
            || el.children[0].innerHTML);
          itemClass.reg(ssrTag);
        }
      } else {
        let template = selected?.innerHTML ?? (el.querySelector('template')?.innerHTML || el.innerHTML);
        let createClass = () => {
          let newClass = class extends fnCtx.Symbiote {
            constructor() {
              super();
              if (!itemTag) {
                this.style.display = 'contents';
              }
            }
          };
          newClass.template = template;
          return newClass;
        };
        if (!itemTag) {
          for (let extension of extensions.values()) {
            itemClass ??= extension.itemClass?.(fnCtx.Symbiote, template, createClass);
          }
        }
        if (!itemClass) {
          itemClass = createClass();
          itemClass.reg(itemTag);
        }
      }
    }
    if (!clientSSR) {
      while (el.firstChild) {
        el.firstChild.remove();
      }
    }
    if (!fnCtx.has(repeatDataKey) && fnCtx.allowTemplateInits) {
      initPropFallback(fnCtx, repeatDataKey);
    }

    let isLazy = el.hasAttribute('lazy');
    Reflect.set(el, DICT.LIST_DATA_KEY, repeatDataKey);
    handler({ el, itemClass, repeatDataKey, clientSSR, isLazy });

    if (!globalThis.__SYMBIOTE_SSR) {
      el.removeAttribute(DICT.LIST_ATTR);
      el.removeAttribute(DICT.LIST_ITEM_TAG_ATTR);
    }
  });
}
