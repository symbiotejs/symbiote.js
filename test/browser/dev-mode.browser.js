import { test, expect } from '@playwright/test';

test.describe('Dev mode diagnostics', () => {

  test.beforeEach(async ({ page }) => {
    await page.goto('/test/browser/fixtures/component.html');
    await page.waitForFunction(() => window.__TEST_READY === true);
    await page.evaluate(async () => {
      let { default: Symbiote } = await import('/core/Symbiote.js');
      window.__devCodes = [];
      globalThis.__SYMBIOTE_DEV_LOG = (type, code, args, source) => window.__devCodes.push({
        code,
        args,
        source,
      });
      Symbiote.devMode = true;
    });
  });

  test('W7 compares shared defaults with the first default, not the current value', async ({ page }) => {
    let result = await page.evaluate(async () => {
      let { default: Symbiote } = await import('/core/Symbiote.js');
      let tick = () => new Promise((resolve) => setTimeout(resolve));
      let codesOf7 = () => window.__devCodes.filter((entry) => entry.code === 7);

      class W7Grid extends Symbiote {
        init$ = {
          '*items': [],
          '*mode': 'grid',
        };
      }
      W7Grid.reg('w7-grid');
      class W7List extends Symbiote {
        init$ = {
          '*mode': 'list',
        };
      }
      W7List.reg('w7-list');

      let add = (tag) => {
        let el = document.createElement(tag);
        el.setAttribute('ctx', 'w7');
        document.body.appendChild(el);
        return el;
      };

      let first = add('w7-grid');
      add('w7-grid');
      await tick();
      let afterSameDefaults = codesOf7().length;

      first.$['*mode'] = 'list';
      first.$['*items'].push('mutated in place');
      add('w7-grid');
      await tick();
      let afterChangedState = codesOf7().length;

      let conflicting = add('w7-list');
      await tick();

      return {
        afterSameDefaults,
        afterChangedState,
        conflicts: codesOf7().map((entry) => entry.args),
        sourceIsElement: codesOf7()[0]?.source === conflicting,
      };
    });

    expect(result.afterSameDefaults).toBe(0);
    expect(result.afterChangedState).toBe(0);
    expect(result.conflicts).toEqual([
      [
        'w7-list',
        'mode',
      ],
    ]);
    expect(result.sourceIsElement).toBe(true);
  });

  test('W11 resolves shared bindings in their own context and skips attribute bindings', async ({ page }) => {
    let result = await page.evaluate(async () => {
      let { default: Symbiote, html } = await import('/core/Symbiote.js');
      let tick = () => new Promise((resolve) => setTimeout(resolve));

      class W11Probe extends Symbiote {
        init$ = {
          known: 'value',
        };
      }
      W11Probe.template = html`
        <span ${{textContent: '*missingShared'}}></span>
        <span ${{title: '@data-absent'}}></span>
        <span ${{textContent: 'typoKey'}}></span>
      `;
      W11Probe.reg('w11-probe');

      let el = document.createElement('w11-probe');
      el.setAttribute('ctx', 'w11');
      document.body.appendChild(el);
      await tick();

      return {
        hasW1: window.__devCodes.some((entry) => entry.code === 1),
        w11Keys: window.__devCodes.filter((entry) => entry.code === 11).map((entry) => entry.args[1]),
        sourcesAreElement: window.__devCodes.filter((entry) => entry.code === 11).every((entry) => entry.source === el),
      };
    });

    expect(result.hasW1).toBe(false);
    expect(result.w11Keys.sort()).toEqual([
      '*missingShared',
      'typoKey',
    ]);
    expect(result.sourcesAreElement).toBe(true);
  });
});
