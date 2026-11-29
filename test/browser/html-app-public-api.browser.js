import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/test/browser/fixtures/html-app-sources.html');
});

async function mount(page, markup) {
  await page.evaluate((markup) => { document.body.innerHTML = markup; }, markup);
}

test('a complete HTML document connects consumers before router outputs are initialized', async ({ page }) => {
  let release;
  await page.route('**/initial-routes.json', async (route) => {
    await new Promise((done) => { release = done; });
    await route.fulfill({ json: { routes: {
      first: { default: true, title: 'First', src: '/first.html' },
      second: { title: 'Second', src: '/second.html' },
    } } });
  });
  await page.route(/\/(first|second)\.html$/, (route) => route.fulfill({
    contentType: 'text/html', body: '<h2>' + new URL(route.request().url()).pathname + '</h2>',
  }));
  await page.route('**/public-api-document.html', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html><head><script type="module" src="/html-app/index.js"></script></head><body>'
      + '<sym-router ctx="R" src="/initial-routes.json"></sym-router>'
      + '<sym-context ctx="APP"></sym-context><sym-context>'
      + '<output bind="textContent: R/loading"></output>'
      + '<button value="second" bind="onclick: [navigate]R">Second</button>'
      + '<sym-import bind="src: R/src"></sym-import></sym-context></body></html>',
  }));
  await page.goto('/public-api-document.html');
  await expect.poll(() => !!release).toBe(true);
  await expect(page.locator('output')).toHaveText('true');
  release();
  await expect(page.locator('h2')).toHaveText('/first.html');
  await expect(page.locator('output')).toHaveText('false');
  await page.getByRole('button', { name: 'Second', exact: true }).click();
  await expect(page.locator('h2')).toHaveText('/second.html');
});

test('plain router outputs drive reflected import src across navigation and route replacement', async ({ page }) => {
  await page.route('**/routes.json', (route) => route.fulfill({ json: { routes: {
    first: { default: true, title: 'First', src: '/first.html' },
    second: { title: 'Second', src: '/second.html' },
    error: { error: true, src: '/error.html' },
  } } }));
  await page.route(/\/(first|second|replacement|error)\.html$/, (route) => route.fulfill({
    contentType: 'text/html', body: '<h2>' + new URL(route.request().url()).pathname + '</h2>',
  }));
  await mount(page, '<sym-router ctx="R" src="/routes.json"></sym-router><sym-context>'
    + '<button value="second" bind="onclick: [navigate]R">Second</button>'
    + '<sym-import bind="src: R/src"></sym-import>'
    + '<output bind="textContent: R/src"></output></sym-context>');
  await expect(page.locator('h2')).toHaveText('/first.html');
  await page.getByRole('button', { name: 'Second' }).click();
  await expect(page.locator('h2')).toHaveText('/second.html');
  await expect(page.locator('output')).toHaveText('/second.html');
  expect(await page.evaluate(() => {
    let router = document.querySelector('sym-router');
    let importer = document.querySelector('sym-import');
    let readonly;
    try { router.$.src = '/untrusted.html'; } catch { readonly = true; }
    return { source: router.$.src, legacy: router.$['+src'], params: router.$.params,
      legacyParams: router.$['+params'], input: router.src, imported: importer.src, readonly };
  })).toEqual({ source: '/second.html', legacy: '/second.html',
    params: { title: 'Second', src: '/second.html' }, legacyParams: { title: 'Second', src: '/second.html' },
    input: '/routes.json', imported: '/second.html', readonly: true });
  await page.evaluate(() => {
    let router = document.querySelector('sym-router');
    router.$.routes = { ...router.$.routes, second: { title: 'Second', src: '/replacement.html' } };
  });
  await expect(page.locator('h2')).toHaveText('/replacement.html');
  await page.goBack();
  await expect(page.locator('h2')).toHaveText('/first.html');
});

test('import source properties upgrade correctly and plain loading and errors stay reactive', async ({ page }) => {
  let release;
  await page.route('**/slow.html', async (route) => {
    await new Promise((done) => { release = done; });
    await route.fulfill({ contentType: 'text/html', body: '<h2>Loaded fragment</h2>' });
  });
  await page.route('**/missing.html', (route) => route.fulfill({ status: 503 }));
  await mount(page, '<sym-context ctx="APP"><script type="application/json">'
    + '{"url":"/slow.html","importLoading":false,"map":"APP/importLoading: loading"}</script>'
    + '<sym-import bind="src: url; pubMap: map">'
    + '<p bind="hidden: !loading">Waiting</p></sym-import></sym-context>');
  await expect(page.getByText('Waiting', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.querySelector('sym-context').$.importLoading)).toBe(true);
  await expect.poll(() => !!release).toBe(true);
  release();
  await expect(page.locator('h2')).toHaveText('Loaded fragment');
  await expect.poll(() => page.evaluate(() => document.querySelector('sym-import').$.loading)).toBe(false);
  await page.evaluate(() => { document.querySelector('sym-context').$.url = '/missing.html'; });
  await expect.poll(() => page.evaluate(() => document.querySelector('sym-import').$.loadError?.status)).toBe(503);
  let messages = await page.evaluate(() => {
    let owner = document.querySelector('sym-import');
    return { plain: owner.$.loadErrorMessage, legacy: owner.$['+loadErrorMessage'] };
  });
  expect(messages.plain).toBe(messages.legacy);
  expect(messages.plain).not.toBe('');
  await expect(page.locator('h2')).toHaveText('Loaded fragment');
});

