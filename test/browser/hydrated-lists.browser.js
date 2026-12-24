import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';

let rendered;

test.beforeAll(() => {
  rendered = execFileSync(process.execPath, [
    '--input-type=module',
    '-e',
    `import { SSR } from './node/SSR.js';
    await SSR.init();
    await import('./test/browser/helpers/list-components.js');
    process.stdout.write(await SSR.processHtml('<hydrated-list></hydrated-list><hydrated-list></hydrated-list>'));
    SSR.destroy();`,
  ], {
    encoding: 'utf8',
  });
});

test('every server-rendered list keeps its own item handlers next to a browser-only list', async ({
  page,
}) => {
  await page.route('**/lists.html', (route) => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><html><body><browser-list></browser-list>${rendered}`
      + '<script type="module" src="/test/browser/helpers/list-components.js"></script></body></html>',
  }));
  await page.goto('/lists.html');
  await expect(page.locator('browser-list b')).toHaveText('Browser');

  let lists = page.locator('hydrated-list');
  await expect(lists).toHaveCount(2);
  for (let list of await lists.all()) {
    await expect(list).toHaveJSProperty('connectedOnce', true);
    await expect(list.locator('li')).toHaveText([
      'One',
      'Two',
    ]);
    await list.locator('li').first().click();
    await list.locator('li').last().click();
    await expect(list.locator('output')).toHaveText('2');
  }
});
