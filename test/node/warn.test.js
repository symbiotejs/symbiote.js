import { describe, it, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { warnMsg, warnFor, errMsg, devState, onDevMessage } from '../../core/warn.js';

beforeEach(() => {
  devState.printed.clear();
});

describe('warn module', () => {

  it('should show readable message for critical codes only', () => {
    let saved = globalThis.__SYMBIOTE_DEV_LOG;
    delete globalThis.__SYMBIOTE_DEV_LOG;
    devState.devMode = false;
    devState.hintShown = false;
    let warnings = [];
    let origWarn = console.warn;
    console.warn = (msg) => warnings.push(msg);

    // Non-critical code — muted
    warnMsg(1);
    assert.equal(warnings.length, 0);

    // Critical code — readable message + one-time hint
    warnMsg(8, 'my-tag', 'OldClass', 'NewClass');
    assert.equal(warnings.length, 2);
    assert.equal(warnings[0], '[Symbiote W8] Tag already registered with different class');
    assert.ok(warnings[1].includes('devMessages.js'));

    // Second critical call — no repeated hint
    warnMsg(16, 'my-list', 'string', '"oops"');
    assert.equal(warnings.length, 3);
    assert.equal(warnings[2], '[Symbiote W16] Itemize data must be Array or Object');

    console.warn = origWarn;
    if (saved) globalThis.__SYMBIOTE_DEV_LOG = saved;
  });

  it('should mute non-critical error codes without dev log handler', () => {
    let saved = globalThis.__SYMBIOTE_DEV_LOG;
    delete globalThis.__SYMBIOTE_DEV_LOG;
    devState.devMode = false;
    let errors = [];
    let origError = console.error;
    console.error = (msg) => errors.push(msg);

    errMsg(42);
    assert.equal(errors.length, 0);

    console.error = origError;
    if (saved) globalThis.__SYMBIOTE_DEV_LOG = saved;
  });

  it('should print app-breaking codes without devMode', () => {
    let saved = globalThis.__SYMBIOTE_DEV_LOG;
    delete globalThis.__SYMBIOTE_DEV_LOG;
    devState.devMode = false;
    devState.hintShown = true;
    let lines = [];
    let origWarn = console.warn;
    let origError = console.error;
    console.warn = (...args) => lines.push(args);
    console.error = (...args) => lines.push(args);

    warnMsg(4, 'missing-ctx', 'a, b');
    warnMsg(5, 'my-tag', '#tpl');
    warnMsg(13, 'Wrong route: x');
    errMsg(15, undefined);

    assert.deepEqual(lines.map((args) => args.length), [
      1,
      1,
      1,
      1,
    ]);
    assert.ok(lines[0][0].startsWith('[Symbiote W4] '));
    assert.ok(lines[1][0].startsWith('[Symbiote W5] '));
    assert.ok(lines[2][0].startsWith('[Symbiote W13] '));
    assert.ok(lines[3][0].startsWith('[Symbiote E15] '));

    console.warn = origWarn;
    console.error = origError;
    if (saved) globalThis.__SYMBIOTE_DEV_LOG = saved;
  });

  it('should print every code with raw arguments in devMode without dev log handler', () => {
    let saved = globalThis.__SYMBIOTE_DEV_LOG;
    delete globalThis.__SYMBIOTE_DEV_LOG;
    devState.devMode = true;
    devState.hintShown = false;
    let warnings = [];
    let origWarn = console.warn;
    console.warn = (...args) => warnings.push(args);

    warnMsg(11, 'my-tag', 'titel', 'title');
    warnMsg(8, 'my-tag', 'OldClass', 'NewClass');

    assert.deepEqual(warnings[0], [
      '[Symbiote W11]',
      'my-tag',
      'titel',
      'title',
    ]);
    assert.ok(warnings[1][0].includes('devMessages.js'));
    assert.deepEqual(warnings[2], [
      '[Symbiote W8] Tag already registered with different class',
      'my-tag',
      'OldClass',
      'NewClass',
    ]);

    console.warn = origWarn;
    devState.devMode = false;
    if (saved) globalThis.__SYMBIOTE_DEV_LOG = saved;
  });

  it('should not report WebMCP registry lookups as missing', async () => {
    let saved = globalThis.__SYMBIOTE_DEV_LOG;
    let codes = [];
    globalThis.__SYMBIOTE_DEV_LOG = (type, code) => codes.push(code);
    globalThis.HTMLElement ||= class {};

    await import('../../core/webmcp.js');
    let { PubSub } = await import('../../core/PubSub.js');
    let ctx = PubSub.registerCtx({
      value: 1,
    });
    ctx.pub('value', 2);
    PubSub.deleteCtx(ctx.uid);
    assert.deepEqual(codes, []);

    if (saved) globalThis.__SYMBIOTE_DEV_LOG = saved;
    else delete globalThis.__SYMBIOTE_DEV_LOG;
  });

  it('should print each message once per identity', () => {
    let calls = [];
    let saved = globalThis.__SYMBIOTE_DEV_LOG;
    globalThis.__SYMBIOTE_DEV_LOG = (type, code, args) => calls.push([
      code,
      ...args,
    ]);

    warnMsg(11, 'my-tag', 'titel', 'title');
    warnMsg(11, 'my-tag', 'titel', 'title, extra');
    warnMsg(11, 'my-tag', 'other');
    warnMsg(11, 'other-tag', 'titel');
    warnMsg(1, 'local', 'read', 'a');
    warnMsg(1, 'local', 'read', 'b');
    warnMsg(4, 'missing', 'x');
    warnMsg(4, 'missing', 'x, y');

    assert.deepEqual(calls.map((call) => call.slice(0, 4)), [
      [
        11,
        'my-tag',
        'titel',
        'title',
      ],
      [
        11,
        'my-tag',
        'other',
      ],
      [
        11,
        'other-tag',
        'titel',
      ],
      [
        1,
        'local',
        'read',
        'a',
      ],
      [
        1,
        'local',
        'read',
        'b',
      ],
      [
        4,
        'missing',
        'x',
      ],
    ]);

    if (saved) globalThis.__SYMBIOTE_DEV_LOG = saved;
    else delete globalThis.__SYMBIOTE_DEV_LOG;
  });

  it('should pass the source only to a browser console, not in Node or SSR', () => {
    let saved = globalThis.__SYMBIOTE_DEV_LOG;
    let sources = [];
    globalThis.__SYMBIOTE_DEV_LOG = (type, code, args, source) => sources.push(source);
    let component = {
      localName: 'my-tag',
    };

    warnFor(component, 11, 'my-tag', 'node');
    globalThis.document = {};
    globalThis.__SYMBIOTE_SSR = true;
    warnFor(component, 11, 'my-tag', 'ssr');
    delete globalThis.__SYMBIOTE_SSR;
    warnFor(component, 11, 'my-tag', 'browser');
    delete globalThis.document;

    assert.deepEqual(sources, [
      undefined,
      undefined,
      component,
    ]);

    if (saved) globalThis.__SYMBIOTE_DEV_LOG = saved;
    else delete globalThis.__SYMBIOTE_DEV_LOG;
  });

  it('should not remember muted messages', () => {
    let saved = globalThis.__SYMBIOTE_DEV_LOG;
    delete globalThis.__SYMBIOTE_DEV_LOG;
    devState.devMode = false;

    warnMsg(11, 'my-tag', 'titel');
    assert.equal(devState.printed.size, 0);

    if (saved) globalThis.__SYMBIOTE_DEV_LOG = saved;
  });

  it('should notify onDevMessage listeners of every message until unsubscribed', async () => {
    let saved = globalThis.__SYMBIOTE_DEV_LOG;
    delete globalThis.__SYMBIOTE_DEV_LOG;
    devState.devMode = false;
    globalThis.HTMLElement ||= class {};
    let { default: Symbiote } = await import('../../core/Symbiote.js');
    let messages = [];
    let source = {
      localName: 'my-tag',
    };
    let unsubscribe = Symbiote.onDevMessage((message) => messages.push(message));

    warnFor(source, 11, 'my-tag', 'titel');
    warnFor(source, 11, 'my-tag', 'titel');
    errMsg(15, undefined);
    unsubscribe();
    warnMsg(11, 'my-tag', 'after');

    assert.deepEqual(messages.map((message) => message.id), [
      'W11',
      'W11',
      'E15',
    ]);
    assert.deepEqual(messages[0], {
      type: 'warn',
      code: 11,
      id: 'W11',
      args: [
        'my-tag',
        'titel',
      ],
      source,
    });

    if (saved) globalThis.__SYMBIOTE_DEV_LOG = saved;
  });

  it('should keep reporting when a listener throws', () => {
    let saved = globalThis.__SYMBIOTE_DEV_LOG;
    let codes = [];
    globalThis.__SYMBIOTE_DEV_LOG = (type, code) => codes.push(code);
    let errors = [];
    let origError = console.error;
    console.error = (err) => errors.push(err);
    let unsubscribe = onDevMessage(() => {
      throw new Error('listener failed');
    });

    assert.doesNotThrow(() => warnMsg(11, 'my-tag', 'titel'));
    assert.deepEqual(codes, [
      11,
    ]);
    assert.equal(errors[0].message, 'listener failed');

    unsubscribe();
    console.error = origError;
    if (saved) globalThis.__SYMBIOTE_DEV_LOG = saved;
    else delete globalThis.__SYMBIOTE_DEV_LOG;
  });

  it('should delegate to globalThis.__SYMBIOTE_DEV_LOG when set', () => {
    let calls = [];
    let saved = globalThis.__SYMBIOTE_DEV_LOG;
    globalThis.__SYMBIOTE_DEV_LOG = (type, code, args) => {
      calls.push({ type, code, args });
    };

    warnMsg(42, 'a', 'b');
    errMsg(43, 'c');

    assert.equal(calls.length, 2);
    assert.equal(calls[0].type, 'warn');
    assert.equal(calls[0].code, 42);
    assert.deepEqual(calls[0].args, ['a', 'b']);
    assert.equal(calls[1].type, 'error');
    assert.equal(calls[1].code, 43);
    assert.deepEqual(calls[1].args, ['c']);

    if (saved) globalThis.__SYMBIOTE_DEV_LOG = saved;
    else delete globalThis.__SYMBIOTE_DEV_LOG;
  });
});

describe('devState (globalThis-based devMode)', () => {

  afterEach(() => {
    delete globalThis.__SYMBIOTE_DEV_MODE;
  });

  it('should default to false when globalThis flag is unset', () => {
    delete globalThis.__SYMBIOTE_DEV_MODE;
    assert.equal(devState.devMode, false);
  });

  it('should read from globalThis.__SYMBIOTE_DEV_MODE', () => {
    globalThis.__SYMBIOTE_DEV_MODE = true;
    assert.equal(devState.devMode, true);
  });

  it('should write to globalThis.__SYMBIOTE_DEV_MODE', () => {
    devState.devMode = true;
    assert.equal(globalThis.__SYMBIOTE_DEV_MODE, true);

    devState.devMode = false;
    assert.equal(globalThis.__SYMBIOTE_DEV_MODE, false);
  });

  it('devState setter should be visible via globalThis getter', () => {
    devState.devMode = true;
    assert.equal(globalThis.__SYMBIOTE_DEV_MODE, true);
    assert.equal(devState.devMode, true);

    devState.devMode = false;
    assert.equal(globalThis.__SYMBIOTE_DEV_MODE, false);
    assert.equal(devState.devMode, false);
  });

  it('globalThis setter should be visible via devState getter', () => {
    globalThis.__SYMBIOTE_DEV_MODE = true;
    assert.equal(devState.devMode, true);

    globalThis.__SYMBIOTE_DEV_MODE = false;
    assert.equal(devState.devMode, false);
  });
});

describe('devMessages auto-enable', () => {

  afterEach(() => {
    delete globalThis.__SYMBIOTE_DEV_MODE;
  });

  it('should set devMode to true on import', async () => {
    delete globalThis.__SYMBIOTE_DEV_MODE;
    await import('../../core/devMessages.js');
    assert.equal(globalThis.__SYMBIOTE_DEV_MODE, true);
  });

  it('should register log handler on import', async () => {
    await import('../../core/devMessages.js');
    assert.equal(typeof globalThis.__SYMBIOTE_DEV_LOG, 'function');
  });

  it('should not throw on circular or BigInt values in W2 type change', async () => {
    await import('../../core/devMessages.js');
    let { PubSub } = await import('../../core/PubSub.js');
    devState.devMode = true;
    let ctx = PubSub.registerCtx({
      first: 'text',
      second: 'text',
    });
    let circular = {};
    circular.self = circular;
    let warnings = [];
    let origWarn = console.warn;
    console.warn = (...args) => warnings.push(args.join(' '));

    assert.doesNotThrow(() => ctx.pub('first', circular));
    assert.doesNotThrow(() => ctx.pub('second', 10n));
    assert.equal(ctx.read('second'), 10n);
    assert.equal(warnings.length, 2);
    assert.ok(warnings.every((line) => line.startsWith('[Symbiote W2]')));
    assert.ok(warnings[1].includes('New: 10n'));

    console.warn = origWarn;
    PubSub.deleteCtx(ctx.uid);
  });

  it('should format messages via log handler', async () => {
    await import('../../core/devMessages.js');
    let warnings = [];
    let origWarn = console.warn;
    console.warn = (...args) => warnings.push(args);

    warnMsg(1, 'test-uid', 'read', 'unknownProp');
    assert.ok(warnings.length > 0);
    let output = warnings[0].join(' ');
    assert.ok(output.includes('test-uid'));
    assert.ok(output.includes('unknownProp'));

    console.warn = origWarn;
  });
});
