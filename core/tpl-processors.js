import { DICT } from './dictionary.js';
import { warnFor, devState } from './warn.js';
import { setNestedProp } from '../utils/setNestedProp.js';
import { ownElements, isOwnNode } from './ownElements.js';
import { initPropFallback } from './initPropFallback.js';
import { extensions } from './extensions.js';

// Should go first among other processors:
import { itemizeProcessor } from './itemizeProcessor.js';

export { initPropFallback };

/**
 * @template {import('./Symbiote.js').Symbiote} T
 * @param {DocumentFragment} fr
 * @param {T} fnCtx
 */
function refProcessor(fr, fnCtx) {
  ownElements(fr, `[${DICT.EL_REF_ATTR}]`).forEach((/** @type {HTMLElement} */ el) => {
    let refName = el.getAttribute(DICT.EL_REF_ATTR);
    fnCtx.ref[refName] = el;
    if (!globalThis.__SYMBIOTE_SSR) {
      el.removeAttribute(DICT.EL_REF_ATTR);
    }
  });
}

/**
 * @template {import('./Symbiote.js').Symbiote} T
 * @param {DocumentFragment} fr
 * @param {T} fnCtx
 */
function domBindProcessor(fr, fnCtx) {
  ownElements(fr, `[${DICT.BIND_ATTR}]`).forEach((el) => {
    let subStr = el.getAttribute(DICT.BIND_ATTR);
    let keyValArr = subStr.split(';');
    keyValArr.forEach((keyValStr) => {
      keyValStr = keyValStr.trim();
      if (!keyValStr) {
        return;
      }
      let [prop, source = prop] = keyValStr.split(':').map((str) => str.trim());
      let isAttr;

      if (prop.indexOf(DICT.ATTR_BIND_PX) === 0) {
        isAttr = true;
        prop = prop.replace(DICT.ATTR_BIND_PX, '');
      }
      /** @type {String[]} */
      let valKeysArr = source.split(',').map((valKey) => {
        return valKey.trim();
      });
      for (let valKey of valKeysArr) {
        /** @type {'single' | 'double'} */
        let castType;
        if (valKey.startsWith('!!')) {
          castType = 'double';
          valKey = valKey.replace('!!', '');
        } else if (valKey.startsWith('!')) {
          castType = 'single';
          valKey = valKey.replace('!', '');
        }
        if (!fnCtx.has(valKey) && fnCtx.allowTemplateInits) {
          initPropFallback(fnCtx, valKey);
          // Dev-only: warn about bindings that aren't in init$ (likely typos)
          if (devState.devMode && !valKey.startsWith(DICT.ATTR_BIND_PX) && fnCtx.$[valKey] === null) {
            let known = Object.keys(fnCtx.init$).filter((k) => !k.startsWith('+'));
            warnFor(fnCtx, 11, fnCtx.localName, valKey, known.join(', '));
          }
        }
        if (!isAttr && !castType) {
          for (let extension of extensions.values()) {
            extension.binding?.(fnCtx, prop, valKey, el);
          }
        }
        let initVal = fnCtx.$[valKey];
        let skipInit = fnCtx.ssrMode && !globalThis.__SYMBIOTE_SSR
          && (isAttr || (typeof initVal !== 'function' && (initVal === null || typeof initVal !== 'object')));
        fnCtx.sub(valKey, (val) => {
          if (!isAttr) {
            for (let extension of extensions.values()) {
              if (extension.bindingValue) {
                val = extension.bindingValue(val, fnCtx, prop);
              }
            }
          }
          if (castType === 'double') {
            val = !!val;
          } else if (castType === 'single') {
            val = !val;
          }
          if (isAttr) {
            if (val?.constructor === Boolean) {
              val ? el.setAttribute(prop, '') : el.removeAttribute(prop);
            } else {
              el.setAttribute(prop, val);
            }
          } else {
            // A direct $ assignment on an unupgraded child would shadow its state accessor.
            if ((prop === '$' && !('$' in el)) || !setNestedProp(el, prop, val)) {
              // Custom element instances are not constructed properly at this moment, so:
              if (!el[DICT.SET_LATER_KEY]) {
                el[DICT.SET_LATER_KEY] = Object.create(null);
              }
              // Deferred child state must merge every source just like the $ setter.
              el[DICT.SET_LATER_KEY][prop] = prop === '$'
                ? { ...el[DICT.SET_LATER_KEY][prop], ...val }
                : val;
            } else {
              // A newly upgraded child must not replay an older queued assignment.
              delete el[DICT.SET_LATER_KEY]?.[prop];
            }
          }
        }, !skipInit);
      }
    });
    let preserveBindings = false;
    for (let extension of extensions.values()) {
      preserveBindings ||= !!extension.preserveBindings?.(fnCtx);
    }
    if (!globalThis.__SYMBIOTE_SSR && !preserveBindings) {
      el.removeAttribute(DICT.BIND_ATTR);
    }
  });
}

