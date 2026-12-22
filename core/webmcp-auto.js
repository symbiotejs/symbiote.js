import { DICT } from './dictionary.js';
import { parseProp } from './parseProp.js';
import { devState, warnFor } from './warn.js';
import { eventBindings, isToolDescriptor } from './webmcp-bindings.js';
import { controlBlocker, controlInput, controlLabel, formBlocker, hintAttributes, textAttribute } from './webmcp-controls.js';
import { descriptorsOf, ToolDescriptor } from './webmcp-descriptor.js';
import { WEBMCP_DICT as MCP } from './webmcp-dictionary.js';
import { handlerResponse, RESPONSE_SCHEMA, toolEvent } from './webmcp-invocation.js';
import { differs, identifyRows, itemPath, listInputSchema, ListScope, listScopeOf, pickRow, sharedHints, sortByPosition } from './webmcp-lists.js';
import { hasNativeFormTools } from './webmcp-native.js';
import { isElementOwner, ownerId, ownerName } from './webmcp-owners.js';
import { webMCPRegistry } from './webmcp-registry.js';

/** @typedef {import('./webmcp-lists.js').ToolBinding} ToolBinding */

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

function controlMetadata(owner, { el, prop, key }) {
  let name = textAttribute(el, MCP.TOOL_NAME_ATTR);
  let description = textAttribute(el, MCP.TOOL_DESCRIPTION_ATTR);
  let label = controlLabel(el);
  let authoredKey = !owner.$?.[key]?.[DICT.GENERATED_HANDLER_KEY];
  let priority = description ? 4 : label ? 3 : name ? 2 : authoredKey ? 1 : 0;
  let input = controlInput(el, prop);
  if (!priority && input && devState.devMode) {
    warnFor(el, 23, ownerName(owner), key, el?.localName, prop);
  }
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
 * @param {ToolBinding} main
 * @param {ToolBinding[]} bindings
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

/** @param {ToolBinding} toolBinding */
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
  controlInput(binding.el, binding.prop).apply(input);
  let result = handler.call(owner, toolEvent(binding.el));
  return result?.then
    ? Promise.resolve(result).then((value) => handlerResponse(owner, value))
    : handlerResponse(owner, result);
}

/**
 * @param {string} key
 * @param {ToolBinding[]} bindings One for every row, or a single one outside of lists.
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
    undescribed: !metadata.description && !metadata.label,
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

/** Contexts used by the bindings get their own tools on the way. */
function localBindings(owner, seenCtx, syncContext) {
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
        syncContext(parsed.ctx);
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

/**
 * Tools for the event bindings of a component, or of all the rows in a list.
 * @param {any} owner
 * @param {(ctx: any) => void} syncContext Registers the tools of a named context.
 */
export function collectAutoTools(owner, syncContext) {
  /** @type {Map<string, Map<any, ToolBinding>>} One control for each handler and source. */
  let handlers = new Map();
  let seenCtx = new Set();
  for (let handlerOwner of handlerOwners(owner)) {
    for (let binding of localBindings(handlerOwner, seenCtx, syncContext)) {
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
  /** @type {Map<string, ToolBinding[]>} Rows with their own tool names stay separate. */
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
