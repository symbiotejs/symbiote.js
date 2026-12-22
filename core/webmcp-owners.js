import { DICT } from './dictionary.js';
import { WEBMCP_DICT as MCP } from './webmcp-dictionary.js';
import { ListScope } from './webmcp-lists.js';

let ownerIdCount = 0;

export function isElementOwner(owner) {
  return typeof HTMLElement !== 'undefined' && owner instanceof HTMLElement;
}

/**
 * @param {any} val
 * @returns {string}
 */
export function cleanIdentity(val) {
  return String(val ?? '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * @param {any} owner
 * @returns {string}
 */
export function ownerName(owner) {
  if (owner instanceof ListScope) {
    return owner.tag;
  }
  return isElementOwner(owner)
    ? (owner.constructor?.is || owner.localName)
    : String(owner?.uid || 'pubsub-context');
}

/**
 * Different keys must give different names, so a hash stands in for characters that names do not allow.
 * @param {any} key
 * @returns {string}
 */
function itemToolName(key) {
  let text = String(key);
  let clean = cleanIdentity(text);
  if (clean === text) {
    return clean;
  }
  let hash = 0;
  for (let char of text) {
    hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  }
  return `${clean || 'item'}-${hash.toString(36)}`;
}

/**
 * @param {any} owner
 * @returns {string}
 */
export function ownerToolName(owner) {
  let name = ownerName(owner);
  let key = owner[DICT.ITEM_KEY_KEY] ?? owner[DICT.ITEM_INDEX_KEY];
  return key === undefined ? name : `${name}_${itemToolName(key)}`;
}

/** What a warning points at: a list is shown by its first row. */
export function ownerSource(owner) {
  return owner instanceof ListScope ? [...owner.members][0] : owner;
}

/** @returns {'component' | 'context' | 'list'} */
export function ownerType(owner) {
  if (owner instanceof ListScope) {
    return 'list';
  }
  return isElementOwner(owner) ? 'component' : 'context';
}

export function ownerId(owner) {
  if (!owner[MCP.OWNER_ID_KEY]) {
    owner[MCP.OWNER_ID_KEY] = `${ownerType(owner)}-${++ownerIdCount}`;
  }
  return owner[MCP.OWNER_ID_KEY];
}
