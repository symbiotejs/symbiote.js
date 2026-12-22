/** @type {{ devMode: boolean, hintShown: boolean, printed: Set<string> }} */
export let devState = {
  get devMode() {
    return !!globalThis.__SYMBIOTE_DEV_MODE;
  },
  set devMode(val) {
    globalThis.__SYMBIOTE_DEV_MODE = val;
  },
  hintShown: false,
  printed: new Set(),
};

/**
 * Codes that point at a broken app: printed even when devMode is off.
 * @type {Record<number, string>}
 */
let CRITICAL = {
  4: 'Context not found',
  5: 'Custom template not found',
  8: 'Tag already registered with different class',
  9: 'CSS data parse error',
  13: 'Router could not resolve or load a route',
  15: 'Empty value or `this` used in template interpolation',
  16: 'Itemize data must be Array or Object',
};

/**
 * How many leading arguments identify a message for print-once filtering.
 * Default 2: component tag (or context) and key.
 * @type {Record<number, number>}
 */
let IDENTITY_ARGS = {
  1: 3,
  4: 1,
  20: 1,
  22: 1,
  24: 0,
};

/**
 * @param {number} code
 * @param {any[]} args
 */
function isRepeated(code, args) {
  let key = [
    code,
    ...args.slice(0, IDENTITY_ARGS[code] ?? 2),
  ].map(String).join('|');
  if (devState.printed.has(key)) return true;
  devState.printed.add(key);
  return false;
}

/**
 * SSR defines `document` and `window` too, so the SSR flag is checked as well.
 * Evaluated per call: SSR sets these globals after modules are loaded.
 */
export function isBrowserConsole() {
  return typeof document !== 'undefined' && !globalThis.__SYMBIOTE_SSR;
}

/**
 * Fallback logger used when devMessages.js is not loaded.
 * @param {'warn' | 'error'} type
 * @param {number} code
 * @param {any[]} args
 * @param {any} [source]
 */
function _log(type, code, args, source) {
  let msg = CRITICAL[code];
  let prefix = type === 'error' ? 'E' : 'W';
  /** @type {any[]} */
  let output = [
    `[Symbiote ${prefix}${code}]${msg ? ` ${msg}` : ''}`,
  ];
  if (devState.devMode) output.push(...args);
  if (source) output.push(source);
  console[type](...output);
  if (!devState.hintShown) {
    devState.hintShown = true;
    console[type]('Import \'@symbiotejs/symbiote/core/devMessages.js\' for detailed messages.');
  }
}

/**
 * @typedef {Object} DevMessage
 * @property {'warn' | 'error'} type
 * @property {number} code
 * @property {string} id Printed code, e.g. 'W11' or 'E15'
 * @property {any[]} args
 * @property {any} [source] Component or owner that caused the message
 */

/** @type {Set<(message: DevMessage) => void>} */
let listeners = new Set();

/**
 * Receive every reported message, including repeated ones and those muted in the console.
 * Console output is not affected.
 * @param {(message: DevMessage) => void} listener
 * @returns {() => void} Unsubscribe function
 */
export function onDevMessage(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * @param {DevMessage} message
 */
function notifyListeners(message) {
  for (let listener of listeners) {
    try {
      listener(message);
    } catch (err) {
      console.error(err);
    }
  }
}

/**
 * @param {'warn' | 'error'} type
 * @param {number} code
 * @param {any[]} args
 * @param {any} [source] Component or owner, passed to the browser console so it can be inspected
 */
function report(type, code, args, source) {
  if (listeners.size) {
    notifyListeners({
      type,
      code,
      id: `${type === 'error' ? 'E' : 'W'}${code}`,
      args,
      source,
    });
  }
  let handler = globalThis.__SYMBIOTE_DEV_LOG;
  if (!handler && !devState.devMode && !CRITICAL[code]) return;
  if (isRepeated(code, args)) return;
  (handler || _log)(type, code, args, isBrowserConsole() ? source : undefined);
}

/**
 * @param {number} code
 * @param  {...any} args
 */
export function warnMsg(code, ...args) {
  report('warn', code, args);
}

/**
 * Like warnMsg, with the component (or other owner) that caused the warning.
 * @param {any} source
 * @param {number} code
 * @param  {...any} args
 */
export function warnFor(source, code, ...args) {
  report('warn', code, args, source);
}

/**
 * @param {number} code
 * @param  {...any} args
 */
export function errMsg(code, ...args) {
  report('error', code, args);
}
