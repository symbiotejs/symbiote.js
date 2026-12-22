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
const { DICT } = await import('../../core/dictionary.js');
const { devState, onDevMessage } = await import('../../core/warn.js');
const { WEBMCP_DICT: MCP } = await import('../../core/webmcp-dictionary.js');
const { ToolDescriptor, getActiveWebMCPTools, syncWebMCPTools, unregisterWebMCPTools } = await import('../../core/webmcp.js');

let messages = [];
let printed = [];
let savedLog = globalThis.__SYMBIOTE_DEV_LOG;

onDevMessage((message) => messages.push(message));

beforeEach(() => {
  messages = [];
  printed = [];
  devState.printed.clear();
  devState.devMode = true;
  globalThis.__SYMBIOTE_DEV_LOG = (type, code) => printed.push(code);
});

afterEach(() => {
  devState.devMode = false;
  globalThis.__SYMBIOTE_DEV_LOG = savedLog;
});

function reported(code) {
  return messages.filter((message) => message.code === code).map(({ args }) => args);
}

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 20));
}

function tool(options = {}) {
  return new ToolDescriptor({
    description: 'A described action.',
    execute() {},
    ...options,
  });
}

function useContext(t, uid, state) {
  t.after(() => PubSub.deleteCtx(uid));
  return PubSub.registerCtx(state, uid);
}

function ownerWith(t, markup, handler, extra = {}) {
  let owner = document.createElement('warned-owner');
  owner.innerHTML = markup;
  owner.$ = {
    run: handler,
  };
  owner.localCtx = new PubSub(owner.$);
  owner.mcpToolMode = true;
  owner[MCP.EVENTS_KEY] = [
    {
      el: owner.firstElementChild,
      prop: 'onclick',
      key: 'run',
    },
  ];
  Object.assign(owner, extra);
  document.body.append(owner);
  t.after(() => {
    unregisterWebMCPTools(owner);
    owner.remove();
  });
  syncWebMCPTools(owner);
  return owner;
}

describe('WebMCP warnings', () => {
  it('W19: names the option whose function failed', (t) => {
    let error = new Error('no schema');
    let ctx = useContext(t, 'failing', {
      broken: tool({
        inputSchema() {
          throw error;
        },
      }),
    });
    assert.deepEqual(reported(19), [
      [
        'broken',
        'inputSchema',
        error,
      ],
    ]);
    assert.equal(messages[0].source, ctx);
    assert.equal(getActiveWebMCPTools().length, 1);
  });

  it('W19: covers sync and async component descriptions', async (t) => {
    let syncError = new Error('sync');
    let asyncError = new Error('async');
    ownerWith(t, '<button>Run</button>', () => {}, {
      componentDescription() {
        throw syncError;
      },
    });
    ownerWith(t, '<button>Run</button>', () => {}, {
      id: 'second',
      async componentDescription() {
        throw asyncError;
      },
    });
    await settle();
    assert.deepEqual(reported(19), [
      [
        'warned-owner',
        'componentDescription',
        syncError,
      ],
      [
        'warned-owner',
        'componentDescription',
        asyncError,
      ],
    ]);
  });

  it('W20: reports names that browsers reject', (t) => {
    useContext(t, 'names', {
      first: tool({
        name: 'save note',
      }),
      second: tool({
        name: 'x'.repeat(129),
      }),
      third: tool({
        name: 'notes.save_all-1',
      }),
    });
    assert.deepEqual(reported(20), [
      [
        'save note',
      ],
      [
        'x'.repeat(129),
      ],
    ]);
  });

  it('W21: reports a number added to a name in use, not an added id', (t) => {
    ownerWith(t, '<button>Run</button>', () => {});
    ownerWith(t, '<button>Run</button>', () => {}, {
      id: 'named',
    });
    assert.deepEqual(reported(21), []);
    ownerWith(t, '<button>Run</button>', () => {});
    ownerWith(t, '<button>Run</button>', () => {});
    assert.deepEqual(reported(21), [
      [
        'run_in_warned-owner',
        'warned-owner',
        'run_in_warned-owner-2',
      ],
      [
        'run_in_warned-owner',
        'warned-owner',
        'run_in_warned-owner-3',
      ],
    ]);
    assert.deepEqual(printed, [
      21,
    ]);
  });

  it('W22: reports tools that nobody described', (t) => {
    useContext(t, 'undescribed', {
      first: tool({
        description: '',
      }),
      second: tool({
        description: () => '',
      }),
      third: tool(),
    });
    ownerWith(t, '<button></button>', () => {});
    ownerWith(t, '<button>Run</button>', () => {}, {
      id: 'labelled',
    });
    assert.deepEqual(reported(22), [
      [
        'first',
      ],
      [
        'second',
      ],
      [
        'run_in_warned-owner',
      ],
    ]);
  });

  it('W23: reports controls left out for lack of a name', (t) => {
    let generated = Object.assign(() => {}, {
      [DICT.GENERATED_HANDLER_KEY]: true,
    });
    let owner = ownerWith(t, '<button></button>', generated);
    ownerWith(t, '<button toolname="open_menu"></button>', generated);
    assert.deepEqual(reported(23), [
      [
        'warned-owner',
        'run',
        'button',
        'onclick',
      ],
    ]);
    assert.equal(messages.find(({ code }) => code === 23).source, owner.firstElementChild);
  });

  it('W24: reports a page with too many tools once', async (t) => {
    let state = (count, prefix) => Object.fromEntries(Array.from({
      length: count,
    }, (_, idx) => [
      `${prefix}${idx}`,
      tool(),
    ]));
    useContext(t, 'few', state(10, 'few'));
    useContext(t, 'many', state(40, 'many'));
    await settle();
    assert.deepEqual(reported(24), []);
    useContext(t, 'one', state(1, 'one'));
    await settle();
    assert.deepEqual(reported(24), [
      [
        51,
        'many',
        40,
      ],
    ]);
    useContext(t, 'another', state(1, 'another'));
    await settle();
    assert.deepEqual(printed, [
      24,
    ]);
  });

  it('checks names, descriptions and counts in dev mode only', async (t) => {
    devState.devMode = false;
    useContext(t, 'quiet', {
      first: tool({
        name: 'not valid',
        description: '',
      }),
      ...Object.fromEntries(Array.from({
        length: 60,
      }, (_, idx) => [
        `quiet${idx}`,
        tool(),
      ])),
    });
    ownerWith(t, '<button>Run</button>', () => {});
    ownerWith(t, '<button>Run</button>', () => {});
    await settle();
    assert.deepEqual(messages, []);
  });
});
