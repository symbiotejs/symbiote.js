import { test, expect } from '@playwright/test';

async function open(page) {
  await page.goto('/test/browser/fixtures/webmcp-invocation.html');
  await expect(page.locator('#pay')).toBeVisible();
}

function call(page, key) {
  return page.evaluate(async (key) => {
    let { getActiveWebMCPTools, executeWebMCPTool } = await import('/core/webmcp.js');
    let tool = getActiveWebMCPTools().find((tool) => tool.key === `auto:${key}`);
    let result = await executeWebMCPTool(tool.name);
    return {
      isError: !!result.isError,
      text: result.content[0].text,
    };
  }, key);
}

function state(page, key) {
  return page.locator('webmcp-invocation').evaluate((owner, key) => owner.$[key], key);
}

test('click tools follow the current state of their control', async ({ page }) => {
  await open(page);
  expect(await call(page, 'pay')).toEqual({
    isError: false,
    text: 'Response status - ok: 1\nDetails: {"paid":1,"*theme":"dark"}',
  });
  for (let block of [
    () => page.locator('#pay').evaluate((el) => { el.disabled = true; }),
    () => page.locator('#payment').evaluate((el) => { el.disabled = true; }),
    () => page.locator('#payment').evaluate((el) => { el.inert = true; }),
    () => page.locator('#pay').evaluate((el) => { el.ariaDisabled = 'true'; }),
  ]) {
    await block();
    let refused = await call(page, 'pay');
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain('cannot run: the control is');
    await page.locator('#payment').evaluate((el) => {
      el.disabled = false;
      el.inert = false;
      el.firstElementChild.disabled = false;
      el.firstElementChild.ariaDisabled = null;
    });
  }
  expect(await state(page, 'paid')).toBe(1);
  expect((await call(page, 'pay')).isError).toBe(false);
});

test('submit tools apply form constraints before calling the handler', async ({ page }) => {
  await open(page);
  let refused = await call(page, 'save');
  expect(refused.isError).toBe(true);
  expect(refused.text).toMatch(/the form has invalid fields: Email \(.+\), Plan \(.+\)\.$/);
  expect(await state(page, 'saved')).toBe('');

  await page.locator('[name=email]').fill('user@example.com');
  await page.locator('[name=plan]').first().check();
  expect(await call(page, 'save')).toEqual({
    isError: false,
    text: 'Response status - ok: {"prevented":true}\nDetails: {"paid":0,"*theme":"dark"}',
  });
  expect(await state(page, 'saved')).toBe('user@example.com');

  await page.locator('#save').evaluate((el) => { el.disabled = true; });
  expect((await call(page, 'save')).text).toContain('the submit button is disabled');
  await page.locator('#save').evaluate((el) => { el.disabled = false; });

  await page.locator('[name=email]').fill('');
  expect((await call(page, 'save')).isError).toBe(true);
  await page.locator('form').evaluate((el) => { el.noValidate = true; });
  expect((await call(page, 'save')).isError).toBe(false);
  expect(await state(page, 'saved')).toBe('');
});
