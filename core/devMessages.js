import { isBrowserConsole } from './warn.js';

globalThis.__SYMBIOTE_DEV_MODE = true;

// CSS styles for browser console
let S = {
  badge: 'background:#7c3aed;color:#fff;border-radius:3px;padding:1px 4px;font-weight:bold',
  code: 'background:#f59e0b;color:#000;border-radius:3px;padding:1px 4px;font-weight:bold',
  errCode: 'background:#ef4444;color:#fff;border-radius:3px;padding:1px 4px;font-weight:bold',
  tag: 'color:#7c3aed;font-weight:bold',
  dim: 'color:#888',
  reset: 'color:inherit',
};

let DOCS = 'https://github.com/symbiotejs/symbiote.js/blob/main/docs/dev-mode.md';

/**
 * @param {string} code - e.g. 'W1' or 'E15'
 * @param {string} body - message body
 * @param {string} [tag] - component tag name
 */
function fmt(code, body, tag) {
  let link = `${DOCS}#${code.toLowerCase()}`;
  if (!isBrowserConsole()) {
    return `[Symbiote ${code}]${tag ? ` <${tag}>:` : ''} ${body}\n→ ${link}`;
  }
  let isErr = code.startsWith('E');
  let parts = `%c Symbiote %c ${code} %c`;
  let styles = [S.badge, isErr ? S.errCode : S.code, S.reset];
  if (tag) {
    parts += ` %c<${tag}>%c`;
    styles.push(S.tag, S.reset);
  }
  parts += ` ${body}\n%c→ ${link}`;
  styles.push(S.dim);
  return [parts, ...styles];
}

/**
 * Never throws: values may be circular, BigInt or DOM nodes.
 * @param {any} val
 * @returns {string}
 */
function preview(val) {
  let str;
  try {
    str = typeof val === 'bigint' ? `${val}n` : JSON.stringify(val) ?? String(val);
  } catch {
    str = Object.prototype.toString.call(val);
  }
  return str.length > 100 ? `${str.slice(0, 100)}...` : str;
}

/** @type {Map<number, (...args: any[]) => (string | any[])>} */
let messages = new Map([
  // PubSub
  [1, (uid, action, prop) =>
    fmt('W1', `PubSub (${uid}): cannot ${action}. Property: "${prop}"`)],
  [2, (uid, prop, prevType, newType, prev, next) =>
    fmt('W2', `PubSub (${uid}): type change for "${prop}" [${prevType} → ${newType}]. Previous: ${preview(prev)} | New: ${preview(next)}`)],
  [3, (uid) =>
    fmt('W3', `PubSub: context "${uid}" is already registered. Returning existing instance.`)],
  [4, (uid, keys) =>
    fmt('W4', `PubSub: context "${uid}" not found. Available: [${keys}]`)],

  // Symbiote
  [5, (localName, selector) =>
    fmt('W5', `custom template "${selector}" not found.`, localName)],
  [6, (localName, sharedName) =>
    fmt('W6', `uses *${sharedName} without ctx attribute or --ctx CSS variable. Set ctx="name" or --ctx to share state.`, localName)],
  [7, (localName, sharedName) =>
    fmt('W7', `default for shared prop "${sharedName}" differs from the first registered default. The first one is used, so the result depends on registration order.`, localName)],
  [8, (tagName, existingClass, newClass) =>
    fmt('W8', `already registered (class: ${existingClass}). Re-registration with "${newClass}" — skipped.`, tagName)],
  [9, (localName, propName) =>
    fmt('W9', `CSS data parse error for "${propName}". Use a JSON number or a quoted string, and check that the CSS custom property is defined.`, localName)],
  [10, (localName, propName) =>
    fmt('W10', `CSS data binding "${propName}" will not read computed styles during SSR. The init value will be used instead.`, localName)],

  // tpl-processors
  [11, (localName, valKey, knownKeys) =>
    fmt('W11', `binding key "${valKey}" not found in init$ (auto-initialized to null). Known keys: [${knownKeys}]`, localName)],
  [12, (localName, prop) =>
    fmt('W12', `text-node binding "{{${prop}}}" has no hydration attribute. `
      + 'In ssrMode/isoMode it will be rendered by the server but won\'t update on the client. '
      + 'Use property binding (${{textContent: \'' + prop + '\'}}) for hydratable text.', localName)],

  // AppRouter
  [13, (msg) =>
    fmt('W13', msg)],
  [14, () =>
    fmt('W14', 'history.pushState() failed: the URL is not updated.')],

  // html
  [15, (val) =>
    fmt('E15', `empty value or \`this\` used in template interpolation (value: ${val}). `
      + 'Templates are context-free: use ${{ prop: \'stateKey\' }} binding syntax instead.')],

  // itemizeProcessor
  [16, (localName, dataType, data) =>
    fmt('W16', `itemize data must be Array or Object, got ${dataType}: ${data}`, localName)],

  // WebMCP
  [17, (toolName, err) =>
    fmt('W17', `WebMCP tool "${toolName}": when() failed, the tool is not registered. ${err}`)],
  [18, (toolName, err) =>
    fmt('W18', `WebMCP tool "${toolName}": native registerTool() failed. ${err}`)],
  [19, (name, option, err) =>
    fmt('W19', `WebMCP "${name}": ${option}() failed, a default is used instead. ${err}`)],
  [20, (toolName) =>
    fmt('W20', `WebMCP tool name ${preview(toolName)} is not valid, browsers reject it. Use 1 to 128 letters, digits, "_", "-" or ".".`)],
  [21, (baseName, ownerName, toolName) =>
    fmt('W21', `WebMCP tool name "${baseName}" is already in use, registered as "${toolName}". `
      + 'Numbers depend on the registration order: set an id on the component or a unique tool name.', ownerName)],
  [22, (toolName) =>
    fmt('W22', `WebMCP tool "${toolName}" has no description, agents have only its name to go by. `
      + 'Set "description", or "tooldescription" or a label on the control.')],
  [23, (localName, key, controlName, event) =>
    fmt('W23', `no WebMCP tool for "${event}" of <${controlName}>: the control has no label, "tooldescription" or "toolname".`, localName)],
  [24, (count, ownerName, ownerCount) =>
    fmt('W24', `the page has ${count} WebMCP tools, ${ownerCount} of them from "${ownerName}". `
      + 'Agents choose better from a short list: hide unused tools with "when" or merge similar ones.')],
]);

/**
 * @param {'warn' | 'error'} type
 * @param {number} code
 * @param {any[]} args
 * @param {any} [source]
 */
globalThis.__SYMBIOTE_DEV_LOG = (type, code, args, source) => {
  let formatter = messages.get(code);
  let result = formatter ? formatter(...args) : `[Symbiote ${type === 'error' ? 'E' : 'W'}${code}]`;
  /** @type {any[]} */
  let output = Array.isArray(result) ? result : [
    result,
  ];
  if (source) output.push(source);
  console[type](...output);
};
