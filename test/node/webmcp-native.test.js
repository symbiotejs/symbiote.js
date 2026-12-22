import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

let { document, HTMLElement } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.HTMLElement = HTMLElement;
Object.defineProperty(globalThis, 'document', {
  configurable: true,
  value: document,
});

const { PubSub } = await import('../../core/PubSub.js');
const { onDevMessage } = await import('../../core/warn.js');
const { WEBMCP_DICT: MCP } = await import('../../core/webmcp-dictionary.js');
const {
  ToolDescriptor, executeWebMCPTool, getActiveWebMCPTools, syncWebMCPTools, unregisterWebMCPTools, webMCPRegistry,
} = await import('../../core/webmcp.js');

let native = new Map();
let calls = 0;
let messages = [];
let unhandled = [];
let stopMessages;

function invalid(message) {
  return new DOMException(message, 'InvalidStateError');
}

/** Registration as the specification and Chrome Canary define it: every failure is a rejected promise. */
function registerCurrent(tool, { signal } = {}) {
  calls++;
  let texts = tool.naturalLanguageProperties;
  let error = native.has(tool.name) ? invalid('Duplicate tool name')
    : !/^[\w.-]{1,128}$/.test(tool.name) ? invalid('Invalid tool name')
    : !texts?.description ? invalid('Description is required')
    : texts.inputSchema?.type !== 'object' ? new TypeError('Invalid inputSchema')
    : !texts.outputSchema ? new TypeError('Required member is undefined')
    : null;
  if (error) {
    return Promise.reject(error);
  }
  native.set(tool.name, tool);
  return new Promise((resolve, reject) => {
    signal?.addEventListener('abort', () => {
      native.delete(tool.name);
      reject(signal.reason);
    });
    setTimeout(resolve);
  });
}

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 5));
}

function entryOf(name) {
  return getActiveWebMCPTools().find((tool) => tool.name === name);
}

function useContext(t, uid, state) {
  t.after(() => PubSub.deleteCtx(uid));
  return PubSub.registerCtx(state, uid);
}

function onUnhandled(reason) {
  unhandled.push(reason);
}