function getTextNodesWithTokens(el) {
  let node;
  let result = [];
  let acceptNode = (txt) => {
    if (!isOwnNode(txt, el)) return NodeFilter.FILTER_REJECT;
    // Text directly in a hydrated shadow root is marked on its host:
    return !(txt.parentElement || txt.parentNode.host)?.hasAttribute(DICT.TEXT_NODE_SKIP_ATTR)
      && txt.textContent.includes(DICT.TEXT_NODE_OPEN_TOKEN)
      && txt.textContent.includes(DICT.TEXT_NODE_CLOSE_TOKEN)
      ? NodeFilter.FILTER_ACCEPT
      : NodeFilter.FILTER_REJECT;
  };
  let walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, acceptNode);
  if (globalThis.__SYMBIOTE_SSR) {
    while ((node = walk.nextNode())) {
      if (acceptNode(node) === NodeFilter.FILTER_ACCEPT) {
        result.push(node);
      }
    }
  } else {
    while ((node = walk.nextNode())) {
      result.push(node);
    }
  }
  return result;
}

/**
 * @template {import('./Symbiote.js').Symbiote} T
 * @param {DocumentFragment} fr
 * @param {T} fnCtx
 */
const txtNodesProcessor = function (fr, fnCtx) {
  // Skip TreeWalker entirely if no {{ tokens in the fragment
  if (!fr.textContent?.includes(DICT.TEXT_NODE_OPEN_TOKEN)) {
    return;
  }
  let txtNodes = getTextNodesWithTokens(fr);
  txtNodes.forEach((/** @type {Text} */ txtNode) => {
    let tokenNodes = [];
    let offset;
    // Splitting of the text node:
    while (txtNode.textContent.includes(DICT.TEXT_NODE_CLOSE_TOKEN)) {
      if (txtNode.textContent.startsWith(DICT.TEXT_NODE_OPEN_TOKEN)) {
        offset = txtNode.textContent.indexOf(DICT.TEXT_NODE_CLOSE_TOKEN) + DICT.TEXT_NODE_CLOSE_TOKEN.length;
        txtNode.splitText(offset);
        tokenNodes.push(txtNode);
      } else {
        offset = txtNode.textContent.indexOf(DICT.TEXT_NODE_OPEN_TOKEN);
        txtNode.splitText(offset);
      }
      // @ts-expect-error
      txtNode = txtNode.nextSibling;
    }
    tokenNodes.forEach((tNode) => {
      let prop = tNode.textContent.replace(DICT.TEXT_NODE_OPEN_TOKEN, '').replace(DICT.TEXT_NODE_CLOSE_TOKEN, '');
      tNode.textContent = '';
      if (!fnCtx.has(prop) && fnCtx.allowTemplateInits) {
        initPropFallback(fnCtx, prop);
      }
      if (devState.devMode && (fnCtx.ssrMode || fnCtx.isoMode)) {
        warnFor(fnCtx, 12, fnCtx.localName, prop);
      }
      fnCtx.sub(prop, (val) => {
        tNode.textContent = val;
      });
    });
  });
};

// Text tokens go before bindings, so {{braces}} in bound data are never read as tokens:
export default [itemizeProcessor, refProcessor, txtNodesProcessor, domBindProcessor];
