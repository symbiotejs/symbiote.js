import PubSub from './PubSub.js';
import Symbiote from './Symbiote.js';
import { warnMsg, warnFor } from './warn.js';
import { DICT } from './dictionary.js';
import { parseProp } from './parseProp.js';
import { extensions } from './extensions.js';
import { WEBMCP_DICT as MCP } from './webmcp-dictionary.js';
import {
  attachParentBindings, detachParentBindings, eventBindings, isToolDescriptor, parentBindingTargets, webMCPBindings,
} from './webmcp-bindings.js';
import { controlBlocker, controlLabel, formBlocker, hintAttributes, textAttribute } from './webmcp-controls.js';
import { errorResponse, handlerResponse, RESPONSE_SCHEMA, toolEvent, unavailableTool } from './webmcp-invocation.js';
import { hasNativeFormTools, hasNativeTools, holdNativeTools, registerNativeTool } from './webmcp-native.js';

/**
 * @typedef {Object} WebMCPToolResultText
 * @property {'text'} type
 * @property {string} text
 */

/**
 * @typedef {Object} WebMCPToolResult
 * @property {WebMCPToolResultText[]} [content]
 * @property {boolean} [isError]
 */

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

/**
 * @typedef {Object} WebMCPRegistryEntry
 * @property {string} name
 * @property {string} key
 * @property {string} ownerId
 * @property {'component' | 'context'} ownerType
 * @property {string} ownerName
 * @property {string} componentDescription
 * @property {string} [title]
 * @property {string} description
 * @property {Object} inputSchema
 * @property {Object} [outputSchema]
 * @property {Object} [annotations]
 * @property {boolean} active
 * @property {boolean} nativeActive
 */

const REGISTRY_UID = Symbol.for('symbiote.webmcp.registry');
let ownerIdCount = 0;

/** @type {WeakMap<object, (input: Object, options?: Partial<ToolCallOptions>) => any>} */
let toolExecutors = new WeakMap();

/** @type {WeakMap<object, Array<{remove: Function}>>} */
let ownerDeps = new WeakMap();
/** @type {WeakSet<typeof Symbiote>} */
let installedClasses = new WeakSet();
/** @type {Set<object>} */
let pendingOwners = new Set();
/** @type {WeakMap<object, number>} */
let ownerVersions = new WeakMap();
/** @type {WeakMap<object, string | Promise<string>>} */
let descriptionCache = new WeakMap();
/** @type {WeakMap<object, Map<string, ToolDescriptor>>} */
let imperativeTools = new WeakMap();
/** @type {WeakMap<PubSub, object>} */
let localCtxOwners = new WeakMap();

function isElementOwner(owner) {
  return typeof HTMLElement !== 'undefined' && owner instanceof HTMLElement;
}

function emptySchema() {
  return {
    type: 'object',
    properties: {},
    additionalProperties: false,
  };
}

function executeEntry(entry, input, options, name = entry?.name) {
  let executor = entry && toolExecutors.get(entry);
  if (!entry?.active || !executor) {
    return unavailableTool(name);
  }
  if (options?.signal?.aborted) {
    return errorResponse(options.signal.reason);
  }
  try {
    let result = executor(input || {}, options);
    return result?.then ? Promise.resolve(result).catch(errorResponse) : result;
  } catch (error) {
    return errorResponse(error);
  }
}

function deactivateEntry(entry) {
  entry.active = false;
  toolExecutors.delete(entry);
  entry.controller?.abort();
}

/**
 * @param {any} val
 * @returns {string}
 */
