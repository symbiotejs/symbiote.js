import { DICT } from './dictionary.js';
import { parseProp } from './parseProp.js';
import { WEBMCP_DICT as MCP } from './webmcp-dictionary.js';

/**
 * @typedef {Object} MCPEventBinding
 * @property {string} prop
 * @property {string} key
 * @property {Element} el
 * @property {import('./Symbiote.js').Symbiote} [sourceOwner]
 */

export function isToolDescriptor(value) {
  return !!value?.[MCP.TOOL_DESCRIPTOR_MARKER];
}

function mcpToolMode(owner) {
  return !!(owner.mcpToolMode || owner.constructor?.mcpToolMode);
}

/** @param {any} owner @param {string} prop @param {string} key @param {Element} el */
function collectMcpEventHandler(owner, prop, key, el) {
  if (globalThis.__SYMBIOTE_SSR || !Object.hasOwn(MCP.TOOL_EVENTS, prop)
    || (!mcpToolMode(owner) && !isToolDescriptor(owner.$?.[key]))) {
    return;
  }
  let handlers = owner[MCP.EVENTS_KEY] ||= [];
  if (!handlers.some((item) => item.prop === prop && item.key === key && item.el === el)) {
    handlers.push({ prop, key, el });
  }
}

/**
 * Passes popup bindings (`^handler`) to the ancestors that own their handlers.
 * @param {any} owner
 * @returns {Set<any>} Ancestors to synchronize, including the previous ones.
 */
export function attachParentBindings(owner) {
  let targets = detachParentBindings(owner);
  let current = new Set();
  for (let { prop, key, el } of owner[MCP.EVENTS_KEY] || []) {
    let parsed = key.startsWith(DICT.PARENT_CTX_PX) ? parseProp(key, owner) : null;
    let target = parsed?.owner;
    if (!target || target === owner || !mcpToolMode(target)) {
      continue;
    }
    /** @type {Map<any, MCPEventBinding[]>} */
    let forwarded = target[MCP.FORWARDED_EVENTS_KEY] ||= new Map();
    if (!current.has(target)) {
      current.add(target);
      targets.add(target);
      forwarded.set(owner, []);
    }
    forwarded.get(owner).push({ prop, key: parsed.name, el, sourceOwner: owner });
  }
  owner[MCP.EVENT_TARGET_OWNERS_KEY] = current;
  return targets;
}

/**
 * @param {any} owner
 * @returns {Set<any>} Ancestors that lost bindings of this owner.
 */
export function detachParentBindings(owner) {
  let targets = parentBindingTargets(owner);
  for (let target of targets) {
    target[MCP.FORWARDED_EVENTS_KEY]?.delete(owner);
  }
  owner[MCP.EVENT_TARGET_OWNERS_KEY] = undefined;
  return targets;
}

/** @param {any} owner @returns {Set<any>} */
export function parentBindingTargets(owner) {
  return new Set(owner[MCP.EVENT_TARGET_OWNERS_KEY]);
}

/** @param {any} owner @returns {MCPEventBinding[]} */
export function eventBindings(owner) {
  return [
    ...(owner[MCP.EVENTS_KEY] || []),
    ...[...(owner[MCP.FORWARDED_EVENTS_KEY]?.values() || [])].flat(),
  ];
}

export const webMCPBindings = {
  beforeRender(owner) {
    owner[MCP.EVENTS_KEY] = [];
  },
  binding: collectMcpEventHandler,
  bindingValue(value, owner, prop) {
    return prop.startsWith('on') && isToolDescriptor(value)
      ? (event) => value.execute({}, owner, event)
      : value;
  },
  preserveBindings: mcpToolMode,
};
