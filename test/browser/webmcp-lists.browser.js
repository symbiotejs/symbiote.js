import { test, expect } from '@playwright/test';

async function open(page, markup) {
  await page.goto('/test/browser/fixtures/webmcp-lists.html');
  await page.waitForFunction(() => window.__READY);
  await page.evaluate(async (markup) => {
    let webmcp = await import('/core/webmcp.js');
    let settle = () => new Promise((resolve) => setTimeout(resolve, 20));
    document.querySelector('main').innerHTML = markup;
    await settle();
    Object.assign(window, {
      webmcp,
      settle,
      root: document.querySelector('main').firstElementChild,
      tools: () => webmcp.getActiveWebMCPTools(),
      names: () => webmcp.getActiveWebMCPTools().map((tool) => tool.name).sort(),
      tool: (name) => webmcp.getActiveWebMCPTools().find((tool) => tool.name === name),
      call(name, input) {
        let result = webmcp.executeWebMCPTool(name, input);
        return result.content?.[0].text ?? result;
      },
      tasks: (...keys) => keys.map((key) => ({
        _KEY_: key,
        title: `Task ${key}`,
      })),
    });
  }, markup);
}

test('rows share one tool per action and are chosen with "item"', async ({ page }) => {
  await open(page, '<task-board></task-board>');
  let result = await page.evaluate(async () => {
    root.$.todo = tasks('a', 'b', 'c');
    await settle();
    let remove = tool('remove_in_task-board_board-task');
    return {
      remove: {
        ownerName: remove.ownerName,
        schema: remove.inputSchema,
        annotations: remove.annotations,
        description: remove.description,
      },
      open: tool('open_in_board-task'),
      level: tool('set_level').inputSchema,
      calls: [
        call('remove_in_task-board_board-task', { item: 'b' }),
        call('open_in_board-task', { item: 'c' }),
        call('set_level', { item: 'a', value: 'high' }),
      ],
      selected: [...document.querySelectorAll('select')].map((select) => select.value),
      refused: [
        call('open_in_board-task', { item: 'x' }),
        call('open_in_board-task'),
        call('set_level', { item: 'a', value: 'missing' }),
      ],
    };
  });
  expect(result.remove.ownerName).toBe('task-board');
  expect(result.remove.schema).toEqual({
    type: 'object',
    properties: {
      item: {
        type: 'string',
        enum: ['a', 'b', 'c'],
        description: 'List item to act on.',
      },
    },
    required: ['item'],
    additionalProperties: false,
  });
  expect(result.remove.annotations).toEqual({ readOnlyHint: true });
  expect(result.remove.description).toContain('Activate control: Remove.');
  expect(result.remove.description).toContain('List: todo.');
  expect(result.open).toMatchObject({
    key: 'auto:open',
    ownerName: 'board-task',
    ownerType: 'list',
  });
  expect(result.open.description).toContain('Activate control: open.');
  expect(result.open.inputSchema.properties.item.description).toBe('List item to act on. a: Task a; b: Task b; c: Task c.');
  expect(Object.keys(result.level.properties)).toEqual(['item', 'value']);
  expect(result.level.required).toEqual(['item']);
  expect(result.calls).toEqual([
    'Response status - ok: Task b',
    'Response status - ok: Task c',
    'Response status - ok: Task a high',
  ]);
  expect(result.selected).toEqual(['high', 'low', 'low']);
  expect(result.refused[0]).toContain('"x" is not in the list');
  expect(result.refused[1]).toContain('"item"');
  expect(result.refused[2]).toContain('Unknown or disabled select option');
});

test('a single row does not need "item", and the tool leaves with the last row', async ({ page }) => {
  await open(page, '<task-board></task-board>');
  let result = await page.evaluate(async () => {
    root.$.todo = tasks('a');
    await settle();
    let single = {
      required: tool('open_in_board-task').inputSchema.required,
      without: call('open_in_board-task'),
      with: call('open_in_board-task', { item: 'a' }),
    };
    root.$.todo = [];
    let removed = webmcp.executeWebMCPTool('open_in_board-task', { item: 'a' }).isError;
    await settle();
    return {
      single,
      removed,
      left: names(),
    };
  });
  expect(result).toEqual({
    single: {
      required: [],
      without: 'Response status - ok: Task a',
      with: 'Response status - ok: Task a',
    },
    removed: true,
    left: [],
  });
});