describe('native WebMCP registration', () => {
  beforeEach(() => {
    calls = 0;
    messages = [];
    unhandled = [];
    stopMessages = onDevMessage((message) => messages.push(message));
    process.on('unhandledRejection', onUnhandled);
    globalThis.toolManager = {
      registerTool: registerCurrent,
    };
    // The current specification keeps `modelContext` for discovery only.
    document.modelContext = {
      getTools: async () => [],
    };
  });

  afterEach(async () => {
    await settle();
    stopMessages();
    process.off('unhandledRejection', onUnhandled);
    delete globalThis.toolManager;
    delete document.modelContext;
    assert.deepEqual(unhandled, []);
  });

  it('registers explicit tools through toolManager with an output schema that accepts any result', async (t) => {
    useContext(t, 'native-explicit', {
      explicit_tool: new ToolDescriptor({
        description: 'Explicit tool.',
        annotations: {
          readOnlyHint: true,
        },
        execute: ({ value }) => value,
      }),
      untyped_input: new ToolDescriptor({
        description: 'Schema without a root type.',
        inputSchema: {
          properties: {
            value: {
              type: 'string',
            },
          },
        },
        execute: () => 'done',
      }),
    });
    assert.equal(webMCPRegistry.store.diagnostics.read('apiAvailable'), true);
    await settle();
    let tool = native.get('explicit_tool');
    assert.deepEqual(Object.keys(tool).sort(), ['execute', 'name', 'naturalLanguageProperties']);
    assert.equal(tool.naturalLanguageProperties.description, 'Explicit tool.');
    assert.deepEqual(tool.naturalLanguageProperties.outputSchema, {});
    assert.deepEqual(tool.naturalLanguageProperties.annotations, {
      readOnlyHint: true,
    });
    assert.equal(await tool.execute({ value: 'text' }), 'text');
    // `undefined` cannot be serialized, so the browser would report a finished call as failed.
    assert.equal(await tool.execute({}), null);
    assert.equal(executeWebMCPTool('explicit_tool'), undefined);
    assert.deepEqual(native.get('untyped_input').naturalLanguageProperties.inputSchema, {
      type: 'object',
      properties: {
        value: {
          type: 'string',
        },
      },
    });
    assert.equal(entryOf('explicit_tool').nativeActive, true);
    assert.deepEqual(messages, []);
  });

  it('describes automatic responses exactly and leaves annotated forms to the browser', async (t) => {
    let view = document.defaultView;
    let previous = view.SubmitEvent;
    view.SubmitEvent = class {
      get agentInvoked() {
        return false;
      }
      respondWith() {}
    };
    let owner = document.createElement('native-owner');
    owner.innerHTML = '<button>Open</button><form toolname="send_review" tooldescription="Send" toolautosubmit></form>';
    owner.$ = {
      open: () => 'opened',
      send: () => {},
    };
    owner.localCtx = new PubSub(owner.$);
    owner.mcpToolMode = true;
    owner[MCP.EVENTS_KEY] = [
      {
        el: owner.querySelector('button'),
        prop: 'onclick',
        key: 'open',
      },
      {
        el: owner.querySelector('form'),
        prop: 'onsubmit',
        key: 'send',
      },
    ];
    document.body.append(owner);
    t.after(() => {
      unregisterWebMCPTools(owner);
      owner.remove();
      view.SubmitEvent = previous;
    });
    syncWebMCPTools(owner);
    await settle();
    assert.deepEqual([...native.keys()], ['open_in_native-owner']);
    let tool = native.get('open_in_native-owner');
    let { outputSchema } = tool.naturalLanguageProperties;
    assert.deepEqual(outputSchema.required, ['content']);
    assert.deepEqual(outputSchema.properties.content.items.required, ['type', 'text']);
    let result = await tool.execute({});
    assert.deepEqual(Object.keys(result), ['content']);
    owner.querySelector('button').disabled = true;
    let failure = await tool.execute({});
    assert.deepEqual(Object.keys(failure).sort(), Object.keys(outputSchema.properties).sort());
  });

  it('confirms a tool when the browser accepts it and keeps one pending registration', async (t) => {
    let ctx = useContext(t, 'native-pending', {
      pending_tool: new ToolDescriptor({
        execute: () => 'done',
      }),
    });
    let states = [];
    webMCPRegistry.store.tools.sub('pending_tool', (entry) => states.push(entry?.nativeActive), false);
    assert.equal(entryOf('pending_tool').nativeActive, false);
    syncWebMCPTools(ctx);
    assert.equal(calls, 1);
    await settle();
    assert.equal(entryOf('pending_tool').nativeActive, true);
    assert.deepEqual(states, [true]);
    syncWebMCPTools(ctx);
    assert.equal(calls, 1);
  });

  it('reports a rejected tool, keeps direct invocation, and retries on the next sync', async (t) => {
    native.set('taken_tool', {});
    t.after(() => native.delete('taken_tool'));
    let ctx = useContext(t, 'native-rejected', {
      taken_tool: new ToolDescriptor({
        execute: () => 'direct',
      }),
    });
    await settle();
    assert.equal(entryOf('taken_tool').nativeActive, false);
    assert.equal(executeWebMCPTool('taken_tool'), 'direct');
    assert.deepEqual(messages.map(({ id, args }) => [id, args[0]]), [['W18', 'taken_tool']]);
    assert.match(String(webMCPRegistry.store.diagnostics.read('lastError')), /Duplicate tool name/);
    native.delete('taken_tool');
    syncWebMCPTools(ctx);
    await settle();
    assert.equal(entryOf('taken_tool').nativeActive, true);
  });

  it('ignores the rejection caused by its own unregistration', async () => {
    PubSub.registerCtx({
      quick_tool: new ToolDescriptor({
        execute: () => 'done',
      }),
    }, 'native-quick');
    PubSub.deleteCtx('native-quick');
    await settle();
    assert.equal(native.has('quick_tool'), false);
    assert.deepEqual(messages, []);
  });

  it('leaves nothing in the browser when a registry subscriber removes the new tool', async () => {
    let tools = webMCPRegistry.store.tools;
    let descriptor = (description) => new ToolDescriptor({
      description,
      execute: () => 'done',
    });
    PubSub.registerCtx({
      removed_tool: descriptor('First.'),
    }, 'native-removed');
    let sub = tools.sub('removed_tool', (entry) => entry && PubSub.deleteCtx('native-removed'), false);
    PubSub.getCtx('native-removed').add('removed_tool', descriptor('Second.'), true);
    sub.remove();
    await settle();
    assert.equal(entryOf('removed_tool'), undefined);
    assert.equal(native.has('removed_tool'), false);
  });

  it('uses modelContext with its own tool format when toolManager is missing', async (t) => {
    delete globalThis.toolManager;
    let registered = [];
    document.modelContext = {
      async registerTool(tool) {
        registered.push(tool);
      },
    };
    useContext(t, 'native-legacy', {
      legacy_tool: new ToolDescriptor({
        description: 'Legacy tool.',
        execute: () => 'done',
      }),
    });
    await settle();
    assert.equal(registered.length, 1);
    assert.equal(registered[0].description, 'Legacy tool.');
    assert.equal(registered[0].naturalLanguageProperties, undefined);
    assert.equal(entryOf('legacy_tool').nativeActive, true);
  });
});
