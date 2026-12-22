import { test, expect } from '@playwright/test';

/** Opens the fixture with a recording implementation of the native API. */
async function open(page, tag = 'sync-list') {
  await page.addInitScript(() => {
    let api = {
      calls: 0,
      tools: new Map(),
    };
    Object.defineProperty(document, 'modelContext', {
      configurable: true,
      value: {
        async registerTool(tool, { signal }) {
          api.calls++;
          api.tools.set(tool.name, tool);
          signal.addEventListener('abort', () => api.tools.get(tool.name) === tool && api.tools.delete(tool.name));
        },
      },
    });
    Object.assign(window, {
      nativeApi: api,
    });
  });
  await page.goto('/test/browser/fixtures/webmcp-sync.html');
  await page.waitForFunction(() => window.__READY);
  await page.evaluate(async (tag) => {
    let webmcp = await import('/core/webmcp.js');
    let list = document.createElement(tag);
    document.querySelector('main').append(list);
    let settle = () => new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
    Object.assign(window, {
      webmcp,
      list,
      settle,
      names: () => webmcp.getActiveWebMCPTools().map((tool) => tool.name).sort(),
      call: (name, item) => webmcp.executeWebMCPTool(name, { item }).content[0].text,
      items: (name) => webmcp.getActiveWebMCPTools().find((tool) => tool.name === name).inputSchema.properties.item.enum,
      rows: (...keys) => keys.map((key) => ({
        _KEY_: key,
        title: key,
      })),
    });
  }, tag);
}

test('list tools are registered once for each list change', async ({ page }) => {
  await open(page);
  let result = await page.evaluate(async () => {
    let keys = Array.from({
      length: 100,
    }, (_, idx) => `k${idx}`);
    list.$.rows = rows(...keys);
    await settle();
    let added = {
      tools: names().length,
      calls: nativeApi.calls,
      items: items('selectRow_in_sync-row').length,
      last: call('removeRow_in_sync-list_sync-row', 'k99'),
      descriptions: list.descriptionCalls,
    };
    list.$.rows = rows(...keys, 'extra');
    await settle();
    added.callsForOneMore = nativeApi.calls - added.calls;
    nativeApi.calls = 0;
    list.$.rows = [];
    await settle();
    return {
      added,
      cleared: {
        tools: names().length,
        native: nativeApi.tools.size,
        calls: nativeApi.calls,
        descriptions: list.descriptionCalls,
      },
    };
  });
  expect(result).toEqual({
    added: {
      tools: 2,
      calls: 2,
      items: 100,
      last: 'Response status - ok: k99',
      descriptions: 1,
      callsForOneMore: 2,
    },
    cleared: {
      tools: 0,
      native: 0,
      calls: 0,
      descriptions: 1,
    },
  });
});

test('row tools follow the item after rows are reused', async ({ page }) => {
  await open(page);
  let result = await page.evaluate(async () => {
    list.$.rows = rows('a', 'b', 'c');
    await settle();
    list.$.rows = rows('b', 'c');
    await settle();
    return {
      names: names(),
      items: ['selectRow_in_sync-row', 'removeRow_in_sync-list_sync-row'].map(items),
      selected: call('selectRow_in_sync-row', 'b'),
      removed: call('removeRow_in_sync-list_sync-row', 'b'),
    };
  });
  expect(result).toEqual({
    names: ['removeRow_in_sync-list_sync-row', 'selectRow_in_sync-row'],
    items: [['b', 'c'], ['b', 'c']],
    selected: 'Response status - ok: b',
    removed: 'Response status - ok: b',
  });
});

test('reused rows are never called through stale tools while a description is loading', async ({ page }) => {
  await open(page);
  let result = await page.evaluate(async () => {
    list.$.rows = rows('a', 'b', 'c');
    await settle();
    let finish;
    list.componentDescription = () => new Promise((resolve) => {
      finish = () => resolve('Loaded.');
    });
    list.syncWebMCPTools();
    list.$.rows = rows('b', 'c');
    await settle();
    let pending = {
      kept: call('removeRow_in_sync-list_sync-row', 'b'),
      gone: call('removeRow_in_sync-list_sync-row', 'a'),
    };
    finish();
    await settle();
    return {
      pending,
      description: nativeApi.tools.get('removeRow_in_sync-list_sync-row').description,
      items: items('removeRow_in_sync-list_sync-row'),
    };
  });
  expect(result.pending.kept).toBe('Response status - ok: b');
  expect(result.pending.gone).toContain('"a" is not in the list');
  expect(result.description).toContain('Loaded.');
  expect(result.items).toEqual(['b', 'c']);
});