test('any key identifies its own row', async ({ page }) => {
  await open(page, '<task-board></task-board>');
  let result = await page.evaluate(async () => {
    let keys = ['молоко', 'хлеб', 'a b', 'a-b', 7];
    root.$.todo = tasks(...keys);
    await settle();
    let opened = keys.map((item) => call('open_in_board-task', { item }));
    let explicit = names().filter((name) => name.startsWith('inspect_'));
    let byName = explicit.map((name) => webmcp.executeWebMCPTool(name)).sort();
    root.$.todo = tasks('хлеб', 'a b', 'a-b', 7);
    await settle();
    return {
      items: tool('open_in_board-task').inputSchema.properties.item.enum,
      opened,
      explicit,
      byName,
      kept: names().filter((name) => name.startsWith('inspect_')).every((name) => explicit.includes(name)),
      duplicates: await (async () => {
        root.$.todo = tasks('same', 'same');
        await settle();
        return tool('open_in_board-task').inputSchema.properties.item.enum;
      })(),
    };
  });
  expect(result.items).toEqual(['хлеб', 'a b', 'a-b', '7']);
  expect(result.opened).toEqual(['молоко', 'хлеб', 'a b', 'a-b', '7'].map((key) => `Response status - ok: Task ${key}`));
  expect(new Set(result.explicit).size).toBe(5);
  expect(result.explicit.every((name) => /^[\w-]+$/.test(name))).toBe(true);
  expect(result.explicit).toContain('inspect_in_board-task_a-b');
  expect(result.byName).toEqual(['Task 7', 'Task a b', 'Task a-b', 'Task молоко', 'Task хлеб']);
  expect(result.kept).toBe(true);
  expect(result.duplicates).toEqual(['same', 'same#2']);
});

test('two lists of one component have separate tools', async ({ page }) => {
  await open(page, '<task-board></task-board>');
  let result = await page.evaluate(async () => {
    root.$.todo = [{ title: 'First' }, { title: 'Second' }];
    root.$.done = [{ title: 'Third' }];
    await settle();
    let own = tools().filter((item) => item.name.startsWith('remove_') || item.name.startsWith('open_'));
    return own.map((item) => ({
      name: item.name,
      list: item.description.match(/List: (\S+)\./)?.[1],
      items: item.inputSchema.properties.item.enum,
      first: call(item.name, { item: '0' }),
    })).sort((a, b) => a.name.localeCompare(b.name));
  });
  expect(result).toEqual([
    {
      name: 'open_in_board-task',
      list: 'todo',
      items: ['0', '1'],
      first: 'Response status - ok: First',
    },
    {
      name: 'open_in_board-task_done',
      list: 'done',
      items: ['0'],
      first: 'Response status - ok: Third',
    },
    {
      name: 'remove_in_task-board_board-task',
      list: 'todo',
      items: ['0', '1'],
      first: 'Response status - ok: First',
    },
    {
      name: 'remove_in_task-board_board-task_done',
      list: 'done',
      items: ['0'],
      first: 'Response status - ok: Third',
    },
  ]);
});

test('nested rows and components inside rows use the path of their row', async ({ page }) => {
  await open(page, '<task-board></task-board>');
  let result = await page.evaluate(async () => {
    let steps = (...names) => names.map((name) => ({ name }));
    let [a, b] = tasks('a', 'b');
    root.$.todo = [{ ...a, steps: steps('one', 'two') }, { ...b, steps: steps('three') }];
    await settle();
    let before = {
      finish: tool('finishStep_in_board-task_board-step').inputSchema.properties.item.enum,
      drop: tool('dropStep_in_task-board_board-step').inputSchema.properties.item.enum,
      likes: names().filter((name) => name.startsWith('like_')),
      calls: [
        call('finishStep_in_board-task_board-step', { item: 'b/0' }),
        call('dropStep_in_task-board_board-step', { item: 'a/1' }),
        call('like_in_like-button', { item: 'b' }),
        call('like_in_like-button-2', { item: 'a' }),
      ],
    };
    root.$.todo = [{ ...b, steps: steps('three') }];
    await settle();
    return {
      before,
      finish: tool('finishStep_in_board-task_board-step').inputSchema.properties.item.enum,
      drop: tool('dropStep_in_task-board_board-step').inputSchema.properties.item.enum,
      like: tool('like_in_like-button').inputSchema.properties.item.enum,
      calls: [
        call('finishStep_in_board-task_board-step', { item: 'b/0' }),
        call('like_in_like-button', { item: 'b' }),
      ],
    };
  });
  expect(result.before.finish).toEqual(['a/0', 'a/1', 'b/0']);
  expect(result.before.drop).toEqual(['a/0', 'a/1', 'b/0']);
  expect(result.before.likes).toEqual(['like_in_like-button', 'like_in_like-button-2']);
  expect(result.before.calls).toEqual([
    'Response status - ok: Task b finished three',
    'Response status - ok: dropped two',
    'Response status - ok: like Task b',
    'Response status - ok: love Task a',
  ]);
  expect(result.finish).toEqual(['b/0']);
  expect(result.drop).toEqual(['b/0']);
  expect(result.like).toEqual(['b']);
  expect(result.calls).toEqual([
    'Response status - ok: Task b finished three',
    'Response status - ok: like Task b',
  ]);
});

