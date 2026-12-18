/** @type {{ devMode: boolean, hintShown: boolean }} */
export let devState = {
  get devMode() {
    return !!globalThis.__SYMBIOTE_DEV_MODE;
  },
  set devMode(val) {
    globalThis.__SYMBIOTE_DEV_MODE = val;
  },
  hintShown: false,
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
 * Fallback logger used when devMessages.js is not loaded.
 * @param {'warn' | 'error'} type
 * @param {number} code
 * @param {any[]} args
 */
function _log(type, code, args) {
  let msg = CRITICAL[code];
  if (!msg && !devState.devMode) return;
  let prefix = type === 'error' ? 'E' : 'W';
  let line = `[Symbiote ${prefix}${code}]${msg ? ` ${msg}` : ''}`;
  devState.devMode ? console[type](line, ...args) : console[type](line);
  if (!devState.hintShown) {
    devState.hintShown = true;
    console[type]('Import \'@symbiotejs/symbiote/core/devMessages.js\' for detailed messages.');
  }
}

/**
 * @param {number} code
 * @param  {...any} args
 */
export function warnMsg(code, ...args) {
  (globalThis.__SYMBIOTE_DEV_LOG || _log)('warn', code, args);
}

/**
 * @param {number} code
 * @param  {...any} args
 */
export function errMsg(code, ...args) {
  (globalThis.__SYMBIOTE_DEV_LOG || _log)('error', code, args);
}
