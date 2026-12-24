import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';

const DATA = 'Use {{secret}}';
let rendered;

test.beforeAll(() => {
  rendered = execFileSync(process.execPath, [
    '--input-type=module',
    '-e',
    `import { SSR } from './node/SSR.js';
    await SSR.init();
    await import('./test/browser/helpers/token-components.js');
    process.stdout.write(await SSR.processHtml('<token-data></token-data><token-shadow></token-shadow>'));
    SSR.destroy();`,
  ], {
    encoding: 'utf8',
  });
});

for (let mode of [
  'client rendering',
  'hydration',
]) {
  test(`braces in bound data are not read as text tokens: ${mode}`, async ({
    page,
  }) => {
    let markup = mode === 'hydration' ? rendered : '<token-data></token-data><token-shadow></token-shadow>';
    await page.route('**/tokens.html', (route) => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html><body>${markup}`
        + '<script type="module" src="/test/browser/helpers/token-components.js"></script></body></html>',
    }));
    await page.goto('/tokens.html');
    await expect(page.locator('token-shadow')).toHaveJSProperty('connectedOnce', true);
    for (let selector of [
      'b',
      'i',
      'div u',
    ]) {
      await expect(page.locator(`token-data ${selector}`)).toHaveText(DATA);
    }
    await expect(page.locator('token-data s')).toHaveText('S3');
    expect(await page.locator('token-shadow').evaluate((el) => el.shadowRoot.textContent)).toBe(DATA);

    await page.locator('token-data').evaluate((el) => {
      el.$.text = 'Next {{secret}}';
    });
    await expect(page.locator('token-data b')).toHaveText('Next {{secret}}');
  });
}
