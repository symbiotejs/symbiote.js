import { DICT } from './dictionary.js';

/**
 * @typedef {Object} ToolBinding
 * @property {any} owner Component that owns the handler.
 * @property {any} source Component that contains the control.
 * @property {string | null} path List item of the source, or null outside of lists.
 * @property {import('./webmcp-bindings.js').MCPEventBinding} binding
 * @property {any} metadata
 */

/** Owns the automatic tools shared by the same component of every row in a list. */
export class ListScope {
  /** @type {Set<any>} */
  members = new Set();

  /** Item changes are already passed to the owners of forwarded handlers. */
  refreshed = false;

  /**
   * @param {string} tag
   * @param {string} list State key of the list, or the path of nested ones.
   * @param {boolean} repeated Whether the row has the same component before this one.
   */
  constructor(tag, list, repeated) {
    this.tag = tag;
    this.list = list;
    this.instance = repeated ? '' : list;
  }
}

/** @type {WeakMap<Node, Map<string, ListScope>>} Scopes by the container of the outermost list. */
let containerScopes = new WeakMap();
/** @type {WeakMap<object, ListScope>} */
let memberScopes = new WeakMap();

function parentOf(node) {
  return node.nodeType === 11 ? node.host : node.parentNode;
}

/** The attribute is still there in server markup that is not processed yet. */
function listKey(container) {
  return container?.[DICT.LIST_DATA_KEY] ?? container?.getAttribute?.(DICT.LIST_ATTR);
}

function closestRow(node) {
  while (node && typeof listKey(node.parentNode) !== 'string') {
    node = parentOf(node);
  }
  return node || null;
}

/** @returns {any[]} Rows around the element including itself, the outermost first. */
function rowsAround(el) {
  let rows = [];
  for (let row = closestRow(el); row; row = closestRow(parentOf(row))) {
    rows.unshift(row);
  }
  return rows;
}

function rowKey(row) {
  return String(row[DICT.ITEM_KEY_KEY] ?? row[DICT.ITEM_INDEX_KEY] ?? [...row.parentNode.children].indexOf(row));
}

/**
 * @param {any} el
 * @returns {string | null} Key or index of the row, after those of the rows around it: `alpha/1`.
 */
export function itemPath(el) {
  let rows = rowsAround(el);
  return rows.length ? rows.map(rowKey).join('/') : null;
}

/** Tells apart several components of one type inside a row. */
function positionInRow(row, el) {
  return row === el ? 0 : [...row.querySelectorAll(el.localName)]
    .filter((item) => closestRow(item) === row)
    .indexOf(el);
}

/**
 * @param {any} el
 * @returns {ListScope | undefined} Scope to synchronize, when there was one.
 */
export function leaveListScope(el) {
  let scope = memberScopes.get(el);
  scope?.members.delete(el);
  memberScopes.delete(el);
  return scope;
}

/**
 * @param {any} el Connected component.
 * @returns {ListScope[]} Scopes to synchronize.
 */
export function joinListScope(el) {
  let rows = rowsAround(el);
  let previous = memberScopes.get(el);
  if (!rows.length) {
    leaveListScope(el);
    return previous ? [previous] : [];
  }
  let container = rows[0].parentNode;
  let lists = rows.map((row) => listKey(row.parentNode));
  let position = positionInRow(rows.at(-1), el);
  let id = JSON.stringify([...lists, el.localName, position]);
  let scopes = containerScopes.get(container) || new Map();
  containerScopes.set(container, scopes);
  let scope = scopes.get(id) || new ListScope(el.constructor.is || el.localName, lists.join('/'), position > 0);
  scopes.set(id, scope);
  if (scope !== previous) {
    leaveListScope(el);
    scope.members.add(el);
    memberScopes.set(el, scope);
  }
  return previous && previous !== scope ? [previous, scope] : [scope];
}

/** @param {any} el @returns {ListScope | undefined} */
export function listScopeOf(el) {
  return memberScopes.get(el);
}

/** @param {any} row @returns {ListScope[]} Scopes with item paths that can include this row. */
export function scopesAround(row) {
  return [...(containerScopes.get(rowsAround(row)[0]?.parentNode)?.values() || [])];
}

/** Page order, so that synchronizing one row does not change the tool. */
export function sortByPosition(bindings) {
  return bindings.sort((a, b) => a.source.compareDocumentPosition(b.source) & 4 ? -1 : 1);
}

/**
 * Rows can repeat a key, so every next one gets a number.
 * @param {ToolBinding[]} bindings
 * @returns {Map<string, ToolBinding>}
 */
export function identifyRows(bindings) {
  let rows = new Map();
  for (let item of bindings) {
    let id = item.path;
    for (let idx = 2; rows.has(id); idx++) {
      id = `${item.path}#${idx}`;
    }
    rows.set(id, item);
  }
  return rows;
}

/**
 * The row can already show another item, because tools are synchronized after the state.
 * @param {Map<string, ToolBinding>} rows
 * @param {any} item
 * @returns {ToolBinding}
 */
export function pickRow(rows, item) {
  if (item === undefined && rows.size > 1) {
    throw new TypeError('Choose a row with "item".');
  }
  let id = item === undefined ? [...rows.keys()][0] : String(item);
  let row = rows.get(id);
  if (!row?.source.isConnected || itemPath(row.source) !== row.path) {
    throw new Error(`"${id}" is not in the list. Read the tool again to get the current items.`);
  }
  return row;
}

/**
 * @param {ToolBinding[]} bindings
 * @param {string} field
 */
export function differs(bindings, field) {
  return bindings.some(({ metadata }) => metadata[field] !== bindings[0].metadata[field]);
}

/** Hints that ask for caution apply when any row has them, `readOnlyHint` when all rows do. */
export function sharedHints(bindings) {
  let hints = bindings.map(({ metadata }) => metadata.annotations || {});
  let shared = {
    readOnlyHint: hints.every((item) => item.readOnlyHint),
    consequentialHint: hints.some((item) => item.consequentialHint),
    untrustedContentHint: hints.some((item) => item.untrustedContentHint),
  };
  let active = Object.entries(shared).filter(([, value]) => value);
  return active.length ? Object.fromEntries(active) : undefined;
}

/**
 * Accepts what any row accepts; the control of the chosen row checks the value again.
 * @param {Map<string, ToolBinding>} rows
 */
export function listInputSchema(rows) {
  let bindings = [...rows.values()];
  let schemas = bindings.map(({ metadata }) => metadata.inputSchema);
  let properties = {};
  for (let schema of schemas) {
    for (let [name, field] of Object.entries(schema.properties)) {
      properties[name] ||= structuredClone(field);
      let known = properties[name].enum || properties[name].items?.enum;
      let options = field.enum || field.items?.enum || [];
      known?.push(...options.filter((option) => !known.includes(option)));
    }
  }
  let required = schemas.map((schema) => schema.required || []);
  let text = ['description', 'label'].find((field) => differs(bindings, field));
  let texts = text ? ` ${[...rows].map(([id, { metadata }]) => `${id}: ${metadata[text]}`).join('; ')}.` : '';
  return {
    ...schemas[0],
    properties: {
      item: {
        type: 'string',
        enum: [...rows.keys()],
        description: `List item to act on.${texts}`,
      },
      ...properties,
    },
    required: [
      ...(rows.size > 1 ? ['item'] : []),
      ...required[0].filter((name) => required.every((names) => names.includes(name))),
    ],
  };
}
