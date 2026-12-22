import PubSub from './PubSub.js';
import { devState, warnMsg, warnFor } from './warn.js';
import { checkTool, checkToolCount } from './webmcp-checks.js';
import { emptySchema } from './webmcp-descriptor.js';
import { errorResponse, unavailableTool } from './webmcp-invocation.js';
import { hasNativeTools, registerNativeTool } from './webmcp-native.js';
import { cleanIdentity, isElementOwner, ownerId, ownerName, ownerSource, ownerType } from './webmcp-owners.js';

/** @typedef {import('./webmcp-descriptor.js').ToolCallOptions} ToolCallOptions */
/** @typedef {import('./webmcp-descriptor.js').ToolDescriptor} ToolDescriptor */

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

export const REGISTRY_UID = Symbol.for('symbiote.webmcp.registry');

/** @type {WeakMap<object, (input: Object, options?: Partial<ToolCallOptions>) => any>} */
let toolExecutors = new WeakMap();

function ensureNestedCtx(root, key, init = {}) {
  let ctx = root.store[key];
  if (!(ctx instanceof PubSub)) {
    ctx = new PubSub(init);
    root.add(key, ctx, true);
  }
  return ctx;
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

export function setDiagnostic(key, value) {
  let diagnostics = webMCPRegistry.store.diagnostics;
  diagnostics.add(key, value, true);
}

export function executeEntry(entry, input, options, name = entry?.name) {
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

/** Optional fields are present only when the author has set them. */
export function serializeEntry(entry) {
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
 * @param {any} owner
 * @param {string} name Tool or component.
 * @param {string} option
 * @param {any} error
 */
export function reportFailedOption(owner, name, option, error) {
  setDiagnostic('lastError', error);
  warnFor(ownerSource(owner), 19, name, option, error);
}

/**
 * @param {ToolDescriptor} descriptor
 * @param {'title' | 'description' | 'inputSchema' | 'outputSchema'} key
 * @param {any} owner
 * @param {string} name
 * @param {any} [errorValue] Used when the author's function throws.
 */
function readOption(descriptor, key, owner, name, errorValue) {
  let option = descriptor[key];
  try {
    return typeof option === 'function' ? option.call(owner, owner) : option;
  } catch (e) {
    reportFailedOption(owner, name, key, e);
    return errorValue;
  }
}

export function shouldRegister(descriptor, owner, toolName) {
  if (!descriptor.when) {
    return true;
  }
  try {
    return !!descriptor.when.call(owner, owner);
  } catch (e) {
    setDiagnostic('lastError', e);
    warnFor(ownerSource(owner), 17, toolName, e);
    return false;
  }
}

/** A name in use gets the id of the component or the key of the list, then a number. */
function resolveName({ baseName, key, instance }, owner) {
  let tools = webMCPRegistry.store.tools;
  let available = (name) => {
    let entry = tools.has(name) ? tools.read(name) : null;
    return !entry || (entry.ownerId === ownerId(owner) && entry.key === key);
  };
  let suffix = cleanIdentity(instance);
  let publicName = baseName;
  if (!available(publicName) && suffix) {
    baseName = publicName = `${baseName}_${suffix}`;
  }
  for (let idx = 2; !available(publicName); idx++) {
    publicName = `${baseName}-${idx}`;
  }
  if (publicName !== baseName && devState.devMode) {
    warnFor(ownerSource(owner), 21, baseName, ownerName(owner), publicName);
  }
  return publicName;
}

export function unregisterToolName(publicName) {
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

function withComponentDescription(desc, componentDescription) {
  if (!componentDescription) {
    return desc;
  }
  return `${desc}\n\nComponent context:\n${componentDescription}`;
}

export function createEntry(owner, item, publicName, componentDescription) {
  let { descriptor } = item;
  let description = readOption(descriptor, 'description', owner, publicName, `WebMCP tool for ${ownerName(owner)}.`);
  if (devState.devMode) {
    checkTool(owner, item, publicName, description);
  }
  let metadata = {
    title: readOption(descriptor, 'title', owner, publicName) || undefined,
    description: withComponentDescription(description, componentDescription),
    inputSchema: readOption(descriptor, 'inputSchema', owner, publicName) || emptySchema(),
    outputSchema: readOption(descriptor, 'outputSchema', owner, publicName) || undefined,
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

export function readOwnerEntry(owner) {
  let owners = webMCPRegistry.store.owners;
  let id = ownerId(owner);
  return owners.has(id) ? owners.read(id) : {
    ownerId: id,
    ownerType: ownerType(owner),
    ownerName: ownerName(owner),
    toolsByKey: {},
  };
}

export function bindExecutor(entry, owner, item) {
  toolExecutors.set(entry, (input, options) => {
    if ((isElementOwner(owner) && !owner.isConnected) || !shouldRegister(item.descriptor, owner, entry.name)) {
      return unavailableTool(entry.name);
    }
    return item.descriptor.execute(input, owner, undefined, options);
  });
}

/** Registers a tool, or keeps the current registration when its metadata is the same. */
export function registerTool(owner, item, componentDescription) {
  let tools = webMCPRegistry.store.tools;
  let ownerEntry = readOwnerEntry(owner);
  let currentName = ownerEntry.toolsByKey[item.key];
  let current = currentName && tools.has(currentName) ? tools.read(currentName) : null;
  if (current && current.baseName !== item.baseName) {
    unregisterToolName(currentName);
    current = null;
  }
  let publicName = current ? currentName : resolveName(item, owner);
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
    if (devState.devMode) {
      checkToolCount(tools);
    }
  }
  return entry;
}
