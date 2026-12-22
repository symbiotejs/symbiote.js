import { warnFor, warnMsg } from './warn.js';
import { DEFAULT_DESCRIPTION } from './webmcp-descriptor.js';
import { ownerSource } from './webmcp-owners.js';

/** Agents read every tool before they choose one. */
const TOOL_LIMIT = 50;
/** The name rule of the WebMCP specification. */
const VALID_NAME = /^[a-zA-Z0-9_.-]{1,128}$/;

let countPending = false;

/**
 * @param {any} owner
 * @param {{undescribed?: boolean}} item
 * @param {string} name
 * @param {any} description Text of the tool itself, without the component context.
 */
export function checkTool(owner, item, name, description) {
  if (!VALID_NAME.test(name)) {
    warnFor(ownerSource(owner), 20, name);
  }
  if (item.undescribed || !description || description === DEFAULT_DESCRIPTION) {
    warnFor(ownerSource(owner), 22, name);
  }
}

/**
 * Counts once for all the tools that register together.
 * @param {import('./PubSub.js').PubSub} tools
 */
export function checkToolCount(tools) {
  if (countPending) {
    return;
  }
  countPending = true;
  setTimeout(() => {
    countPending = false;
    let entries = Object.values(tools.store);
    if (entries.length <= TOOL_LIMIT) {
      return;
    }
    let counts = new Map();
    for (let { ownerName } of entries) {
      counts.set(ownerName, (counts.get(ownerName) || 0) + 1);
    }
    let [name, count] = [...counts].reduce((top, item) => item[1] > top[1] ? item : top);
    warnMsg(24, entries.length, name, count);
  });
}
