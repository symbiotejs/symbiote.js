import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/test/browser/fixtures/symbiote.html');
  await page.waitForFunction(() => window.__TEST_READY === true);
});

test('same-name shorthand matches explicit property bindings and supports mixed entries', async ({ page }) => {
  await page.evaluate(async () => {
    let { default: Symbiote } = await import('/core/Symbiote.js');
    class ShorthandPanel extends Symbiote {
      init$ = { href: '/first', style: 'color: red;', caption: 'First link' };
    }
    ShorthandPanel.template = '<a data-short bind=" ; href ; style; textContent: caption; ; "></a>'
      + '<a data-explicit bind="href: href; style: style; textContent: caption"></a>';
    ShorthandPanel.reg('shorthand-panel');
    document.querySelector('#mount').append(document.createElement('shorthand-panel'));
  });
  let links = page.locator('shorthand-panel a');
  for (let index of [0, 1]) {
    await expect(links.nth(index)).toHaveAttribute('href', '/first');
    expect(await links.nth(index).evaluate((link) => link.style.cssText)).toBe('color: red;');
    await expect(links.nth(index)).toHaveText('First link');
  }
  await page.evaluate(() => { document.querySelector('shorthand-panel').$.href = '/second'; });
  for (let index of [0, 1]) {
    await expect(links.nth(index)).toHaveAttribute('href', '/second');
    expect(await links.nth(index).evaluate((link) => link.style.color)).toBe('red');
  }
  await page.evaluate(() => {
    document.querySelector('shorthand-panel').$ = { style: 'color: blue;', caption: 'Updated link' };
  });
  for (let index of [0, 1]) {
    await expect(links.nth(index)).toHaveAttribute('href', '/second');
    expect(await links.nth(index).evaluate((link) => link.style.color)).toBe('blue');
    await expect(links.nth(index)).toHaveText('Updated link');
  }
});

test('event shorthand invokes the same-name state handler on its owner', async ({ page }) => {
  await page.evaluate(async () => {
    let { default: Symbiote } = await import('/core/Symbiote.js');
    class ShorthandPanel extends Symbiote {
      init$ = {
        count: 0,
        onclick: () => { this.$.count++; },
      };
    }
    ShorthandPanel.template = '<button bind="onclick; textContent: count"></button>';
    ShorthandPanel.reg('shorthand-panel');
    document.querySelector('#mount').append(document.createElement('shorthand-panel'));
  });
  let button = page.locator('shorthand-panel button');
  await expect(button).toHaveText('0');
  await button.click();
  await expect(button).toHaveText('1');
  await button.click();
  await expect(button).toHaveText('2');
});

test('attribute shorthand retains the exact source key including its prefix', async ({ page }) => {
  await page.evaluate(async () => {
    let { default: Symbiote } = await import('/core/Symbiote.js');
    class ShorthandPanel extends Symbiote {
      init$ = { '@title': '' };
    }
    ShorthandPanel.template = '<span bind="@title">Label</span>';
    ShorthandPanel.reg('shorthand-panel');
    let panel = document.createElement('shorthand-panel');
    panel.setAttribute('title', 'Owner title');
    document.querySelector('#mount').append(panel);
  });
  let span = page.locator('shorthand-panel span');
  await expect(span).toHaveAttribute('title', 'Owner title');
  await page.evaluate(() => { document.querySelector('shorthand-panel').setAttribute('title', 'Updated title'); });
  await expect(span).toHaveAttribute('title', 'Updated title');
});

test('hydration preserves rendered values and attaches shorthand subscriptions', async ({ page }) => {
  await page.evaluate(async () => {
    let { default: Symbiote } = await import('/core/Symbiote.js');
    class ShorthandPanel extends Symbiote {
      ssrMode = true;
      init$ = { href: '/default', textContent: 'Default' };
    }
    ShorthandPanel.template = '<a bind="href; textContent"></a>';
    ShorthandPanel.reg('shorthand-panel');
    let panel = document.createElement('shorthand-panel');
    panel.innerHTML = '<a data-server href="/server" bind="href; textContent">Server link</a>';
    document.querySelector('#mount').append(panel);
  });
  let link = page.locator('shorthand-panel a[data-server]');
  await expect(link).toHaveAttribute('href', '/server');
  await expect(link).toHaveText('Server link');
  await page.evaluate(() => {
    document.querySelector('shorthand-panel').$ = { href: '/updated', textContent: 'Updated link' };
  });
  await expect(link).toHaveAttribute('href', '/updated');
  await expect(link).toHaveText('Updated link');
});