function cleanIdentity(val) {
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
function ownerName(owner) {
  return isElementOwner(owner)
    ? (owner.constructor?.is || owner.localName)
    : String(owner?.uid || 'pubsub-context');
}

/**
 * @param {any} owner
 * @returns {string}
 */
function ownerToolName(owner) {
  let name = ownerName(owner);
  if (!isElementOwner(owner)) {
    return name;
  }
  let identity = owner[DICT.ITEM_KEY_KEY] ?? owner[DICT.ITEM_INDEX_KEY];
  let clean = identity === undefined ? '' : cleanIdentity(identity);
  return clean ? `${name}_${clean}` : name;
}

/**
 * @param {any} sourceOwner
 * @returns {string}
 */
function sourceToolName(sourceOwner) {
  return sourceOwner && isElementOwner(sourceOwner)
    ? ownerToolName(sourceOwner)
    : '';
}

/**
 * @param {object} owner
 * @returns {number}
 */
function bumpOwnerVersion(owner) {
  let version = (ownerVersions.get(owner) || 0) + 1;
  ownerVersions.set(owner, version);
  return version;
}

/**
 * @param {object} owner
 * @param {number} version
 * @returns {boolean}
 */
function isCurrentOwnerVersion(owner, version) {
  return ownerVersions.get(owner) === version
    && (!isElementOwner(owner) || owner.isConnected);
}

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
  try {
    let desc = typeof source === 'function'
      ? source.call(owner)
      : source;
    if (desc?.then) {
      return desc
        .then((resolved) => resolved ? String(resolved) : '')
        .catch((e) => {
          setDiagnostic('lastError', e);
          return '';
        });
    }
    return desc ? String(desc) : '';
  } catch (e) {
    setDiagnostic('lastError', e);
    return '';
  }
}

/**
 * Reused by automatic syncs, so list and dependency updates do not repeat the work or requests behind it.
 * @param {any} owner
 * @param {boolean} [refresh]
 * @returns {string | Promise<string>}
 */
