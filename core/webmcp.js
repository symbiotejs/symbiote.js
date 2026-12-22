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
import {
  differs, identifyRows, itemPath, joinListScope, leaveListScope, listInputSchema, ListScope, listScopeOf, pickRow, scopesAround, sharedHints,
  sortByPosition,
} from './webmcp-lists.js';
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
 * @property {'component' | 'context' | 'list'} ownerType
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
function ownerToolName(owner) {
  let name = ownerName(owner);
  let key = owner[DICT.ITEM_KEY_KEY] ?? owner[DICT.ITEM_INDEX_KEY];
  return key === undefined ? name : `${name}_${itemToolName(key)}`;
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
function componentDescriptionOf(owner, refresh = false) {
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

function withComponentDescription(desc, componentDescription) {
  if (!componentDescription) {
    return desc;
  }
  return `${desc}\n\nComponent context:\n${componentDescription}`;
}

/** @returns {'component' | 'context' | 'list'} */
function ownerType(owner) {
  if (owner instanceof ListScope) {
    return 'list';
  }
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

/** A name in use gets the id of the component or the key of the list, then a number. */
function resolveName({ baseName, key, instance }, ownerIdVal) {
  let tools = webMCPRegistry.store.tools;
  let available = (name) => {
    let entry = tools.has(name) ? tools.read(name) : null;
    return !entry || (entry.ownerId === ownerIdVal && entry.key === key);
  };
  let suffix = cleanIdentity(instance);
  let publicName = baseName;
  if (!available(publicName) && suffix) {
    baseName = publicName = `${baseName}_${suffix}`;
  }
  for (let idx = 2; !available(publicName); idx++) {
    publicName = `${baseName}-${idx}`;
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
  let publicName = current ? currentName : resolveName(item, ownerEntry.ownerId);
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
    instance: textAttribute(owner, 'id'),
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
      if (options && !(multiple ? value : [value]).every((item) => options.includes(item))) {
        throw new TypeError('Unknown or disabled select option.');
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

function controlMetadata(owner, { el, prop, key }) {
  let name = textAttribute(el, MCP.TOOL_NAME_ATTR);
  let description = textAttribute(el, MCP.TOOL_DESCRIPTION_ATTR);
  let label = controlLabel(el);
  let authoredKey = !owner.$?.[key]?.[DICT.GENERATED_HANDLER_KEY];
  let priority = description ? 4 : label ? 3 : name ? 2 : authoredKey ? 1 : 0;
  let input = autoControlInput(el, prop);
  if (!priority || !input) {
    return null;
  }
  return {
    name,
    title: textAttribute(el, MCP.TOOL_TITLE_ATTR),
    description,
    label,
    annotations: hintAttributes(el),
    inputSchema: input.inputSchema,
    // Bindings that share a handler share a tool; an operable control represents it first.
    priority: controlBlocker(el, prop) ? priority - 10 : priority,
  };
}

/**
 * Texts that differ between rows are listed in the description of the `item` input instead.
 * @param {import('./webmcp-lists.js').ToolBinding} main
 * @param {import('./webmcp-lists.js').ToolBinding[]} bindings
 */
function autoDescription({ owner, source, path, binding, metadata }, bindings) {
  let { el, key, sourceOwner } = binding;
  let operation = MCP.TOOL_EVENTS[binding.prop];
  let label = differs(bindings, 'label') ? '' : metadata.label;
  let text = differs(bindings, 'description') ? '' : metadata.description;
  let single = path === null;
  let id = single && textAttribute(el, 'id');
  let list = !single && listScopeOf(source)?.list;
  let component = single && textAttribute(owner, 'id');
  return [
    `${text || `${operation.description}: ${label || metadata.name || key}.`}\nEvent: ${operation.event}.`,
    el?.localName && `Control: <${el.localName}>${label ? ` ${JSON.stringify(label)}` : ''}.`,
    id && `ID: ${id}.`,
    list && `List: ${list}.`,
    `Component: <${ownerName(owner)}${component ? ` id="${component}"` : ''}>.`,
    sourceOwner && `Source binding: <${ownerName(sourceOwner)}>.`,
  ].filter(Boolean).join(' ');
}

/** @param {import('./webmcp-lists.js').ToolBinding} toolBinding */
function invokeBinding({ owner, binding }, input, options) {
  if (!owner.isConnected || !autoBindingAvailable(owner, binding)) {
    throw new Error('The control of this action is not available.');
  }
  let blocker = invocationBlocker(owner, binding);
  if (blocker) {
    throw new Error(`The action cannot run: ${blocker}.`);
  }
  let handler = owner.$?.[binding.key];
  if (isToolDescriptor(handler)) {
    return handler.execute({}, owner, undefined, options);
  }
  if (typeof handler !== 'function') {
    throw new Error(`Handler "${binding.key}" is not available on <${ownerName(owner)}>.`);
  }
  autoControlInput(binding.el, binding.prop).apply(input);
  let result = handler.call(owner, toolEvent(binding.el));
  return result?.then
    ? Promise.resolve(result).then((value) => handlerResponse(owner, value))
    : handlerResponse(owner, result);
}

/**
 * @param {string} key
 * @param {import('./webmcp-lists.js').ToolBinding[]} bindings One for every row, or a single one outside of lists.
 */
function createAutoDesired(key, bindings) {
  let main = bindings.reduce((best, item) => item.metadata.priority > best.metadata.priority ? item : best);
  let { owner, source, binding, metadata } = main;
  let rows = main.path === null ? null : identifyRows(bindings);
  let sourceSuffix = binding.sourceOwner ? `_${ownerName(source)}` : '';
  let publicName = metadata.name || `${binding.key}_in_${ownerName(owner)}${sourceSuffix}`;
  return {
    key: `auto:${key}`,
    baseName: publicName,
    instance: listScopeOf(source)?.instance ?? textAttribute(owner, 'id'),
    descriptor: new ToolDescriptor({
      name: publicName,
      title: differs(bindings, 'title') ? '' : metadata.title,
      description: autoDescription(main, bindings),
      inputSchema: rows ? listInputSchema(rows) : metadata.inputSchema,
      outputSchema: RESPONSE_SCHEMA,
      annotations: sharedHints(bindings),
      when: () => bindings.some((item) => autoBindingAvailable(item.owner, item.binding)),
      execute({ item, ...input }, _owner, _event, options) {
        return invokeBinding(rows ? pickRow(rows, item) : main, input, options);
      },
    }),
  };
}

function descriptorsOf(owner) {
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

/** Contexts used by the bindings get their own tools on the way. */
function localBindings(owner, seenCtx) {
  if (!(owner.mcpToolMode || owner.constructor?.mcpToolMode)) {
    return [];
  }
  let explicit = descriptorsOf(owner);
  return eventBindings(owner).filter((binding) => {
    if (explicit.has(binding.key) || !autoBindingAvailable(owner, binding)) {
      return false;
    }
    let parsed = parseProp(binding.key, owner);
    if (parsed?.scope === 'named' && parsed.ctx && !seenCtx.has(parsed.ctx)) {
      seenCtx.add(parsed.ctx);
      if (!webMCPRegistry.store.owners.has(ownerId(parsed.ctx))) {
        syncWebMCPTools(parsed.ctx);
      }
    }
    return parsed?.scope === 'local' && typeof owner.$?.[binding.key] === 'function';
  });
}

/** Inside lists, the tools belong to the list scope of the component. */
function handlerOwners(owner) {
  if (owner instanceof ListScope) {
    return [...owner.members];
  }
  return isElementOwner(owner) && !listScopeOf(owner) ? [owner] : [];
}

function collectAutoTools(owner) {
  /** @type {Map<string, Map<any, import('./webmcp-lists.js').ToolBinding>>} One control for each handler and source. */
  let handlers = new Map();
  let seenCtx = new Set();
  for (let handlerOwner of handlerOwners(owner)) {
    for (let binding of localBindings(handlerOwner, seenCtx)) {
      let metadata = controlMetadata(handlerOwner, binding);
      if (!metadata) {
        continue;
      }
      let source = binding.sourceOwner || handlerOwner;
      let place = binding.sourceOwner ? `@${ownerId(listScopeOf(source) || source)}` : '';
      let handlerKey = `${binding.key}${place}`;
      let sources = handlers.get(handlerKey) || new Map();
      handlers.set(handlerKey, sources);
      let current = sources.get(source);
      if (!current || current.metadata.priority < metadata.priority) {
        sources.set(source, {
          owner: handlerOwner,
          source,
          path: itemPath(source),
          binding,
          metadata,
        });
      }
    }
  }
  /** @type {Map<string, import('./webmcp-lists.js').ToolBinding[]>} Rows with their own tool names stay separate. */
  let groups = new Map();
  for (let [handlerKey, sources] of handlers) {
    for (let item of sources.values()) {
      let key = item.path !== null && item.metadata.name ? `${handlerKey}:${item.metadata.name}` : handlerKey;
      let group = groups.get(key) || [];
      groups.set(key, group);
      group.push(item);
    }
  }
  return [...groups].map(([key, bindings]) => createAutoDesired(key, sortByPosition(bindings)));
}

function collectDesiredTools(owner) {
  let explicit = [...descriptorsOf(owner)].map(([key, descriptor]) => createExplicitDesired(owner, key, descriptor));
  return [...explicit, ...collectAutoTools(owner)];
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
      let owners = new Set(pendingOwners);
      pendingOwners.clear();
      for (let owner of owners) {
        let scope = owner instanceof ListScope ? owner : listScopeOf(owner);
        if (scope) {
          scope.refreshed = false;
          owners.add(scope);
        }
      }
      syncOwners([...owners]);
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
    joinListScope(owner).forEach(scheduleOwnerSync);
    attachParentBindings(owner).forEach(scheduleOwnerSync);
  }
  syncOwners([owner], true);
}

/** Imperative tools are remembered and return with the next sync, as the component's own tools do. */
function disconnectOwner(owner) {
  pendingOwners.delete(owner);
  bumpOwnerVersion(owner);
  let scope = leaveListScope(owner);
  if (scope) {
    scheduleOwnerSync(scope);
  }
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
      for (let scope of scopesAround(item)) {
        if (scope.refreshed) continue;
        scope.refreshed = true;
        scheduleOwnerSync(scope);
        for (let member of scope.members) {
          parentBindingTargets(member).forEach(scheduleOwnerSync);
        }
      }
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
