import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/test/browser/fixtures/symbiote.html');
  await page.waitForFunction(() => window.__TEST_READY === true);
});

for (let syntax of ['plain HTML', 'html helper']) {
  test(`${syntax}: comma sources initialize in order and publish independently`, async ({ page }) => {
    await page.evaluate(async (syntax) => {
      let { default: Symbiote, html, PubSub } = await import('/core/Symbiote.js');
      PubSub.registerCtx({ value: 'Remote' }, 'REMOTE');
      class SourcePanel extends Symbiote {
        init$ = { message: 'Local' };
      }
      SourcePanel.template = syntax === 'plain HTML'
        ? '<span data-forward bind="textContent: message, REMOTE/value"></span>'
          + '<span data-reverse bind="textContent: REMOTE/value , message"></span>'
        : html`<span data-forward ${{textContent: 'message, REMOTE/value'}}></span>
          <span data-reverse ${{textContent: 'REMOTE/value , message'}}></span>`;
      SourcePanel.reg('source-panel');
      document.querySelector('#mount').append(document.createElement('source-panel'));
    }, syntax);
    let forward = page.locator('source-panel [data-forward]');
    let reverse = page.locator('source-panel [data-reverse]');
    await expect(forward).toHaveText('Remote');
    await expect(reverse).toHaveText('Local');
    await page.evaluate(() => { document.querySelector('source-panel').$.message = 'Local update'; });
    await expect(forward).toHaveText('Local update');
    await expect(reverse).toHaveText('Local update');
    await page.evaluate(async () => {
      let { PubSub } = await import('/core/Symbiote.js');
      PubSub.getCtx('REMOTE').pub('value', 'Remote update');
    });
    await expect(forward).toHaveText('Remote update');
    await expect(reverse).toHaveText('Remote update');
  });
}

test('a late named source joins the binding without disabling earlier sources', async ({ page }) => {
  await page.evaluate(async () => {
    let { default: Symbiote, html } = await import('/core/Symbiote.js');
    class SourcePanel extends Symbiote {
      init$ = { message: 'Local' };
    }
    SourcePanel.template = html`<output ${{textContent: 'LATE/value, message'}}></output>`;
    SourcePanel.reg('source-panel');
    document.querySelector('#mount').append(document.createElement('source-panel'));
  });
  let output = page.locator('source-panel output');
  await expect(output).toHaveText('Local');
  await page.evaluate(async () => {
    let { PubSub } = await import('/core/Symbiote.js');
    PubSub.registerCtx({ value: 'Arrived later' }, 'LATE');
  });
  await expect(output).toHaveText('Arrived later');
  await page.evaluate(() => { document.querySelector('source-panel').$.message = 'Local update'; });
  await expect(output).toHaveText('Local update');
});

test('attribute sources apply their own boolean casts on every publication', async ({ page }) => {
  await page.evaluate(async () => {
    let { default: Symbiote, html } = await import('/core/Symbiote.js');
    class SourcePanel extends Symbiote {
      init$ = { enabled: true, pending: 'Loading' };
    }
    SourcePanel.template = html`<button ${{'@disabled': '!enabled, !!pending'}}>Submit</button>`;
    SourcePanel.reg('source-panel');
    document.querySelector('#mount').append(document.createElement('source-panel'));
  });
  let button = page.locator('source-panel button');
  await expect(button).toBeDisabled();
  await page.evaluate(() => { document.querySelector('source-panel').$.enabled = true; });
  await expect(button).toBeEnabled();
  await page.evaluate(() => { document.querySelector('source-panel').$.pending = 'Still loading'; });
  await expect(button).toBeDisabled();
  await page.evaluate(() => { document.querySelector('source-panel').$.pending = ''; });
  await expect(button).toBeEnabled();
  await page.evaluate(() => { document.querySelector('source-panel').$.enabled = false; });
  await expect(button).toBeDisabled();
});

test('object sources merge into child state without replaying other sources or publishing back', async ({ page }) => {
  let result = await page.evaluate(async () => {
    let { default: Symbiote, html } = await import('/core/Symbiote.js');
    class SourceCard extends Symbiote {
      init$ = { name: '', role: 'Default', theme: 'light' };
    }
    SourceCard.template = html`<output ${{textContent: 'role'}}></output>`;
    SourceCard.reg('source-card');
    class SourcePanel extends Symbiote {
      init$ = {
        profile: { name: 'Alex', role: 'Reader', options: { first: true } },
        preferences: { theme: 'dark', role: 'Editor' },
      };
    }
    SourcePanel.template = html`<source-card ${{$: 'profile, preferences'}}></source-card>`;
    SourcePanel.reg('source-panel');
    let panel = document.createElement('source-panel');
    document.querySelector('#mount').append(panel);
    let card = panel.querySelector('source-card');
    let state = card.$;
    let snapshot = () => ({ name: state.name, role: state.role, theme: state.theme, options: state.options });
    let initial = snapshot();
    panel.$.profile = { role: 'Author', options: { second: true }, extra: 42 };
    let profileUpdate = snapshot();
    panel.$.preferences = { theme: 'light' };
    let preferencesUpdate = snapshot();
    card.$.role = 'Child edit';
    return {
      initial, profileUpdate, preferencesUpdate,
      sameProxy: state === card.$, extra: state.extra,
      profile: panel.$.profile, preferences: panel.$.preferences,
    };
  });
  expect(result).toEqual({
    initial: { name: 'Alex', role: 'Editor', theme: 'dark', options: { first: true } },
    profileUpdate: { name: 'Alex', role: 'Author', theme: 'dark', options: { second: true } },
    preferencesUpdate: { name: 'Alex', role: 'Author', theme: 'light', options: { second: true } },
    sameProxy: true, extra: 42,
    profile: { role: 'Author', options: { second: true }, extra: 42 },
    preferences: { theme: 'light' },
  });
  await expect(page.locator('source-card output')).toHaveText('Child edit');
});

test('destroying one owner releases every source while another owner keeps receiving updates', async ({ page }) => {
  await page.evaluate(async () => {
    let { default: Symbiote, html, PubSub } = await import('/core/Symbiote.js');
    PubSub.registerCtx({ value: 'First' }, 'FIRST');
    PubSub.registerCtx({ value: 'Second' }, 'SECOND');
    class SourcePanel extends Symbiote {
      destroyCallback() { this.wasDestroyed = true; }
    }
    SourcePanel.template = html`<output ${{textContent: 'FIRST/value, SECOND/value'}}></output>`;
    SourcePanel.reg('source-panel');
    let removed = document.createElement('source-panel');
    let live = document.createElement('source-panel');
    document.querySelector('#mount').append(removed, live);
    window.removedTarget = removed.querySelector('output');
    window.removedOwner = removed;
    removed.readyToDestroy = true;
    removed.remove();
  });
  await expect.poll(() => page.evaluate(() => window.removedOwner.wasDestroyed)).toBe(true);
  for (let name of ['FIRST', 'SECOND']) {
    await page.evaluate(async (name) => {
      let { PubSub } = await import('/core/Symbiote.js');
      PubSub.getCtx(name).pub('value', name + ' update');
    }, name);
    await expect(page.locator('source-panel output')).toHaveText(name + ' update');
    expect(await page.evaluate(() => window.removedTarget.textContent)).toBe('Second');
  }
});
