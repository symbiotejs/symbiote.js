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
 * Fallback logger used when devMessages.js is not loaded.
 * @param {'warn' | 'error'} type
 * @param {number} code
 * @param {any[]} args
 */
function _log(type, code, args) {
  let msg = CRITICAL[code];
  let prefix = type === 'error' ? 'E' : 'W';
  let line = `[Symbiote ${prefix}${code}]${msg ? ` ${msg}` : ''}`;
  devState.devMode ? console[type](line, ...args) : console[type](line);
  if (!devState.hintShown) {
    devState.hintShown = true;
    console[type]('Import \'@symbiotejs/symbiote/core/devMessages.js\' for detailed messages.');
  }
}

/**
 * @param {'warn' | 'error'} type
 * @param {number} code
 * @param {any[]} args
 */
function report(type, code, args) {
  let handler = globalThis.__SYMBIOTE_DEV_LOG;
  if (!handler && !devState.devMode && !CRITICAL[code]) return;
  if (isRepeated(code, args)) return;
  (handler || _log)(type, code, args);
}

/**
 * @param {number} code
 * @param  {...any} args
 */
export function warnMsg(code, ...args) {
  report('warn', code, args);
}

/**
 * @param {number} code
 * @param  {...any} args
 */
export function errMsg(code, ...args) {
  report('error', code, args);
}
