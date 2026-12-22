import PubSub from './PubSub.js';
import Symbiote from './Symbiote.js';
import { extensions } from './extensions.js';
import { collectAutoTools } from './webmcp-auto.js';
import { attachParentBindings, detachParentBindings, isToolDescriptor, parentBindingTargets, webMCPBindings } from './webmcp-bindings.js';
import { textAttribute } from './webmcp-controls.js';
import { componentDescriptionOf } from './webmcp-descriptions.js';
import { descriptorsOf, imperativeTools, ToolDescriptor } from './webmcp-descriptor.js';
import { WEBMCP_DICT as MCP } from './webmcp-dictionary.js';
import { joinListScope, leaveListScope, ListScope, listScopeOf, scopesAround } from './webmcp-lists.js';
import { holdNativeTools } from './webmcp-native.js';
import { isElementOwner, ownerId, ownerToolName } from './webmcp-owners.js';
import {
  bindExecutor, createEntry, executeEntry, readOwnerEntry, REGISTRY_UID, registerTool, serializeEntry, setDiagnostic, shouldRegister,
  unregisterToolName, webMCPRegistry,
} from './webmcp-registry.js';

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

/** @typedef {import('./webmcp-descriptor.js').ToolCallOptions} ToolCallOptions */
/** @typedef {import('./webmcp-descriptor.js').ToolExecute} ToolExecute */
/** @typedef {import('./webmcp-descriptor.js').ToolDescriptorOptions} ToolDescriptorOptions */
/** @typedef {import('./webmcp-registry.js').WebMCPRegistryEntry} WebMCPRegistryEntry */

export { ToolDescriptor, webMCPRegistry };

/** @type {WeakMap<object, Array<{remove: Function}>>} */
let ownerDeps = new WeakMap();
/** @type {WeakSet<typeof Symbiote>} */
let installedClasses = new WeakSet();
/** @type {Set<object>} */
let pendingOwners = new Set();
/** @type {WeakMap<object, number>} */
let ownerVersions = new WeakMap();
/** @type {WeakMap<PubSub, object>} */
let localCtxOwners = new WeakMap();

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

function collectDesiredTools(owner) {
  let explicit = [...descriptorsOf(owner)].map(([key, descriptor]) => createExplicitDesired(owner, key, descriptor));
  return [...explicit, ...collectAutoTools(owner, syncWebMCPTools)];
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
