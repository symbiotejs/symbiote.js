import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';

let digest = (code) => 'sha384-' + createHash('sha384').update(code).digest('base64');
let moduleCode = 'import { Symbiote, html } from "/html-app/index.js";'
  + 'window.moduleRuns = (window.moduleRuns || 0) + 1;'
  + 'class LazyPanel extends Symbiote {'
  + 'initCallback() { window.panelMounts = (window.panelMounts || 0) + 1; }'
  + 'destroyCallback() { window.panelCleanups = (window.panelCleanups || 0) + 1; }}'
  + 'LazyPanel.template = html`<p>Module ready</p>`; LazyPanel.reg("lazy-panel");';

test.beforeEach(async ({ page }) => {
  await page.goto('/test/browser/fixtures/html-app-sources.html');
});

async function mount(page, mode, source = '/sections/page.html', timeout) {
  await page.evaluate(({ mode, source, timeout }) => {
    let owner = document.createElement('sym-import');
    if (mode !== null) { owner.scripts = mode; }
    owner.src = source;
    if (timeout) { owner.requestTimeout = timeout; }
    owner.innerHTML = '<p>Fallback</p>';
    window.importLoads = [];
    owner.addEventListener('load', () => window.importLoads.push(window.moduleRuns ?? 0));
    document.body.append(owner);
  }, { mode, source, timeout });
}

async function errorCode(page) {
  return page.evaluate(() => document.querySelector('sym-import').$.loadError?.code ?? null);
}

test('integrity modules load after mounting, cache by URL and clean up section instances', async ({ page }) => {
  await page.route('**/sections/page.html', (route) => route.fulfill({
    contentType: 'text/html', body: '<lazy-panel></lazy-panel>'
      + `<script type="module" src="./panel.js" integrity="${digest(moduleCode)}"></script>`,
  }));
  await page.route('**/sections/panel.js', (route) => route.fulfill({ contentType: 'text/javascript', body: moduleCode }));
  await page.route('**/plain.html', (route) => route.fulfill({ contentType: 'text/html', body: '<p>Plain</p>' }));
  await mount(page, 'integrity');
  await expect(page.getByText('Module ready', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.importLoads)).toEqual([1]);
  await expect(page.locator('sym-import script[src]')).toHaveAttribute('src', /\/sections\/panel\.js$/);
  await expect(page.locator('sym-import script[src]')).toHaveAttribute('crossorigin', 'anonymous');
  await page.evaluate(() => document.querySelector('sym-import').load());
  await expect.poll(() => page.evaluate(() => ({ runs: window.moduleRuns, mounts: window.panelMounts, cleanups: window.panelCleanups })))
    .toEqual({ runs: 1, mounts: 2, cleanups: 1 });
  await page.evaluate(() => { document.querySelector('sym-import').src = '/plain.html'; });
  await expect(page.getByText('Plain', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.panelCleanups)).toBe(2);
});

for (let failure of ['mismatch', 'missing']) {
  test('integrity mode reports script ' + failure + ' without executing it or emitting load', async ({ page }) => {
    let code = 'window.unexpectedExecution = true;';
    await page.route('**/sections/page.html', (route) => route.fulfill({
      contentType: 'text/html', body: '<p>New section</p>'
        + `<script type="module" src="./fail.js" integrity="${digest('different code')}"></script>`,
    }));
    await page.route('**/sections/fail.js', (route) => route.fulfill(failure === 'missing'
      ? { status: 404 } : { contentType: 'text/javascript', body: code }));
    await mount(page, 'integrity');
    await expect.poll(() => errorCode(page)).toBe('SCRIPT_ERROR');
    expect(await page.evaluate(() => ({ executed: !!window.unexpectedExecution, loads: window.importLoads })))
      .toEqual({ executed: false, loads: [] });
    await expect(page.getByText('New section', { exact: true })).toBeVisible();
  });
}