test('context property configuration loads, syncs and persists data without serializing public status', async ({ page }) => {
  let sent;
  await page.route('**/data.json', (route) => route.fulfill({ json: { title: 'Fetched' } }));
  await page.route('**/save', async (route) => {
    sent = { method: route.request().method(), data: route.request().postDataJSON() };
    await route.fulfill({ status: 204 });
  });
  await mount(page, '<sym-context><script type="application/json">'
    + '{"url":"/data.json","write":"/save","method":"PATCH","key":"public-api","fields":"title"}</script>'
    + '<sym-context ctx="APP" bind="src: url; sync: write; syncMethod: method; storageKey: key; storageKeys: fields">'
    + '<button bind="onclick: [sync]APP">Send</button><button bind="onclick: [persist]APP">Save</button>'
    + '<p bind="textContent: title"></p></sym-context></sym-context>');
  await expect(page.locator('p')).toHaveText('Fetched');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(() => sent).toEqual({ method: 'PATCH', data: { title: 'Fetched' } });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('public-api'))?.data)).toEqual({ title: 'Fetched' });
  expect(await page.evaluate(() => {
    let owner = document.querySelector('sym-context[ctx="APP"]');
    return { loading: owner.$.loading, legacyLoading: owner.$['+loading'], storageFound: owner.$.storageFound,
      statusKeysSelected: [...owner.contextData.keys].some((key) => ['loading', 'storageFound', 'revision'].includes(key)) };
  })).toEqual({ loading: false, legacyLoading: false, storageFound: true, statusKeysSelected: false });
});

test('authored and fetched data retain priority over plain status names', async ({ page }) => {
  await page.route('**/collision.json', (route) => route.fulfill({ json: { saving: 'Application saving field' } }));
  await mount(page, '<sym-context ctx="APP" src="/collision.json"><script type="application/json">'
    + '{"loading":"Application loading field"}</script><output>{{loading}}</output></sym-context>');
  await expect(page.locator('output')).toHaveText('Application loading field');
  await expect.poll(() => page.evaluate(() => document.querySelector('sym-context').$.saving)).toBe('Application saving field');
  expect(await page.evaluate(() => {
    let owner = document.querySelector('sym-context');
    return { data: owner.contextData.snapshot().data, loading: owner.$['+loading'], saving: owner.$['+saving'] };
  })).toEqual({ data: { loading: 'Application loading field', saving: 'Application saving field' }, loading: false, saving: false });
});

test('collection and conditional properties reconfigure their existing subscriptions', async ({ page }) => {
  await mount(page, '<sym-context ctx="APP"><script type="application/json">'
    + '{"items":[{"id":"first","title":"First"}],"other":[{"id":"second","title":"Second"},{"id":"third","title":"Third"}],'
    + '"source":"APP/items","condition":"APP/visible","visible":true,"count":0}</script>'
    + '<sym-collection bind="data: source" pub-map="APP/count: count"><ul itemize="items"><template><li>{{title}}</li></template></ul></sym-collection>'
    + '<sym-conditional bind="when: condition" behavior="dom-add"><p>Conditional content</p></sym-conditional></sym-context>');
  await expect(page.locator('li')).toHaveText(['First']);
  await expect(page.getByText('Conditional content')).toBeVisible();
  await page.evaluate(() => { document.querySelector('sym-context').$ = { source: 'APP/other', visible: false }; });
  await expect(page.locator('li')).toHaveText(['Second', 'Third']);
  await expect(page.getByText('Conditional content')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.querySelector('sym-context').$.count)).toBe(2);
});