function componentDescriptionOf(owner, refresh = false) {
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

function withComponentDescription(desc, componentDescription) {
  if (!componentDescription) {
    return desc;
  }
  return `${desc}\n\nComponent context:\n${componentDescription}`;
}

/** @returns {'component' | 'context'} */
function ownerType(owner) {
  return isElementOwner(owner) ? 'component' : 'context';
}

function ownerId(owner) {
  if (!owner[MCP.OWNER_ID_KEY]) {
    owner[MCP.OWNER_ID_KEY] = `${ownerType(owner)}-${++ownerIdCount}`;
  }
  return owner[MCP.OWNER_ID_KEY];
}

function ensureNestedCtx(root, key, init = {}) {
  let ctx = root.store[key];
  if (!(ctx instanceof PubSub)) {
    ctx = new PubSub(init);
    root.add(key, ctx, true);
  }
  return ctx;
}

function setDiagnostic(key, value) {
  let diagnostics = webMCPRegistry.store.diagnostics;
  diagnostics.add(key, value, true);
}

/** Optional fields are present only when the author has set them. */
function serializeEntry(entry) {
  let fields = {
    name: entry.name,
    key: entry.key,
    ownerId: entry.ownerId,
    ownerType: entry.ownerType,
    ownerName: entry.ownerName,
    componentDescription: entry.componentDescription,
    description: entry.description,
    inputSchema: entry.inputSchema,
    active: entry.active,
    nativeActive: entry.nativeActive,
  };
  for (let key of ['title', 'outputSchema', 'annotations']) {
    if (entry[key] !== undefined) {
      fields[key] = entry[key];
    }
  }
  return fields;
}

/**
 * @param {ToolDescriptor} descriptor
 * @param {'title' | 'description' | 'inputSchema' | 'outputSchema'} key
 * @param {any} owner
 * @param {any} [errorValue] Used when the author's function throws.
 */
function readOption(descriptor, key, owner, errorValue) {
  let option = descriptor[key];
  try {
    return typeof option === 'function' ? option.call(owner, owner) : option;
  } catch (e) {
    setDiagnostic('lastError', e);
    return errorValue;
  }
}

function shouldRegister(descriptor, owner, toolName) {
  if (!descriptor.when) {
    return true;
  }
  try {
    return !!descriptor.when.call(owner, owner);
  } catch (e) {
    setDiagnostic('lastError', e);
    warnFor(owner, 17, toolName, e);
    return false;
  }
}

function resolveName(baseName, ownerIdVal, key) {
  let tools = webMCPRegistry.store.tools;
  let publicName = baseName;
  let idx = 2;
  while (tools.has(publicName)) {
    let entry = tools.read(publicName);
    if (entry?.ownerId === ownerIdVal && entry?.key === key) {
      return publicName;
    }
    publicName = `${baseName}-${idx++}`;
  }
  return publicName;
}

function unregisterToolName(publicName) {
  let tools = webMCPRegistry.store.tools;
  if (!tools.has(publicName)) {
    return;
  }
  let entry = tools.read(publicName);
  deactivateEntry(entry);
  tools.delete(publicName);
}

function exposeNatively(entry, exposedTo) {
  setDiagnostic('apiAvailable', hasNativeTools());
  registerNativeTool(entry, {
    name: entry.name,
    title: entry.title,
    description: entry.description,
    inputSchema: entry.inputSchema,
    outputSchema: entry.outputSchema,
    annotations: entry.annotations,
    exposedTo,
    execute: (input, options) => executeEntry(entry, input, options),
  }, (error) => {
    if (error) {
      setDiagnostic('lastError', error);
      warnMsg(18, entry.name, error);
    }
    webMCPRegistry.store.tools.notify(entry.name, entry);
  });
}

/** @returns {string | null} Null when the metadata cannot be compared. */
function metadataSignature(metadata, exposedTo) {
  try {
    return JSON.stringify([
      metadata,
      exposedTo,
    ]);
  } catch (e) {
    return null;
  }
}

function createEntry(owner, item, publicName, componentDescription) {
  let { descriptor } = item;
  let description = readOption(descriptor, 'description', owner, `WebMCP tool for ${ownerName(owner)}.`);
  let metadata = {
    title: readOption(descriptor, 'title', owner) || undefined,
    description: withComponentDescription(description, componentDescription),
    inputSchema: readOption(descriptor, 'inputSchema', owner) || emptySchema(),
    outputSchema: readOption(descriptor, 'outputSchema', owner) || undefined,
    annotations: descriptor.annotations,
  };
  return {
    name: publicName,
    baseName: item.baseName,
    key: item.key,
    ownerId: ownerId(owner),
    ownerType: ownerType(owner),
    ownerName: ownerName(owner),
    componentDescription,
    ...metadata,
    signature: metadataSignature(metadata, descriptor.exposedTo),
    active: false,
    nativeActive: false,
    controller: null,
  };
}

function readOwnerEntry(owner) {
  let owners = webMCPRegistry.store.owners;
  let id = ownerId(owner);
  return owners.has(id) ? owners.read(id) : {
    ownerId: id,
    ownerType: ownerType(owner),
    ownerName: ownerName(owner),
    toolsByKey: {},
  };
}

function bindExecutor(entry, owner, item) {
  toolExecutors.set(entry, (input, options) => {
    if ((isElementOwner(owner) && !owner.isConnected) || !shouldRegister(item.descriptor, owner, entry.name)) {
      return unavailableTool(entry.name);
    }
    return item.descriptor.execute(input, owner, undefined, options);
  });
}

/** Registers a tool, or keeps the current registration when its metadata is the same. */
function registerTool(owner, item, componentDescription) {
  let tools = webMCPRegistry.store.tools;
  let ownerEntry = readOwnerEntry(owner);
  let currentName = ownerEntry.toolsByKey[item.key];
  let current = currentName && tools.has(currentName) ? tools.read(currentName) : null;
  if (current && current.baseName !== item.baseName) {
    unregisterToolName(currentName);
    current = null;
  }
  let publicName = current ? currentName : resolveName(item.baseName, ownerEntry.ownerId, item.key);
  let entry = createEntry(owner, item, publicName, componentDescription);
  let unchanged = current?.active && current.signature && current.signature === entry.signature
    && (current.controller || !hasNativeTools());
  if (unchanged) {
    entry = current;
  } else {
    unregisterToolName(publicName);
    entry.active = true;
  }
  bindExecutor(entry, owner, item);
  if (!unchanged) {
    // Before the registry update: its subscribers can already remove the tool.
    exposeNatively(entry, item.descriptor.exposedTo);
    ownerEntry.toolsByKey[item.key] = publicName;
    webMCPRegistry.store.owners.add(ownerEntry.ownerId, ownerEntry, true);
    tools.add(publicName, entry, true);
  }
  return entry;
}

function createExplicitDesired(owner, key, descriptor) {
  let defaultName = isElementOwner(owner)
    ? `${key}_in_${ownerToolName(owner)}`
    : key;
  return {
    key,
    baseName: descriptor.name || defaultName,
    descriptor,
  };
}

function submissionForm(owner, binding) {
  let el = binding.el;
  if (binding.prop === 'onsubmit' && el?.localName === 'form') {
    return el;
  }
  // A separately bound submit control duplicates the form only when it uses
  // the same handler. Independent click operations keep their own tools.
  if (binding.prop === 'onclick' && ['button', 'input'].includes(el?.localName)
    && ['submit', 'image'].includes(el.type) && el.form?.onsubmit === owner.$?.[binding.key]) {
    return el.form;
  }
  return null;
}

function autoBindingAvailable(owner, binding) {
  let el = binding.el;
  if (!Object.hasOwn(MCP.TOOL_EVENTS, binding.prop) || el?.isConnected === false
    || binding.sourceOwner?.isConnected === false) {
    return false;
  }
  let form = submissionForm(owner, binding);
  if (form && textAttribute(form, MCP.TOOL_NAME_ATTR) && textAttribute(form, MCP.TOOL_DESCRIPTION_ATTR)) {
    if (hasNativeFormTools(form) || !form.hasAttribute(MCP.TOOL_AUTOSUBMIT_ATTR)) {
      return false;
    }
  }
  return true;
}

function invocationBlocker(owner, binding) {
  let el = binding.el;
  let form = submissionForm(owner, binding);
  return controlBlocker(el, binding.prop)
    || (form ? formBlocker(form, form === el ? undefined : el) : '');
}

function autoControlInput(el, prop) {
  let editing = prop === 'oninput' || prop === 'onchange';
  let supported = ['input', 'textarea', 'select'].includes(el?.localName);
  if (!editing || !supported) {
    return prop === 'oninput' ? null : { inputSchema: emptySchema(), apply() {} };
  }
  if (el.localName === 'input' && ['file', 'hidden', 'button', 'submit', 'reset', 'image'].includes(el.type)) {
    return null;
  }
  let checked = el.localName === 'input' && ['checkbox', 'radio'].includes(el.type);
  let multiple = el.localName === 'select' && el.multiple;
  let numeric = el.localName === 'input' && ['number', 'range'].includes(el.type);
  let property = checked ? 'checked' : 'value';
  let type = checked ? 'boolean' : multiple ? 'array' : numeric ? ['string', 'number'] : 'string';
  let field = { type, description: checked ? 'Checked state to apply to the control.' : 'Value to insert into the control.' };
  let options = el.localName === 'select'
    ? Array.from(el.options).filter((option) => !option.disabled && !option.parentElement?.disabled).map((option) => option.value)
    : null;
  let valueSchema = multiple ? { ...field, items: { type: 'string', enum: options } }
    : options ? { ...field, enum: options } : field;
  return {
    inputSchema: {
      ...emptySchema(),
      properties: { [property]: valueSchema },
      required: prop === 'oninput' ? [property] : [],
    },
    apply(args) {
      if (!Object.hasOwn(args, property)) {
        if (prop === 'oninput') {
          throw new TypeError(`Input tool requires "${property}".`);
        }
        return;
      }
      let value = args[property];
      let valid = checked ? typeof value === 'boolean'
        : multiple ? Array.isArray(value) && value.every((item) => typeof item === 'string')
        : typeof value === 'string' || (numeric && typeof value === 'number' && Number.isFinite(value));
      if (!valid) {
        throw new TypeError(`Invalid control "${property}".`);
      }
      // Check current options, since a tool can outlive a change to the select.
      if (options) {
        let allowed = Array.from(el.options).filter((option) => !option.disabled && !option.parentElement?.disabled).map((option) => option.value);
        if (!(multiple ? value : [value]).every((item) => allowed.includes(item))) {
          throw new TypeError('Unknown or disabled select option.');
        }
      }
      if (multiple) {
        for (let option of el.options) {
          option.selected = value.includes(option.value);
        }
      } else {
        let previous = el[property];
        el[property] = checked ? value : String(value);
        if (!checked && el.value !== String(value)) {
          el[property] = previous;
          throw new TypeError('The control cannot accept this value.');
        }
      }
    },
  };
}

function autoMetadata(owner, binding) {
  let el = binding.el;
  let operation = MCP.TOOL_EVENTS[binding.prop];
  let name = textAttribute(el, MCP.TOOL_NAME_ATTR);
  let description = textAttribute(el, MCP.TOOL_DESCRIPTION_ATTR);
  let label = controlLabel(el);
  let handler = owner.$?.[binding.key];
  let authoredKey = !handler?.[DICT.GENERATED_HANDLER_KEY];
  let priority = description ? 4 : label ? 3 : name ? 2 : authoredKey ? 1 : 0;
  let input = autoControlInput(el, binding.prop);
  if (!priority || !input) {
    return null;
  }
  description ||= `${operation.description}: ${label || name || binding.key}.`;
  let control = el?.localName ? ` Control: <${el.localName}>${label ? ` ${JSON.stringify(label)}` : ''}.` : '';
  let id = textAttribute(el, 'id');
  description += `\nEvent: ${operation.event}.${control}${id ? ` ID: ${id}.` : ''} Component: <${ownerToolName(owner)}>.`;
  if (controlBlocker(el, binding.prop)) {
    // Bindings that share a handler share a tool; an operable control represents it first.
    priority -= 10;
  }
  return {
    name,
    title: textAttribute(el, MCP.TOOL_TITLE_ATTR),
    description,
    annotations: hintAttributes(el),
    priority,
    ...input,
  };
}

function createAutoDesired(owner, key, eventBinding, metadata) {
  let tagName = ownerName(owner);
  let toolOwnerName = ownerToolName(owner);
  let sourceName = sourceToolName(eventBinding?.sourceOwner);
  let sourceSuffix = sourceName ? `_${sourceName}` : '';
  let publicName = metadata.name || `${key}_in_${toolOwnerName}${sourceSuffix}`;
  let sourceDescription = sourceName ? ` Source binding: <${sourceName}>.` : '';
  let descriptor = new ToolDescriptor({
    name: publicName,
    title: metadata.title,
    description: `${metadata.description}${sourceDescription}`,
    inputSchema: metadata.inputSchema,
    outputSchema: RESPONSE_SCHEMA,
    annotations: metadata.annotations,
    when: () => autoBindingAvailable(owner, eventBinding),
    execute: (input, _owner, _event, options) => {
      let blocker = invocationBlocker(owner, eventBinding);
      if (blocker) {
        throw new Error(`The action cannot run: ${blocker}.`);
      }
      let handler = owner.$?.[key];
      if (isToolDescriptor(handler)) {
        return handler.execute({}, owner, undefined, options);
      }
      if (typeof handler !== 'function') {
        throw new Error(`Handler "${key}" is not available on <${tagName}>.`);
      }
      metadata.apply(input);
      let result = handler.call(owner, toolEvent(eventBinding.el));
      return result?.then
        ? Promise.resolve(result).then((value) => handlerResponse(owner, value))
        : handlerResponse(owner, result);
    },
  });
  return {
    key: sourceName ? `auto:${key}@${sourceName}` : `auto:${key}`,
    baseName: publicName,
    priority: metadata.priority,
    descriptor,
  };
}

function collectDescriptorTools(owner) {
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
  return [...descriptors].map(([key, descriptor]) => createExplicitDesired(owner, key, descriptor));
}

function collectAutoTools(owner, explicitKeys) {
  if (!isElementOwner(owner) || !(owner.mcpToolMode || owner.constructor?.mcpToolMode)) {
    return [];
  }
  let result = new Map();
  let seenCtx = new Set();
  for (let item of eventBindings(owner)) {
    if (!autoBindingAvailable(owner, item)) {
      continue;
    }
    if (item.sourceOwner && (!item.sourceOwner.isConnected || explicitKeys.has(item.key))) {
      continue;
    }
    let sourceName = sourceToolName(item.sourceOwner);
    let toolKey = sourceName ? `${item.key}@${sourceName}` : item.key;
    if (explicitKeys.has(item.key)) {
      continue;
    }
    let parsed = parseProp(item.key, owner);
    if (parsed?.scope === 'named' && parsed.ctx && !seenCtx.has(parsed.ctx)) {
      seenCtx.add(parsed.ctx);
      if (!webMCPRegistry.store.owners.has(ownerId(parsed.ctx))) {
        syncWebMCPTools(parsed.ctx);
      }
    }
    if (parsed?.scope !== 'local' || typeof owner.$?.[item.key] !== 'function') {
      continue;
    }
    let metadata = autoMetadata(owner, item);
    if (metadata && (!result.has(toolKey) || result.get(toolKey).priority < metadata.priority)) {
      result.set(toolKey, createAutoDesired(owner, item.key, item, metadata));
    }
  }
  return [...result.values()];
}

function collectDesiredTools(owner) {
  let explicit = collectDescriptorTools(owner);
  let explicitKeys = new Set(explicit.map((item) => item.key));
  let auto = collectAutoTools(owner, explicitKeys);
  return [...explicit, ...auto];
}

function clearDeps(owner) {
  let subs = ownerDeps.get(owner);
  if (subs) {
    for (let sub of subs) {
      sub.remove();
    }
    ownerDeps.delete(owner);
  }
}

function addDepSub(owner, dep) {
  let sub;
  if (!isElementOwner(owner) && dep.includes('/')) {
    let slashIdx = dep.indexOf('/');
    let ctx = PubSub.getCtx(dep.slice(0, slashIdx), false);
    sub = ctx?.sub(dep.slice(slashIdx + 1), () => scheduleOwnerSync(owner), false);
  } else {
    sub = owner.sub(dep, () => scheduleOwnerSync(owner), false);
  }
  if (!sub) {
    return;
  }
  let subs = ownerDeps.get(owner) || [];
  subs.push(sub);
  ownerDeps.set(owner, subs);
}

function setupDeps(owner, desired) {
  clearDeps(owner);
  let seen = new Set();
  for (let item of desired) {
    for (let dep of item.descriptor.deps || []) {
      if (seen.has(dep)) continue;
      seen.add(dep);
      addDepSub(owner, dep);
    }
  }
}

function scheduleOwnerSync(owner) {
  if (!pendingOwners.size) {
    queueMicrotask(() => {
      let owners = [...pendingOwners];
      pendingOwners.clear();
      syncOwners(owners);
    });
  }
  pendingOwners.add(owner);
}

export class ToolDescriptor {
  /** @type {ToolExecute | undefined} */
  #fn;

  /** @param {ToolDescriptorOptions} options */
  constructor(options = {}) {
    this[MCP.TOOL_DESCRIPTOR_MARKER] = true;
    this.name = options.name;
    this.title = options.title;
    this.description = options.description || 'Symbiote WebMCP tool.';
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

export const webMCPRegistry = (() => {
  let existing = PubSub.getCtx(REGISTRY_UID, false);
  let root = existing || PubSub.registerCtx({}, REGISTRY_UID);
  ensureNestedCtx(root, 'tools');
  ensureNestedCtx(root, 'owners');
  ensureNestedCtx(root, 'diagnostics', {
    apiAvailable: false,
    lastError: null,
  });
  return root;
})();

/**
 * Adds a tool to an owner. It stays until `unregisterWebMCPTools(owner)`.
 * @param {any} owner
 * @param {string} key
 * @param {ToolDescriptor} descriptor
 * @returns {(WebMCPRegistryEntry & {controller: AbortController | null}) | Promise<WebMCPRegistryEntry & {controller: AbortController | null}>}
 */
export function registerWebMCPTool(owner, key, descriptor) {
  let descriptors = imperativeTools.get(owner) || new Map();
  imperativeTools.set(owner, descriptors.set(key, descriptor));
  // Subscribes to the descriptor's deps together with the other tools of the owner.
  scheduleOwnerSync(owner);
  let item = createExplicitDesired(owner, key, descriptor);
  let register = (componentDescription) => {
    let registrable = imperativeTools.get(owner)?.get(key) === descriptor
      && (!isElementOwner(owner) || owner.isConnected)
      && shouldRegister(descriptor, owner, item.baseName);
    return registrable
      ? registerTool(owner, item, componentDescription)
      : createEntry(owner, item, item.baseName, componentDescription);
  };
  let description = componentDescriptionOf(owner);
  if (typeof description === 'string') {
    return register(description);
  }
  let registered = description.then(register);
  holdNativeTools(registered);
  return registered;
}

/**
 * Removes tools that are gone, hidden or renamed, and points the others at their current controls.
 * @returns {Array<{key: string, baseName: string, descriptor: ToolDescriptor}>} Tools to register.
 */
function releaseOutdatedTools(owner, desired) {
  let visible = desired.filter((item) => shouldRegister(item.descriptor, owner, item.baseName));
  let items = new Map(visible.map((item) => [item.key, item]));
  let { tools, owners } = webMCPRegistry.store;
  let ownerEntry = readOwnerEntry(owner);
  for (let [key, name] of Object.entries(ownerEntry.toolsByKey)) {
    let entry = tools.has(name) ? tools.read(name) : null;
    let item = items.get(key);
    if (entry && entry.baseName === item?.baseName) {
      bindExecutor(entry, owner, item);
    } else {
      unregisterToolName(name);
      delete ownerEntry.toolsByKey[key];
    }
  }
  if (!visible.length && owners.has(ownerEntry.ownerId)) {
    owners.delete(ownerEntry.ownerId);
  }
  return visible;
}

/**
 * Names are released for the whole batch before any tool registers, so list items can exchange them.
 * @param {any[]} owners
 * @param {boolean} [refreshDescription]
 */
function syncOwners(owners, refreshDescription = false) {
  let ready = [];
  for (let owner of owners) {
    if (isElementOwner(owner)) {
      if (!owner.isConnected) {
        disconnectOwner(owner);
        continue;
      }
      localCtxOwners.set(owner.localCtx, owner);
    }
    let version = bumpOwnerVersion(owner);
    let desired = collectDesiredTools(owner);
    setupDeps(owner, desired);
    let visible = releaseOutdatedTools(owner, desired);
    let description = componentDescriptionOf(owner, refreshDescription);
    if (typeof description === 'string') {
      ready.push({
        owner,
        visible,
        description,
      });
      continue;
    }
    let registered = description.then((text) => {
      if (isCurrentOwnerVersion(owner, version)) {
        releaseOutdatedTools(owner, desired).forEach((item) => registerTool(owner, item, text));
      }
    }).catch((e) => setDiagnostic('lastError', e));
    if (visible.length) {
      holdNativeTools(registered);
    }
  }
  for (let { owner, visible, description } of ready) {
    visible.forEach((item) => registerTool(owner, item, description));
  }
}

/** @param {any} owner */
export function syncWebMCPTools(owner) {
  if (!owner) return;
  pendingOwners.delete(owner);
  if (isElementOwner(owner) && owner.isConnected) {
    attachParentBindings(owner).forEach(scheduleOwnerSync);
  }
  syncOwners([owner], true);
}

/** Imperative tools are remembered and return with the next sync, as the component's own tools do. */
function disconnectOwner(owner) {
  pendingOwners.delete(owner);
  bumpOwnerVersion(owner);
  detachParentBindings(owner).forEach(scheduleOwnerSync);
  clearDeps(owner);
  let id = ownerId(owner);
  let owners = webMCPRegistry.store.owners;
  if (!owners.has(id)) {
    return;
  }
  Object.values(owners.read(id).toolsByKey).forEach(unregisterToolName);
  owners.delete(id);
}

/** @param {any} owner */
export function unregisterWebMCPTools(owner) {
  if (!owner) return;
  imperativeTools.delete(owner);
  disconnectOwner(owner);
}

/** @returns {WebMCPRegistryEntry[]} */
export function getActiveWebMCPTools() {
  let tools = webMCPRegistry.store.tools.store;
  return Object.keys(tools).map((name) => serializeEntry(tools[name]));
}

/**
 * Invoke a currently registered tool without requiring native browser WebMCP.
 * Input validation and transport authorization belong to the caller.
 * @param {string} name
 * @param {Object} [input]
 * @param {Partial<ToolCallOptions>} [options]
 * @returns {any | Promise<any>}
 */
export function executeWebMCPTool(name, input = {}, options = {}) {
  let tools = webMCPRegistry.store.tools;
  return executeEntry(tools.has(name) ? tools.read(name) : undefined, input, options, name);
}

/** @param {typeof Symbiote} [SymbioteClass] */
export function installWebMCP(SymbioteClass = Symbiote) {
  if (installedClasses.has(SymbioteClass)) {
    return;
  }
  installedClasses.add(SymbioteClass);
  globalThis[MCP.SYNC_OWNER_KEY] = syncWebMCPTools;
  globalThis[MCP.UNREGISTER_OWNER_KEY] = unregisterWebMCPTools;
  extensions.set('webmcp', {
    ...webMCPBindings,
    syncOwner: syncWebMCPTools,
    disconnectOwner,
    itemChanged(item) {
      scheduleOwnerSync(item);
      parentBindingTargets(item).forEach(scheduleOwnerSync);
    },
    contextRegistered(ctx, uid) {
      if (uid !== REGISTRY_UID) syncWebMCPTools(ctx);
    },
    contextDeleted(ctx, uid) {
      if (uid !== REGISTRY_UID) unregisterWebMCPTools(ctx);
    },
    contextChanged(ctx, prop) {
      let owner = ctx.uid ? ctx : localCtxOwners.get(ctx);
      if (!owner || ctx === webMCPRegistry) {
        return;
      }
      let registered = webMCPRegistry.store.owners.store[owner[MCP.OWNER_ID_KEY]];
      if (isToolDescriptor(ctx.store[prop]) || registered?.toolsByKey[prop]) {
        owner === ctx ? syncWebMCPTools(ctx) : scheduleOwnerSync(owner);
      }
    },
  });
}

installWebMCP(Symbiote);

export default {
  ToolDescriptor,
  installWebMCP,
  webMCPRegistry,
  registerWebMCPTool,
  unregisterWebMCPTools,
  syncWebMCPTools,
  getActiveWebMCPTools,
  executeWebMCPTool,
};