for (let scenario of [
  { name: 'default script blocking', mode: null, html: `<script type="module" src="./panel.js" integrity="${digest(moduleCode)}"></script>` },
  { name: 'unhashed modules', html: '<script type="module" src="./panel.js"></script>' },
  { name: 'unsupported hash metadata', html: '<script type="module" src="./panel.js" integrity="unknown-AAAA"></script>' },
  { name: 'inline modules', html: '<script type="module">window.unexpectedExecution = true;</script>' },
  { name: 'classic scripts', html: `<script src="./panel.js" integrity="${digest(moduleCode)}"></script>` },
  { name: 'event handlers', html: '<img src="missing.png" onerror="window.unexpectedExecution = true">' },
  { name: 'frames', html: '<iframe srcdoc="<p>Frame</p>"></iframe>' },
  { name: 'nested policy escalation', html: '<sym-import scripts="unsafe" src="./nested.html"></sym-import>' },
  { name: 'template policy escalation', html: '<template><sym-import scripts="unsafe" src="./nested.html"></sym-import></template>' },
]) {
  test('checked fragments reject ' + scenario.name + ' before mounting or requesting scripts', async ({ page }) => {
    let requested = false;
    await page.route('**/sections/page.html', (route) => route.fulfill({ contentType: 'text/html', body: scenario.html }));
    await page.route('**/sections/panel.js', (route) => { requested = true; return route.abort(); });
    await mount(page, scenario.mode === null ? null : 'integrity');
    await expect.poll(() => errorCode(page)).toBe('UNSAFE_TEMPLATE');
    expect(requested).toBe(false);
    await expect(page.getByText('Fallback', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => !!window.unexpectedExecution)).toBe(false);
  });
}

test('unsafe mode runs inline, classic and module scripts in order and allows frames and handlers', async ({ page }) => {
  await page.route('**/sections/page.html', (route) => route.fulfill({
    contentType: 'text/html', body: '<script>window.order = ["inline"]; window.literal = "{{literal}}";</script>'
      + '<script src="./classic.js"></script><script type="module">window.order.push("module");</script>'
      + '<iframe title="External frame" src="./frame.html"></iframe>'
      + '<iframe title="Inline frame" srcdoc="<h3>Inline frame</h3>"></iframe>'
      + '<img src="data:image/png,invalid" onerror="window.handlerRan = true">',
  }));
  await page.route('**/sections/classic.js', (route) => route.fulfill({
    contentType: 'text/javascript', body: 'window.order.push("classic"); window.classicRuns = (window.classicRuns || 0) + 1;',
  }));
  await page.route('**/sections/frame.html', (route) => route.fulfill({ contentType: 'text/html', body: '<h3>External frame</h3>' }));
  await mount(page, 'unsafe');
  await expect.poll(() => page.evaluate(() => ({ loads: window.importLoads.length,
    error: document.querySelector('sym-import').$.loadError, order: window.order })))
    .toEqual({ loads: 1, error: null, order: ['inline', 'classic', 'module'] });
  expect(await page.evaluate(() => ({ order: window.order, literal: window.literal, runs: window.classicRuns })))
    .toEqual({ order: ['inline', 'classic', 'module'], literal: '{{literal}}', runs: 1 });
  await expect.poll(() => page.evaluate(() => window.handlerRan)).toBe(true);
  await expect(page.frameLocator('iframe[title="External frame"]').getByRole('heading')).toHaveText('External frame');
  await expect(page.frameLocator('iframe[title="Inline frame"]').getByRole('heading')).toHaveText('Inline frame');
  await page.evaluate(() => document.querySelector('sym-import').load());
  expect(await page.evaluate(() => window.classicRuns)).toBe(2);
});

test('nested imports inherit integrity mode and a narrower child can block scripts', async ({ page }) => {
  let code = 'window.nestedRuns = (window.nestedRuns || 0) + 1;';
  await page.route('**/sections/page.html', (route) => route.fulfill({
    contentType: 'text/html', body: '<sym-import src="./nested/child.html"></sym-import>',
  }));
  await page.route('**/sections/nested/child.html', (route) => route.fulfill({
    contentType: 'text/html', body: `<script type="module" src="./module.js" integrity="${digest(code)}"></script>`,
  }));
  await page.route('**/sections/nested/module.js', (route) => route.fulfill({ contentType: 'text/javascript', body: code }));
  await mount(page, 'integrity');
  await expect.poll(() => page.evaluate(() => window.nestedRuns)).toBe(1);
  await page.route('**/sections/page.html', (route) => route.fulfill({
    contentType: 'text/html', body: '<sym-import src="./nested/child.html" scripts="none"></sym-import>',
  }));
  await page.evaluate(() => document.querySelector('sym-import').load());
  await expect.poll(() => page.evaluate(() => document.querySelector('sym-import sym-import')?.$.loadError?.code)).toBe('UNSAFE_TEMPLATE');
  expect(await page.evaluate(() => window.nestedRuns)).toBe(1);
});