test('row tools survive reordering and moving the list', async ({ page }) => {
  await open(page, 'keyed-list');
  let result = await page.evaluate(async () => {
    list.$.rows = rows('a', 'b', 'c');
    await settle();
    let tools = () => names().map((name) => [name, items(name)]);
    let initial = tools();
    list.$.rows = rows('c', 'a', 'b');
    await settle();
    let reordered = tools();
    let selected = call('selectRow_in_sync-row', 'a');
    document.querySelector('aside').append(list);
    await settle();
    let moved = tools();
    list.remove();
    await settle();
    return {
      initial,
      reordered,
      selected,
      moved,
      removed: names(),
      native: nativeApi.tools.size,
    };
  });
  expect(result.initial).toEqual([
    ['removeRow_in_keyed-list_sync-row', ['a', 'b', 'c']],
    ['selectRow_in_sync-row', ['a', 'b', 'c']],
  ]);
  expect(result.reordered).toEqual(result.initial.map(([name]) => [name, ['c', 'a', 'b']]));
  expect(result.selected).toBe('Response status - ok: a');
  expect(result.moved).toEqual(result.reordered);
  expect(result.removed).toEqual([]);
  expect(result.native).toBe(0);
});

test('unchanged tools stay registered and changed ones are replaced', async ({ page }) => {
  await open(page);
  let result = await page.evaluate(async () => {
    list.$.rows = rows('a', 'b');
    await settle();
    nativeApi.calls = 0;
    let [row, other] = document.querySelectorAll('sync-row');
    row.syncWebMCPTools();
    row.syncWebMCPTools();
    await settle();
    let unchanged = nativeApi.calls;
    row.querySelector('button').textContent = 'Open';
    other.querySelector('button').textContent = 'Open';
    row.syncWebMCPTools();
    await settle();
    let changed = nativeApi.calls;
    let native = nativeApi.tools.get('selectRow_in_sync-row');
    list.syncWebMCPTools();
    await settle();
    return {
      unchanged,
      changed,
      description: native.description,
      parentDescription: nativeApi.tools.get('removeRow_in_sync-list_sync-row').description,
    };
  });
  expect(result.unchanged).toBe(0);
  expect(result.changed).toBe(1);
  expect(result.description).toContain('Activate control: Open.');
  expect(result.parentDescription).toContain('Description 2.');
});

test('imperative and runtime descriptors stay registered next to the component tools', async ({ page }) => {
  await open(page);
  let result = await page.evaluate(async () => {
    let { ToolDescriptor, registerWebMCPTool, unregisterWebMCPTools } = webmcp;
    let tool = (value) => new ToolDescriptor({
      execute: () => value,
    });
    list.syncWebMCPTools();
    registerWebMCPTool(list, 'imperative', tool('imperative'));
    list.$.rows = rows('a');
    await settle();
    let duringDescription = names();
    list.localCtx.add('runtime', tool('runtime'));
    await settle();
    let published = names();
    list.$.runtime = tool('replaced');
    await settle();
    let replaced = webmcp.executeWebMCPTool('runtime_in_sync-list');
    list.localCtx.delete('runtime');
    await settle();
    let deleted = names();
    document.querySelector('aside').append(list);
    await settle();
    let moved = names();
    unregisterWebMCPTools(list);
    list.syncWebMCPTools();
    await settle();
    return {
      duringDescription,
      published,
      replaced,
      deleted,
      moved,
      unregistered: names(),
    };
  });
  let own = [
    'removeRow_in_sync-list_sync-row',
    'selectRow_in_sync-row',
  ];
  let withImperative = [
    'imperative_in_sync-list',
    ...own,
  ];
  expect(result).toEqual({
    duringDescription: withImperative,
    published: [
      'imperative_in_sync-list',
      'removeRow_in_sync-list_sync-row',
      'runtime_in_sync-list',
      'selectRow_in_sync-row',
    ],
    replaced: 'replaced',
    deleted: withImperative,
    moved: withImperative,
    unregistered: own,
  });
});
