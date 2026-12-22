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
      call: (name) => webmcp.executeWebMCPTool(name).content[0].text,
      rows: (...keys) => keys.map((key) => ({
        _KEY_: key,
        title: key,
      })),
    });
  }, tag);
}

test('every row gets its tools with one registration each', async ({ page }) => {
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
      last: call('removeRow_in_sync-list_sync-row_k99'),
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
      tools: 200,
      calls: 200,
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
      selected: call('selectRow_in_sync-row_b'),
      removed: call('removeRow_in_sync-list_sync-row_b'),
    };
  });
  expect(result).toEqual({
    names: [
      'removeRow_in_sync-list_sync-row_b',
      'removeRow_in_sync-list_sync-row_c',
      'selectRow_in_sync-row_b',
      'selectRow_in_sync-row_c',
    ],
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
      kept: call('removeRow_in_sync-list_sync-row_b'),
      gone: webmcp.executeWebMCPTool('removeRow_in_sync-list_sync-row_a').isError,
    };
    finish();
    await settle();
    return {
      pending,
      description: nativeApi.tools.get('removeRow_in_sync-list_sync-row_b').description,
    };
  });
  expect(result.pending).toEqual({
    kept: 'Response status - ok: b',
    gone: true,
  });
  expect(result.description).toContain('Loaded.');
});

test('row tools survive reordering and moving the list', async ({ page }) => {
  await open(page, 'keyed-list');
  let result = await page.evaluate(async () => {
    list.$.rows = rows('a', 'b', 'c');
    await settle();
    let initial = names();
    list.$.rows = rows('c', 'a', 'b');
    await settle();
    let reordered = names();
    let selected = call('selectRow_in_sync-row_a');
    document.querySelector('aside').append(list);
    await settle();
    let moved = names();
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
  expect(result.initial).toHaveLength(6);
  expect(result.reordered).toEqual(result.initial);
  expect(result.selected).toBe('Response status - ok: a');
  expect(result.moved).toEqual(result.initial);
  expect(result.removed).toEqual([]);
  expect(result.native).toBe(0);
});

test('unchanged tools stay registered and changed ones are replaced', async ({ page }) => {
  await open(page);
  let result = await page.evaluate(async () => {
    list.$.rows = rows('a', 'b');
    await settle();
    nativeApi.calls = 0;
    let row = document.querySelector('sync-row');
    row.syncWebMCPTools();
    row.syncWebMCPTools();
    await settle();
    let unchanged = nativeApi.calls;
    row.querySelector('button').textContent = 'Open';
    row.syncWebMCPTools();
    await settle();
    let changed = nativeApi.calls;
    let native = nativeApi.tools.get('selectRow_in_sync-row_a');
    list.syncWebMCPTools();
    await settle();
    return {
      unchanged,
      changed,
      description: native.description,
      parentDescription: nativeApi.tools.get('removeRow_in_sync-list_sync-row_a').description,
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
    'removeRow_in_sync-list_sync-row_a',
    'selectRow_in_sync-row_a',
  ];
  let withImperative = [
    'imperative_in_sync-list',
    ...own,
  ];
  expect(result).toEqual({
    duringDescription: withImperative,
    published: [
      'imperative_in_sync-list',
      'removeRow_in_sync-list_sync-row_a',
      'runtime_in_sync-list',
      'selectRow_in_sync-row_a',
    ],
    replaced: 'replaced',
    deleted: withImperative,
    moved: withImperative,
    unregistered: own,
  });
});