test('plain status subscriptions are released on destruction and rebuilt on reconnection', async ({ page }) => {
  await mount(page, '<sym-context ctx="APP"><script type="application/json">{"title":"Kept"}</script></sym-context>');
  await page.evaluate(() => {
    let owner = document.querySelector('sym-context');
    window.previousContext = owner.localCtx;
    window.removedOwner = owner;
    owner.readyToDestroy = true;
    owner.remove();
  });
  await expect.poll(() => page.evaluate(() => Object.hasOwn(window.previousContext.store, 'loading'))).toBe(false);
  expect(await page.evaluate(() => window.previousContext.callbackMap['+loading']?.size ?? 0)).toBe(0);
  await page.evaluate(() => { document.body.append(window.removedOwner); });
  await expect.poll(() => page.evaluate(() => document.querySelector('sym-context').$.loading)).toBe(false);
  expect(await page.evaluate(() => document.querySelector('sym-context').$.title)).toBe('Kept');
});

test('collection reference properties update filtering, searching, sorting and outgoing maps', async ({ page }) => {
  await mount(page, '<sym-context ctx="APP"><script type="application/json">'
    + '{"items":[{"id":"a","title":"Alpha","done":false},{"id":"b","title":"Beta","done":true}],'
    + '"filter":{"done":false},"query":"","order":{"field":"title","direction":"desc"},"count":0}</script>'
    + '<sym-collection data="APP/items"><ul itemize="items"><template><li>{{title}}</li></template></ul></sym-collection></sym-context>');
  await page.evaluate(() => {
    let collection = document.querySelector('sym-collection');
    collection.filter = 'APP/filter';
    collection.search = 'APP/query';
    collection.searchFields = 'title';
    collection.sort = 'APP/order';
    collection.pubMap = 'APP/count: count';
  });
  await expect(page.locator('li')).toHaveText(['Alpha']);
  await page.evaluate(() => { document.querySelector('sym-collection').filter = null; });
  await expect(page.locator('li')).toHaveText(['Beta', 'Alpha']);
  await page.evaluate(() => { document.querySelector('sym-context').$.query = 'Beta'; });
  await expect(page.locator('li')).toHaveText(['Beta']);
  await expect.poll(() => page.evaluate(() => document.querySelector('sym-context').$.count)).toBe(1);
  expect(await page.evaluate(() => {
    let owner = document.querySelector('sym-collection');
    return { search: owner.getAttribute('search'), searchFields: owner.getAttribute('search-fields'),
      sort: owner.getAttribute('sort'), map: owner.getAttribute('pub-map'), filter: owner.filter };
  })).toEqual({ search: 'APP/query', searchFields: 'title', sort: 'APP/order', map: 'APP/count: count', filter: '' });
});

test('conditional matching properties preserve literal types and behavior changes', async ({ page }) => {
  await mount(page, '<sym-context ctx="APP"><script type="application/json">{"value":false}</script>'
    + '<sym-conditional when="APP/value"><p>Matched</p></sym-conditional></sym-context>');
  await page.evaluate(() => {
    let condition = document.querySelector('sym-conditional');
    condition.is = 'false';
    condition.isType = 'string';
  });
  await expect(page.getByText('Matched')).toBeHidden();
  await page.evaluate(() => { document.querySelector('sym-context').$.value = 'false'; });
  await expect(page.getByText('Matched')).toBeVisible();
  await page.evaluate(() => { document.querySelector('sym-conditional').behavior = 'hide'; });
  await expect(page.getByText('Matched')).toBeHidden();
});

test('request limit properties reflect numbers and removal restores the default limit', async ({ page }) => {
  await page.route('**/limit.json', (route) => route.fulfill({ json: { text: 'x'.repeat(100) } }));
  await page.evaluate(() => {
    let owner = document.createElement('sym-context');
    owner.setAttribute('ctx', 'LIMIT');
    owner.src = '/limit.json';
    owner.requestTimeout = 1000;
    owner.maxBytes = 20;
    owner.innerHTML = '<button bind="onclick: [load]LIMIT">Reload</button>';
    document.body.append(owner);
  });
  await expect.poll(() => page.evaluate(() => document.querySelector('sym-context').$.loadError?.code)).toBe('TOO_LARGE');
  expect(await page.evaluate(() => {
    let owner = document.querySelector('sym-context');
    return { limit: owner.maxBytes, timeout: owner.requestTimeout };
  })).toEqual({ limit: '20', timeout: '1000' });
  await page.evaluate(() => { document.querySelector('sym-context').maxBytes = null; });
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.querySelector('sym-context').$.text)).toBe('x'.repeat(100));
});

test('JSON configuration cannot replace the router fragment output', async ({ page }) => {
  await page.route('**/bad-routes.json', (route) => route.fulfill({ json: {
    routes: { first: { default: true, src: '/first.html' } }, src: '/untrusted.html',
  } }));
  await mount(page, '<sym-router ctx="R" src="/bad-routes.json"></sym-router>');
  await expect.poll(() => page.evaluate(() => document.querySelector('sym-router').$.loadError?.code)).toBe('INVALID_DATA');
  expect(await page.evaluate(() => document.querySelector('sym-router').$.src)).toBe('');
});
