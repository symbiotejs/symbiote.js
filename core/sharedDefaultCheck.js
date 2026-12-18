import { warnFor } from './warn.js';

/** @type {WeakMap<import('./PubSub.js').PubSub, Map<string, any>>} */
let firstDefaults = new WeakMap();

/** @param {any} val */
function isPlainObject(val) {
  if (!val || typeof val !== 'object') return false;
  let proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

/**
 * Snapshot keeps the recorded default stable when the shared value is mutated in place.
 * @param {any} val
 */
function snapshot(val) {
  if (Array.isArray(val)) return [...val];
  if (isPlainObject(val)) return { ...val };
  return val;
}

/**
 * Shallow comparison, so fresh `[]` or `{}` literals from separate instances count as the same default.
 * @param {any} a
 * @param {any} b
 */
function isSameDefault(a, b) {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, idx) => Object.is(item, b[idx]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    let keys = Object.keys(a);
    return keys.length === Object.keys(b).length
      && keys.every((key) => Object.hasOwn(b, key) && Object.is(a[key], b[key]));
  }
  return false;
}

/**
 * Dev-only W7 check. Compares a shared prop default with the first default registered
 * for the same key in the same context, not with the current value: joining a context
 * whose state has already changed is expected and stays silent.
 * @param {import('./Symbiote.js').Symbiote} component
 * @param {string} name
 * @param {any} value
 */
export function checkSharedDefault(component, name, value) {
  if (typeof value === 'function') return;
  let ctx = component.sharedCtx;
  let defaults = firstDefaults.get(ctx);
  if (!defaults) {
    defaults = new Map();
    firstDefaults.set(ctx, defaults);
  }
  if (!defaults.has(name)) {
    defaults.set(name, snapshot(value));
    return;
  }
  if (!isSameDefault(defaults.get(name), value)) {
    warnFor(component, 7, component.localName, name);
  }
}
