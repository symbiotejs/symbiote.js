import { ListScope } from './webmcp-lists.js';
import { isElementOwner, ownerName } from './webmcp-owners.js';
import { reportFailedOption } from './webmcp-registry.js';

/** @type {WeakMap<object, string | Promise<string>>} */
let descriptionCache = new WeakMap();

/**
 * @param {any} owner
 * @returns {string | Promise<string>}
 */
function readComponentDescription(owner) {
  if (!isElementOwner(owner)) {
    return '';
  }
  let source = owner.componentDescription ?? owner.constructor?.componentDescription;
  if (!source) {
    return '';
  }
  let failed = (error) => {
    reportFailedOption(owner, ownerName(owner), 'componentDescription', error);
    return '';
  };
  try {
    let desc = typeof source === 'function'
      ? source.call(owner)
      : source;
    if (desc?.then) {
      return desc
        .then((resolved) => resolved ? String(resolved) : '')
        .catch(failed);
    }
    return desc ? String(desc) : '';
  } catch (e) {
    return failed(e);
  }
}

/**
 * @param {ListScope} scope
 * @returns {string | Promise<string>} Different texts of the rows, each on its own line.
 */
function listDescription(scope) {
  let texts = [...scope.members].map((member) => componentDescriptionOf(member));
  let join = (items) => [...new Set(items.filter(Boolean))].join('\n');
  return texts.every((text) => typeof text === 'string') ? join(texts) : Promise.all(texts).then(join);
}

/**
 * Reused by automatic syncs, so list and dependency updates do not repeat the work or requests behind it.
 * @param {any} owner
 * @param {boolean} [refresh]
 * @returns {string | Promise<string>}
 */
export function componentDescriptionOf(owner, refresh = false) {
  if (owner instanceof ListScope) {
    return listDescription(owner);
  }
  if (refresh || !descriptionCache.has(owner)) {
    let description = readComponentDescription(owner);
    descriptionCache.set(owner, description);
    if (typeof description !== 'string') {
      description.then((text) => {
        if (descriptionCache.get(owner) === description) {
          descriptionCache.set(owner, text);
        }
      });
    }
  }
  return descriptionCache.get(owner);
}
