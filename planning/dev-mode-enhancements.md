# Dev mode enhancements

Goal: make `Symbiote.devMode` and `core/devMessages.js` behave as documented, fix incorrect diagnostics, and reduce console noise.

Status: all stages done, stage 6 awaiting review. Follow-ups outside this repo remain. Stages run one at a time; open decisions are asked at the start of the stage they belong to.

## Findings

- `Symbiote.devMode = true` without `devMessages.js` prints nothing: the fallback logger in `core/warn.js` drops every code outside `CRITICAL` (8, 9, 16), including all devMode-gated codes (W2, W6, W7, W10, W11, W12).
- Codes that indicate broken apps are muted in production: E15 (`this` in template), W5 (custom template not found), W4 (context not found), W13 (router: no route matched, route load failed).
- W2 calls `JSON.stringify` on published values inside `PubSub.pub()`. Circular objects or BigInt throw and abort the publish in dev mode only.
- W7 compares shared defaults with `!==`. Per-instance `init$` object/array literals always differ, so every additional instance warns.
- W11 reads `fnCtx.localCtx` after `initPropFallback()` added the key to its real context. `*shared` and `ctx/prop` keys produce a misleading W1 plus W11. `@attr` bindings with an absent attribute produce a false W11.
- W11 and W12 repeat for every instance (an SSR list of 1000 rows prints W12 1000 times).
- `devMessages.js` detects the browser by `!globalThis.process`, which fails when a bundler defines `process`.
- WebMCP failures use raw `console.warn` instead of codes.
- Docs: `PubSub.devMode` does not exist (`dev-mode.md`, `pubsub.md`); the "Guard: always" column and the "short numeric codes" statement are wrong; a side-effect import is not removed by tree-shaking.

## Stages

### Stage 1. Fallback output model (done)

- `core/warn.js`: when `devState.devMode` is on and no `__SYMBIOTE_DEV_LOG` handler is set, print every code with its raw arguments (`[Symbiote W11] my-tag titel ...`), and show the one-time `devMessages.js` hint.
- Add E15, W4, W5, W13 to `CRITICAL`, so production prints a short line for them.
- Update `test/node/warn.test.js` to the new contract.
- Fix the false W4 on WebMCP import: the registry lookup in `core/webmcp.js` now passes `notify = false`.
- E15 fires on any `null`/`undefined` interpolation, so its production text names both causes.

### Stage 2. Diagnostic correctness (done)

- W2: `PubSub` passes raw values; `devMessages.js` formats them with a preview that never throws (circular, BigInt, long values truncated).
- W7 (decision: option 1): `core/sharedDefaultCheck.js` compares each shared default with the first default registered for the same key and context, not with the current value. Primitives by `Object.is`, plain arrays and objects shallowly. Nested literals still differ. Once-per-key reporting is left to stage 3.
- W11: resolves the value through `fnCtx.$` (the binding's own context) and skips `@attr` bindings.
- Fix W1 on every publish to a named context: the WebMCP `contextChanged` hook now checks `owners.has()` before reading.
- Regression tests: `test/node/warn.test.js` (W2, WebMCP lookups), `test/browser/dev-mode.browser.js` (W7, W11).

### Stage 3. Noise control (done)

- Decision: print each message once per page lifetime, in production and in devMode.
- `core/warn.js` filters repeats before dispatching to either handler (fallback logger or `devMessages.js`). Identity: code plus the first two arguments (component tag or context, and key); W1 uses three (context, action, property), W4 one (context).
- Muted codes are not remembered, so production does not grow the set for messages it never prints.
- `devState.printed` is a `Set`; tests reset it with `devState.printed.clear()`.
- Known limit: W2 identifies local contexts as `local`, so the same property name in different components reports once.

### Stage 4. Console ergonomics (done)

- `warnFor(source, code, ...args)` in `core/warn.js` passes the component (or WebMCP owner) to the handler as a separate `source` argument, so print-once identity is unchanged. Both the fallback logger and `devMessages.js` append it to the console call. All component call sites use it; W8 stays on `warnMsg` (class registration, no instance).
- `isBrowserConsole()` replaces the `globalThis.process` check: `document` defined and no `__SYMBIOTE_SSR` (SSR defines `document` and `window`). Evaluated per call; the source is dropped outside a browser.
- WebMCP: W17 (`when()` failed, with tool name and owner) and W18 (native `registerTool()` failed) replace raw `console.warn`.
- Handler contract: `__SYMBIOTE_DEV_LOG(type, code, args, source)`.
- Manual check: clickable element in Chrome, Firefox and Safari consoles.

### Stage 5. Public dev message hook (done)

- Decision: typed wrapper. `Symbiote.onDevMessage(listener)` (also `onDevMessage` in `core/warn.js`) returns an unsubscribe function.
- Listeners receive `{ type, code, id, args, source }` for every reported message, before console muting and print-once filtering; console output is unchanged.
- A throwing listener is logged with `console.error` and does not interrupt the caller.
- `__SYMBIOTE_DEV_LOG` stays the internal channel between `warn.js` and `devMessages.js`.
- Documentation moved to stage 6.

### Stage 6. Documentation (done)

- Decision: message links stay on `main`, not a version tag.
- `docs/dev-mode.md` rewritten: the two switches, what is printed with and without them, print-once, conditional loading for development, `Symbiote.onDevMessage()` with test runner and overlay examples, a section per code (`#w1` ... `#w18`, `#e15`) with cause and fix, and the stable-codes statement.
- `devMessages.js` links point to the code's section in `dev-mode.md`; W9, W14 and E15 texts match the docs.
- Fixed `docs/pubsub.md` (no `PubSub.devMode`), clarified `docs/typescript.md`, linked W6 from `docs/common-mistakes.md`. Other mentions (`README.md`, `css-data.md`, `ssr.md`, `templates.md`, `context.md`, `skills/symbiote/SKILL.md`) are accurate after stage 1.

## Validation

- `npm run types` and `npm run test:unit` for every stage.
- Browser tests covering touched processors (`component`, `itemize`, `ssr`, `iso`, `webmcp`) for stages 2 and 4.
- Manual check of browser console formatting for stage 4.

## Follow-ups outside this repo

- JSDA-Kit: inject `devMessages.js` automatically in dev server mode only.
- rnd-pro.com: update the dev mode page after stage 6.