test('rows with their own tool names keep separate tools', async ({ page }) => {
  await open(page, '<nav-menu></nav-menu>');
  let result = await page.evaluate(async () => {
    root.$.pages = ['home', 'about'].map((name) => ({
      _KEY_: name,
      tool: `open_${name}`,
      title: name,
      go: () => `went ${name}`,
    }));
    await settle();
    return {
      names: names(),
      required: tool('open_about').inputSchema.required,
      called: call('open_about'),
    };
  });
  expect(result).toEqual({
    names: ['open_about', 'open_home'],
    required: [],
    called: 'Response status - ok: went about',
  });
});

test('a row that changed since the last sync is refused instead of acting on another item', async ({ page }) => {
  await open(page, '<task-board></task-board>');
  let result = await page.evaluate(async () => {
    root.$.todo = tasks('a', 'b', 'c');
    await settle();
    root.$.todo = tasks('b', 'c');
    let early = ['a', 'c'].map((item) => call('open_in_board-task', { item }));
    await settle();
    return {
      early,
      later: ['b', 'c'].map((item) => call('open_in_board-task', { item })),
    };
  });
  for (let text of result.early) {
    expect(text).toContain('is not in the list');
  }
  expect(result.later).toEqual(['Response status - ok: Task b', 'Response status - ok: Task c']);
});

test('instances of one component are told apart by their id', async ({ page }) => {
  await open(page, '<user-form id="shipping"></user-form><user-form id="billing"></user-form><user-form></user-form>');
  let result = await page.evaluate(() => tools().map((item) => ({
    name: item.name,
    component: item.description.match(/Component: (.+)\./)[1],
    saved: call(item.name),
  })));
  expect(result).toEqual([
    {
      name: 'save_in_user-form',
      component: '<user-form id="shipping">',
      saved: 'Response status - ok: shipping',
    },
    {
      name: 'save_in_user-form_billing',
      component: '<user-form id="billing">',
      saved: 'Response status - ok: billing',
    },
    {
      name: 'save_in_user-form-2',
      component: '<user-form>',
      saved: 'Response status - ok',
    },
  ]);
});

test('rows of server-rendered lists are identified before the first data change', async ({ page }) => {
  await open(page, `<ssr-list><div itemize="rows" item-tag="ssr-row">
    <ssr-row><button bind="onclick: pick">Pick</button><b>A</b></ssr-row>
    <ssr-row><button bind="onclick: pick">Pick</button><b>B</b></ssr-row>
  </div></ssr-list>`);
  let result = await page.evaluate(async () => {
    let { default: Symbiote } = await import('/core/Symbiote.js');
    class SsrRow extends Symbiote {
      ssrMode = true;
      init$ = {
        pick: (event) => event.target.nextElementSibling.textContent,
      };
    }
    SsrRow.reg('ssr-row');
    class SsrList extends Symbiote {
      ssrMode = true;
      init$ = {
        rows: [{}, {}],
      };
    }
    SsrList.reg('ssr-list');
    await settle();
    let hydrated = tool('pick_in_ssr-row').inputSchema.properties.item.enum;
    let picked = call('pick_in_ssr-row', { item: '1' });
    root.$.rows = tasks('a', 'b');
    await settle();
    return {
      names: names(),
      hydrated,
      picked,
      updated: tool('pick_in_ssr-row').inputSchema.properties.item.enum,
    };
  });
  expect(result).toEqual({
    names: ['pick_in_ssr-row'],
    hydrated: ['0', '1'],
    picked: 'Response status - ok: B',
    updated: ['a', 'b'],
  });
});
