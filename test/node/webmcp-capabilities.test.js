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
const { WEBMCP_DICT: MCP } = await import('../../core/webmcp-dictionary.js');
const {
  ToolDescriptor, executeWebMCPTool, getActiveWebMCPTools, registerWebMCPTool, syncWebMCPTools, unregisterWebMCPTools,
} = await import('../../core/webmcp.js');

let registered = new Map();
let calls = 0;
let holds = [];

/** Records tools in the format they arrive in. */
function recordingApi(extra = {}) {
  return {
    async registerTool(tool, { signal }) {
      calls++;
      registered.set(tool.name, tool);
      signal.addEventListener('abort', () => registered.get(tool.name) === tool && registered.delete(tool.name));
    },
    ...extra,
  };
}

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 5));
}

function useContext(t, uid, state) {
  t.after(() => PubSub.deleteCtx(uid));
  return PubSub.registerCtx(state, uid);
}

function ownerWith(t, markup, key, handler) {
  let owner = document.createElement('capable-owner');
  owner.innerHTML = markup;
  owner.$ = {
    [key]: handler,
  };
  owner.localCtx = new PubSub(owner.$);
  owner.mcpToolMode = true;
  owner[MCP.EVENTS_KEY] = [
    {
      el: owner.firstElementChild,
      prop: 'onclick',
      key,
    },
  ];
  document.body.append(owner);
  t.after(() => {
    unregisterWebMCPTools(owner);
    owner.remove();
  });
  return owner;
}

function entryOf(name) {
  return getActiveWebMCPTools().find((tool) => tool.name === name);
}

let schema = {
  type: 'object',
  properties: {
    total: {
      type: 'number',
    },
  },
};

for (let api of ['toolManager', 'modelContext']) {
  describe(`tool capabilities with ${api}`, () => {
    /** Texts are nested in the current format only. */
    let textsOf = (name) => registered.get(name).naturalLanguageProperties || registered.get(name);

    beforeEach(() => {
      calls = 0;
      holds = [];
      registered.clear();
      if (api === 'toolManager') {
        globalThis.toolManager = recordingApi({
          waitForToolsUntil: (promise) => holds.push(promise),
        });
      } else {
        document.modelContext = recordingApi();
      }
    });

    afterEach(() => {
      delete globalThis.toolManager;
      delete document.modelContext;
    });

    it('publishes the title, output schema and annotations of a descriptor', (t) => {
      let ctx = useContext(t, 'capable-metadata', {
        currency: 'EUR',
        get_total: new ToolDescriptor({
          title: (owner) => `Total in ${owner.read('currency')}`,
          outputSchema: () => schema,
          annotations: {
            readOnlyHint: true,
          },
          execute: () => ({
            total: 1,
          }),
        }),
        plain_tool: new ToolDescriptor({
          execute: () => 'done',
        }),
      });
      for (let source of [textsOf('get_total'), entryOf('get_total')]) {
        assert.equal(source.title, 'Total in EUR');
        assert.deepEqual(source.outputSchema, schema);
        assert.deepEqual(source.annotations, {
          readOnlyHint: true,
        });
      }
      for (let key of ['title', 'outputSchema', 'annotations']) {
        assert.equal(key in entryOf('plain_tool'), false);
      }
      assert.equal(textsOf('plain_tool').title, undefined);
      ctx.pub('currency', 'USD');
      syncWebMCPTools(ctx);
      assert.equal(calls, 3);
      assert.equal(textsOf('get_total').title, 'Total in USD');
    });

    it('passes the cancellation signal of each call to execute()', async (t) => {
      let signals = [];
      let runs = 0;
      useContext(t, 'capable-signal', {
        slow_tool: new ToolDescriptor({
          execute: (args, owner, event, { signal }) => {
            runs++;
            signals.push(signal);
            return 'done';
          },
        }),
      });
      let controller = new AbortController();
      await registered.get('slow_tool').execute({}, {
        signal: controller.signal,
      });
      executeWebMCPTool('slow_tool', {}, {
        signal: controller.signal,
      });
      executeWebMCPTool('slow_tool');
      assert.equal(signals[0], controller.signal);
      assert.equal(signals[1], controller.signal);
      assert.equal(signals[2].aborted, false);
      controller.abort(new Error('The user stopped the task.'));
      let refused = executeWebMCPTool('slow_tool', {}, {
        signal: controller.signal,
      });
      assert.equal(refused.isError, true);
      assert.match(refused.content[0].text, /The user stopped the task/);
      assert.equal(runs, 3);
    });

    it('reads the title and hints of automatic tools from markup', (t) => {
      let owner = ownerWith(t, '<button toolname="empty_cart" tooltitle=" Empty  the cart " toolconsequential tooluntrusted>Empty</button>', 'empty', () => {});
      syncWebMCPTools(owner);
      let hints = {
        consequentialHint: true,
        untrustedContentHint: true,
      };
      assert.equal(textsOf('empty_cart').title, 'Empty the cart');
      assert.deepEqual(textsOf('empty_cart').annotations, hints);
      assert.deepEqual(entryOf('empty_cart').annotations, hints);
      let button = owner.querySelector('button');
      button.removeAttribute('toolconsequential');
      button.removeAttribute('tooluntrusted');
      button.setAttribute('toolreadonly', '');
      syncWebMCPTools(owner);
      assert.deepEqual(textsOf('empty_cart').annotations, {
        readOnlyHint: true,
      });
      button.removeAttribute('toolreadonly');
      syncWebMCPTools(owner);
      assert.equal(textsOf('empty_cart').annotations, undefined);
    });
  });
}

describe('tool readiness', () => {
  let failure;

  beforeEach(() => {
    holds = [];
    registered.clear();
    failure = null;
    globalThis.toolManager = recordingApi({
      waitForToolsUntil(promise) {
        if (failure) throw failure;
        holds.push(promise.then(() => [...registered.keys()]));
      },
    });
  });

  afterEach(() => {
    delete globalThis.toolManager;
  });

  it('holds discovery until tools with an async component description are registered', async (t) => {
    let owner = ownerWith(t, '<button>Open</button>', 'open', () => {});
    owner.componentDescription = async () => 'Loaded context.';
    syncWebMCPTools(owner);
    assert.equal(registered.size, 0);
    assert.equal(holds.length, 1);
    assert.deepEqual(await holds[0], ['open_in_capable-owner']);

    owner.componentDescription = async () => 'Changed context.';
    syncWebMCPTools(owner);
    registerWebMCPTool(owner, 'extra', new ToolDescriptor({
      name: 'extra_tool',
      execute: () => 'done',
    }));
    assert.equal(holds.length, 3);
    assert.ok((await holds[2]).includes('extra_tool'));
    // The new tool also schedules a batched sync.
    await settle();

    let count = holds.length;
    owner.componentDescription = 'Ready context.';
    syncWebMCPTools(owner);
    await settle();
    assert.equal(holds.length, count);
  });

  it('registers tools when the browser refuses to hold discovery', async (t) => {
    failure = new Error('Not allowed.');
    let owner = ownerWith(t, '<button>Open</button>', 'open', () => {});
    owner.componentDescription = async () => 'Loaded context.';
    syncWebMCPTools(owner);
    await settle();
    assert.deepEqual([...registered.keys()], ['open_in_capable-owner']);
  });
});