test('source changes stop queued scripts and do not publish stale load events', async ({ page }) => {
  let release;
  let requested = false;
  await page.route('**/sections/page.html', (route) => route.fulfill({
    contentType: 'text/html', body: '<script src="./slow.js"></script><script>window.queuedRan = true;</script>',
  }));
  await page.route('**/sections/slow.js', async (route) => {
    requested = true;
    await new Promise((done) => { release = done; });
    await route.fulfill({ contentType: 'text/javascript', body: 'window.alreadyRequestedFinished = true;' });
  });
  await page.route('**/plain.html', (route) => route.fulfill({ contentType: 'text/html', body: '<p>Latest section</p>' }));
  await mount(page, 'unsafe');
  await expect.poll(() => requested).toBe(true);
  await page.evaluate(() => { document.querySelector('sym-import').src = '/plain.html'; });
  await expect(page.getByText('Latest section', { exact: true })).toBeVisible();
  release();
  await expect.poll(() => page.evaluate(() => window.importLoads.length)).toBe(1);
  expect(await page.evaluate(() => !!window.queuedRan)).toBe(false);
});

test('cross-origin integrity modules use anonymous CORS', async ({ page }) => {
  let code = 'window.crossOriginModuleRan = true;';
  await page.route('**/sections/page.html', (route) => route.fulfill({
    contentType: 'text/html', body: `<script type="module" src="https://scripts.test/module.js" integrity="${digest(code)}"></script>`,
  }));
  await page.route('https://scripts.test/module.js', (route) => route.fulfill({
    contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: code,
  }));
  await mount(page, 'integrity');
  await expect.poll(() => page.evaluate(() => window.crossOriginModuleRan)).toBe(true);
  await expect.poll(() => page.evaluate(() => window.importLoads.length)).toBe(1);
});

test('scripts in instantiated component templates run once per instance and survive re-import', async ({ page }) => {
  await page.route('**/sections/page.html', (route) => route.fulfill({
    contentType: 'text/html', body: '<sym-component reg="script-template-panel"><template>'
      + '<p>Templated script</p><script>window.templateRuns = (window.templateRuns || 0) + 1;</script>'
      + '</template></sym-component><script-template-panel></script-template-panel>',
  }));
  await mount(page, 'unsafe');
  await expect.poll(() => page.evaluate(() => window.importLoads.length)).toBe(1);
  expect(await page.evaluate(() => window.templateRuns)).toBe(1);
  await page.evaluate(() => document.querySelector('sym-import').load());
  expect(await page.evaluate(() => window.templateRuns)).toBe(2);
  expect(await errorCode(page)).toBeNull();
});

test('script timeouts report errors and leave later scripts inactive', async ({ page }) => {
  let release;
  await page.route('**/sections/page.html', (route) => route.fulfill({
    contentType: 'text/html', body: '<script src="./timeout.js"></script><script>window.afterTimeout = true;</script>',
  }));
  await page.route('**/sections/timeout.js', async (route) => {
    await new Promise((done) => { release = done; });
    await route.fulfill({ contentType: 'text/javascript', body: '' });
  });
  await mount(page, 'unsafe', '/sections/page.html', 500);
  await expect.poll(() => !!release).toBe(true);
  await expect.poll(() => errorCode(page)).toBe('TIMEOUT');
  expect(await page.evaluate(() => document.querySelector('sym-import').$.loadError.message)).toBe('Fragment script loading timed out.');
  release();
  expect(await page.evaluate(() => !!window.afterTimeout)).toBe(false);
});

test('unsafe content still obeys the host CSP', async ({ page }) => {
  await page.route('**/script-csp.html', (route) => route.fulfill({
    contentType: 'text/html',
    headers: { 'content-security-policy': "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'" },
    body: '<!doctype html><script type="module" src="/html-app/index.js"></script>'
      + '<sym-import scripts="unsafe" src="/sections/page.html"></sym-import>',
  }));
  await page.route('**/sections/page.html', (route) => route.fulfill({
    contentType: 'text/html', body: '<script>window.cspInlineRan = true;</script><script src="./allowed.js"></script>',
  }));
  await page.route('**/sections/allowed.js', (route) => route.fulfill({
    contentType: 'text/javascript', body: 'window.cspExternalRan = true;',
  }));
  await page.goto('/script-csp.html');
  await expect.poll(() => page.evaluate(() => window.cspExternalRan)).toBe(true);
  expect(await page.evaluate(() => !!window.cspInlineRan)).toBe(false);
});
