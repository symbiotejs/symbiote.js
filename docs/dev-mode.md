# Dev Mode

Symbiote reports common mistakes as numbered warnings (`W1`, `W2`, ...) and errors (`E15`). Codes are stable: a code is never reused for a different problem.

## Two switches

Dev mode and readable messages are separate:

- `Symbiote.devMode = true` turns on the dev-only checks and prints every code with its raw arguments, e.g. `[Symbiote W11] my-tag titel title`.
- `import '@symbiotejs/symbiote/core/devMessages.js'` adds readable messages with a link to the matching section below, and turns `devMode` on.

```js
// development: readable messages and all checks
import '@symbiotejs/symbiote/core/devMessages.js';

// or: all checks, short codes only
Symbiote.devMode = true;
```

Without either, only codes that indicate a broken app are printed, as one short line each. The message text lives in `devMessages.js`, so production bundles carry numeric codes only.

## What is printed

- Always, also in production: [W4](#w4), [W5](#w5), [W8](#w8), [W9](#w9), [W13](#w13), [E15](#e15), [W16](#w16).
- In dev mode or with `devMessages.js`: [W1](#w1), [W3](#w3), [W14](#w14), [W17](#w17), [W18](#w18), [W19](#w19).
- Checked only in dev mode: [W2](#w2), [W6](#w6), [W7](#w7), [W10](#w10), [W11](#w11), [W12](#w12), [W20](#w20), [W21](#w21), [W22](#w22), [W23](#w23), [W24](#w24).

Each message is printed once per page load. A repeat is a message with the same code for the same component (or context) and key. In the browser, component warnings end with the element itself, so it can be inspected from the console.

## Loading messages in development only

A side-effect import is never removed by tree-shaking. Remove it from production builds, or load it conditionally with your bundler's dev flag:

```js
if (import.meta.env.DEV) {
  await import('@symbiotejs/symbiote/core/devMessages.js');
}
```

## Listening to messages

`Symbiote.onDevMessage(listener)` receives every reported message, including repeats and codes the console mutes. Console output is not affected. It returns an unsubscribe function.

Each message is `{ type, code, id, args, source }`: `type` is `'warn'` or `'error'`, `id` is the printed code (`'W11'`), `source` is the component or owner when known.

Fail a test on any warning:
```js
let messages = [];
let unsubscribe = Symbiote.onDevMessage((message) => messages.push(message));

// render and interact

unsubscribe();
assert.deepEqual(messages.map((message) => message.id), []);
```

Highlight the components that warn:
```js
Symbiote.onDevMessage(({ source }) => {
  source?.style?.setProperty('outline', '2px dashed red');
});
```

A listener that throws is logged with `console.error` and does not interrupt rendering.

## Codes

### W1

PubSub cannot read, publish, subscribe to, or delete a property: it is not declared in the context. Also reported when a computed (`+`) property has no function to compute with, or is published with a value that is not a function.

Fix: declare the property in `init$` or in the `PubSub.registerCtx()` schema, and check its spelling. See [PubSub](./pubsub.md).

### W2

A published value changed its type, e.g. from `string` to `number`. Changes from or to `null` are allowed.

Fix: keep one type per property; use `null` for "no value". See [PubSub](./pubsub.md).

### W3

`PubSub.registerCtx()` was called with a name that is already registered. The existing context is returned and the new schema is ignored.

Fix: use `PubSub.getCtx()` to reach an existing context, or delete it first. See [Context](./context.md).

### W4

`PubSub.getCtx()` did not find a context with this name. The message lists the registered names.

Fix: register the context before it is read, and check the name. Pass `false` as the second argument when a missing context is expected. See [Context](./context.md).

### W5

The template selector in `use-template` (or the itemize item template) matched no `<template>`. The component (or list) falls back to its default template.

Fix: check the selector and make sure the template is in the document before the component connects. See [Templates](./templates.md).

### W6

A component declares `*` (shared) properties but has no `ctx` attribute and no `--ctx` CSS variable, so nothing is shared.

Fix: set `ctx="name"` or `--ctx`. See [Context](./context.md) and [Common mistakes](./common-mistakes.md).

### W7

Two components declare different defaults for the same shared property in the same context. The first registered default is used, so the result depends on registration order (DOM order, lazy loading, routing). Defaults are compared with the first registered default, not the current value; equal `[]` or `{}` literals count as the same.

Fix: declare the same default everywhere, or declare it in one component only. See [Context](./context.md).

### W8

A tag name is already registered with a different class. The second registration is skipped.

Fix: use unique tag names. This also happens when two copies of a component module (or of Symbiote) are loaded. See [Get started](./get-started.md).

### W9

A CSS custom property used as CSS data could not be parsed. Values must be a JSON number or a quoted string: `--layout: 'stack'`, not `--layout: stack`.

Fix: quote string values and check that the property is defined. See [CSS data](./css-data.md).

### W10

A CSS data binding in an `ssrMode` or `isoMode` component. Computed styles are not available during SSR, so the init value is used on the server.

Fix: make the `cssInit$` value a sensible server-side default. See [CSS data](./css-data.md).

### W11

A template binding key is not declared in `init$`, as a class property, or as a method. It was initialized with `null`; this is usually a typo. The message lists the known keys.

Fix: declare the key or correct its spelling. See [Properties](./properties.md).

### W12

A text-node binding (`{{prop}}`) in an `ssrMode` or `isoMode` component. It renders on the server but has no hydration marker, so it will not update on the client.

Fix: use `${{textContent: 'prop'}}` for text that must stay reactive. See [SSR](./ssr.md).

### W13

AppRouter could not resolve or load a route: no route matched and no default or error route is configured, a route is unknown, or a lazy route failed to load.

Fix: add the route, or a route with `default: true` or `error: true`. See [Routing](./routing.md).

### W14

`history.pushState()` failed in `AppRouter.reflect()`, e.g. in a sandboxed frame or on `file://`. The page title is updated, the URL is not.

Fix: serve the app over HTTP(S). See [Routing](./routing.md).

### E15

An `html` template interpolated `null` or `undefined`, usually from `${this.prop}`. Templates are context-free: they are created once per class, not per instance.

Fix: use binding descriptors, e.g. `${{textContent: 'prop'}}`. See [Templates](./templates.md).

### W16

Itemize received data that is neither an array nor an object.

Fix: publish an array or an object to the list property. See [List rendering](./list-rendering.md).

### W17

A WebMCP tool's `when()` callback threw. The tool is not registered until `when()` returns a truthy value.

Fix: correct the `when()` callback; the error is included in the message. See [WebMCP](./webmcp.md).

### W18

The browser's native `registerTool()` rejected a WebMCP tool, at once or through its promise. The tool stays in the Symbiote registry but is not exposed natively.

Fix: check the error in the message, e.g. an invalid name, a name already used by another script, or an invalid input schema. See [WebMCP](./webmcp.md).

### W19

A function given as `title`, `description`, `inputSchema` or `outputSchema` of a `ToolDescriptor`, or as `componentDescription`, threw or rejected. The tool is registered without that value: with a generic description, an empty input schema, or no title, output schema or component text.

Fix: correct the function; the error is included in the message. See [WebMCP](./webmcp.md#explicit-tool-descriptors).

### W20

A WebMCP tool name has characters or a length that browsers reject. Names can have 1 to 128 ASCII letters, digits, `_`, `-` and `.`. The tool works through `executeWebMCPTool()` but is not exposed natively.

Fix: change the `name` of the descriptor, the `toolname` attribute, or the state key the name is made from. See [WebMCP](./webmcp.md).

### W21

Two tools ask for the same name, and the later one got a number, such as `save_in_user-form-2`. The number depends on the order of registration, so an agent cannot tell which component it belongs to.

Fix: set an `id` on the component, which is then used instead of the number, or give the tools different names. See [Automatic Tools](./webmcp.md#automatic-tools).

### W22

A WebMCP tool has no description of its own: a `ToolDescriptor` without `description`, or a control with neither `tooldescription` nor a label. An agent can only guess from the name.

Fix: describe what the action does. See [Action metadata](./webmcp.md#action-metadata).

### W23

A control in `mcpToolMode` got no tool, because its handler is generated by the framework and the control has no label, `tooldescription` or `toolname`. In the browser, the message ends with the control itself.

Fix: add a label, which also helps screen readers, or a `tooldescription`. Ignore the message if agents do not need the action. See [Action metadata](./webmcp.md#action-metadata).

### W24

The page has more than 50 WebMCP tools. The message names the component or context with the most tools. The limit is Symbiote's own advice, not a browser rule: agents read the whole list before they choose, so long lists cost more and lead to wrong choices.

Fix: hide tools that do not apply now with `when()`, turn off `mcpToolMode` where agents do not need it, or replace similar tools with one that has an input. See [List tools](./webmcp.md#list-tools).

---

Next: [TypeScript →](./typescript.md)
