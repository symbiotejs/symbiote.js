import { isToolDescriptor } from './webmcp-bindings.js';
import { WEBMCP_DICT as MCP } from './webmcp-dictionary.js';

/**
 * @typedef {Object} ToolCallOptions
 * @property {AbortSignal} signal Aborts when the call is cancelled.
 */

/** @typedef {(args: any, owner: any, event: Event | undefined, options: ToolCallOptions) => any} ToolExecute */

/**
 * @typedef {Object} ToolDescriptorOptions
 * @property {string} [name]
 * @property {string | ((owner?: any) => string)} [title] Short label for browser interfaces.
 * @property {string | ((owner?: any) => string)} [description]
 * @property {Object | ((owner?: any) => Object)} [inputSchema]
 * @property {Object | ((owner?: any) => Object)} [outputSchema]
 * @property {ToolExecute} [execute]
 * @property {(owner?: any) => boolean} [when]
 * @property {string[]} [deps]
 * @property {string[]} [exposedTo]
 * @property {Object} [annotations]
 */

/** @type {WeakMap<object, Map<string, ToolDescriptor>>} */
export let imperativeTools = new WeakMap();

export const DEFAULT_DESCRIPTION = 'Symbiote WebMCP tool.';

export function emptySchema() {
  return {
    type: 'object',
    properties: {},
    additionalProperties: false,
  };
}

export class ToolDescriptor {
  /** @type {ToolExecute | undefined} */
  #fn;

  /** @param {ToolDescriptorOptions} options */
  constructor(options = {}) {
    this[MCP.TOOL_DESCRIPTOR_MARKER] = true;
    this.name = options.name;
    this.title = options.title;
    this.description = options.description || DEFAULT_DESCRIPTION;
    this.inputSchema = options.inputSchema || emptySchema();
    this.outputSchema = options.outputSchema;
    this.#fn = options.execute;
    this.when = options.when;
    this.deps = options.deps || [];
    this.exposedTo = options.exposedTo;
    this.annotations = options.annotations;
  }

  /**
   * @param {Object} [args]
   * @param {any} [owner]
   * @param {Event} [event]
   * @param {Partial<ToolCallOptions>} [options]
   * @returns {any}
   */
  execute(args = {}, owner, event, { signal = new AbortController().signal } = {}) {
    if (typeof this.#fn !== 'function') {
      throw new Error('ToolDescriptor requires an execute function.');
    }
    return this.#fn.call(owner, args || {}, owner, event, {
      signal,
    });
  }
}

export function descriptorsOf(owner) {
  let descriptors = new Map();
  let store = owner?.localCtx?.store || owner?.store || {};
  for (let key in store) {
    if (isToolDescriptor(store[key])) {
      descriptors.set(key, store[key]);
    }
  }
  for (let [key, descriptor] of imperativeTools.get(owner) || []) {
    descriptors.set(key, descriptor);
  }
  return descriptors;
}
