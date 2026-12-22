# WebMCP

Symbiote.js can expose the current browser UI state as native WebMCP tools.

## Activation

WebMCP is optional. Import the extension before WebMCP-enabled components render:

```js
import Symbiote, { html } from '@symbiotejs/symbiote';
import '@symbiotejs/symbiote/webmcp';
```

The operation dictionary and WebMCP binding processors load with this extension. The core entry does not import them; its generic extension hooks also handle component and context lifecycle notifications.

For [HTML-app](../html-app/README.md#webmcp), import `@symbiotejs/symbiote/html-app/webmcp` to load the foundation with automatic tools enabled. This entry re-exports both the HTML-app components and WebMCP APIs. It enables tools for foundation components before registration and works with direct modules, bundlers and CDN bundles.

## Automatic Tools

Enable `mcpToolMode` globally or per component to generate tools from bound event handlers:

```js
Symbiote.mcpToolMode = true;

class WebmcpCounter extends Symbiote {
  count = 0;

  incrementCount() {
    this.$.count++;
    return this.$.count;
  }
}

WebmcpCounter.template = html`
  <h2>{{count}}</h2>
  <button ${{onclick: 'incrementCount'}}>Increment</button>
`;

WebmcpCounter.reg('webmcp-counter');
```

Automatic discovery uses an operation dictionary:

| Binding | Operation |
| --- | --- |
| `onclick` | Activate a control |
| `onsubmit` | Submit a form |
| `onchange` | Commit a control value or selection |
| `oninput` | Insert data into a control |

Mouseup, pointer movement, hover, focus, blur, scroll, and individual keyboard events do not create automatic tools. These events continue to work as ordinary UI bindings. Use an explicit `ToolDescriptor` for additional authored operations.

The generated tool name keeps the handler key and custom element tag:

```text
incrementCount_in_webmcp-counter
```

If this name is taken by another instance of the component, the element `id` is added, then a number: `save_in_user-form_billing`, `save_in_user-form-2`. The description includes the `id` in any case.

### List tools

Rows of an `itemize` list share one tool per action. The `item` input selects the row by its `_KEY_`, or by its index when there is no key:

```js
executeWebMCPTool('selectItem_in_list-item', { item: 'alpha' });
```

- The input schema lists the current items in page order. `item` can be omitted when the tool has a single row.
- Popup bindings such as `^removeItem` belong to the ancestor component that owns the handler: `removeItem_in_task-list_task-item`.
- Components inside a row are selected with the item of that row. Nested lists use a path, such as `alpha/1`.
- Two lists of one component have separate tools. The second one gets the state key of its list in the name, and each description names its list.
- When control labels or `tooldescription` texts differ between rows, they are listed next to the items. Otherwise an agent sees only the keys, so include the row's text in the label, for example `aria-label="Delete Milk"`, when a key says little.
- Rows with different `toolname` values keep separate tools.
- `toolconsequential` and `tooluntrusted` apply when any row has them, `toolreadonly` when all rows do.
- A call for an item that has left the list, or whose row already shows another item, returns an error.

Use stable `_KEY_` values: an index can point to another item after the list changes.

Explicit `ToolDescriptor` values are not merged. A descriptor in the state of a row component creates a tool for every row, such as `inspect_in_list-item_alpha`. For long lists, define it on the list component with an input for the item.

#### Migration from per-row tools

Up to version 3.12.0, each row had its own automatic tools with the item in the name. Move the item to the input:

```js
// Before
executeWebMCPTool('selectItem_in_list-item_alpha');
// After
executeWebMCPTool('selectItem_in_list-item', { item: 'alpha' });
```

In `getActiveWebMCPTools()`, these tools have the `ownerType` `list` and one `ownerId` for the whole list.

### Action metadata

Use the [WebMCP declarative API proposal's](https://github.com/webmachinelearning/webmcp/blob/main/declarative-api-explainer.md#form-attributes) `toolname` and `tooldescription` attributes on an eligible event-bound element:

```html
<button id="details-toggle"
  bind="onclick: toggleDetails"
  toolname="toggle_details"
  tooldescription="Expand or collapse the details panel.">
  Details
</button>
```

The proposal defines these attributes for forms; Symbiote also reads them on other controls for its automatic event tools. HTML attributes do not enable excluded event types. Explicit `ToolDescriptor` names and descriptions remain authoritative.

Description resolution uses `tooldescription`, then the control label, then an authored `toolname`, then an authored handler key. Labels use `aria-labelledby`, `aria-label`, associated labels, button/link text, or `title`; fallback label text is limited to 200 characters. Unlabeled framework-generated handlers are skipped when neither description nor tool name is supplied.

The description includes the event, control tag and label, existing element ID when non-empty, list, and component. For example:

```text
Expand or collapse the details panel.
Event: click. Control: <button> "Details". ID: details-toggle. Component: <details-panel>.
```

Bindings sharing a handler and source component produce one tool. An explicit description takes priority when choosing its binding; metadata and invocation target always come from that same binding. Call `component.syncWebMCPTools()` after changing labels or attributes to refresh descriptions, names, and eligibility. Name collisions are resolved as described in [Automatic Tools](#automatic-tools).

### Titles and hints

These attributes work on the same elements as `toolname`:

- `tooltitle`: a short label that browsers can show to the user
- `toolreadonly`: the action only reads data
- `toolconsequential`: the action has significant or irreversible results, such as a payment
- `tooluntrusted`: the response contains text the application does not control, such as user comments

```html
<button bind="onclick: placeOrder"
  toolname="place_order"
  tooltitle="Place the order"
  toolconsequential>
  Buy
</button>
```

The last three are boolean attributes: their presence means yes, whatever the value. They are Symbiote attributes, not part of the declarative proposal, so [browser-owned forms](#native-forms) ignore them. Hints help an agent decide, for example, when to ask the user; they do not block a call.

### Data insertion

Input tools update the selected DOM control before calling its bound handler, so that handler can publish the new data through normal state bindings:

```js
class QueryEditor extends Symbiote {
  query = '';
  updateQuery(event) {
    this.$.query = event.target.value;
  }
}
QueryEditor.template = html`
  <label>Query
    <input toolname="edit_query" bind="value: query; oninput: updateQuery">
  </label>
`;
QueryEditor.reg('query-editor');
```

After mounting the component, invoke `executeWebMCPTool('edit_query', { value: 'New query' })` or its native WebMCP counterpart.

| Control | Tool input |
| --- | --- |
| Text input or textarea | `{ value: string }` |
| Number or range input | `{ value: string \| number }` |
| Checkbox or radio | `{ checked: boolean }` |
| Single select | `{ value: string }` from enabled options |
| Multiple select | `{ value: string[] }` from enabled options |

`oninput` requires a value. `onchange` also accepts an empty object to invoke the handler against the current control state. Invalid input and unsupported select options are rejected. File inputs and controls without a supported value interface need explicit tools.

### Invocation rules

An automatic tool can do only what a user could do with its control at that moment. The call returns an error with the reason, and the handler does not run, when:

- the control is disabled, including through a parent `fieldset`, or is inside an `inert` or `aria-disabled="true"` element
- the control of an `oninput` or `onchange` tool is read-only
- all submit buttons of the form are disabled
- the form has invalid fields; the error lists them. `novalidate` on the form and `formnovalidate` on the submit button skip this check, as in native submission.

Tools of such controls stay in the list, so they work again as soon as the control becomes available. When several controls share a handler, an available one represents the tool. Explicit `ToolDescriptor` tools are not checked against controls; use `when()` for them.

Handlers receive an `Event` of type `webmcp` with the selected control as `target` and `currentTarget`. `preventDefault()` and the other event methods work. The event is not dispatched, so listeners on other elements do not run.

### Responses

The response contains the value returned by the handler: strings as text, other values as JSON. DOM nodes and functions are omitted. An arrow function without braces returns the value of its expression, so `() => this.$.user = data` sends `data` to the agent.

Component state is not included by default. List the keys that agents may read in `mcpToolState`:

```js
class OrderPanel extends Symbiote {
  static mcpToolMode = true;
  static mcpToolState = ['total', '*currency'];
}
```

```text
Response status - ok
Details: {"total":120,"*currency":"EUR"}
```

`mcpToolState` accepts any state key available through `this.$`, can also be set on an instance, and is inherited, so `Symbiote.mcpToolState` sets the default for all components. `true` returns the whole local state and `false` turns off an inherited setting. Use `true` only when the state holds nothing private.

### Native forms

Annotated forms with both `toolname` and `tooldescription` use the browser's declarative WebMCP implementation when available. Symbiote checks the registration API and the declarative `SubmitEvent.agentInvoked` / `respondWith()` extensions. Registration support alone does not cause forms to be skipped.

Symbiote omits a duplicate automatic submission tool for the form, including an associated submit control bound to the same handler. Independent control actions remain eligible. The browser owns form schemas, `toolparamdescription`, submission responses, and the user-review behavior controlled by `toolautosubmit`.

Without native declarative support, an annotated form can use the bound-handler fallback when `toolautosubmit` is present. Otherwise the fallback submission tool is omitted because it cannot represent the browser's user-review flow. Ordinary UI submission continues to work. Unannotated forms retain normal automatic handler discovery.

Browser-owned forms appear in native WebMCP discovery. `getActiveWebMCPTools()` and `executeWebMCPTool()` cover Symbiote-created tools; they do not mirror browser-owned form tools.

## Explicit Tool Descriptors

Use `ToolDescriptor` for descriptions, input schemas, execution logic, and dynamic visibility:

```js
import { ToolDescriptor } from '@symbiotejs/symbiote/webmcp';

class WebmcpPanel extends Symbiote {
  componentDescription = async () => {
    return 'Visible order editor with selected item state.';
  };

  init$ = {
    canSubmit: false,
    submit_order: new ToolDescriptor({
      description: 'Submit the currently visible order.',
      deps: ['canSubmit'],
      when: () => this.$.canSubmit,
      inputSchema: {
        type: 'object',
        properties: {
          note: { type: 'string' },
        },
      },
      execute: ({ note = '' }) => {
        return this.submitOrder(note);
      },
    }),
  };
}
```

`when()` is not auto-tracked. Add `deps` for every state key that should re-check tool visibility.

If a `ToolDescriptor` does not provide a custom `name`, component-owned tools use:

```text
<stateKey>_in_<custom-element-name>
```

Context-owned descriptors keep the raw state key as the default name.

A descriptor added to, replaced in, or deleted from component state after the first render updates the tools automatically.

Use `registerWebMCPTool()` to add a tool without putting it into state:

```js
import { registerWebMCPTool, unregisterWebMCPTools } from '@symbiotejs/symbiote/webmcp';

registerWebMCPTool(panel, 'export_order', new ToolDescriptor({
  description: 'Export the visible order.',
  execute: () => panel.exportOrder(),
}));
```

Such a tool stays with its owner across updates and DOM moves, and takes priority over a state descriptor with the same key. `unregisterWebMCPTools(owner)` removes it together with the owner's other tools; the next synchronization restores only the tools defined by state and bindings.

### Titles, results and hints

```js
new ToolDescriptor({
  title: 'Order total',
  description: 'Read the total of the visible order.',
  annotations: {
    readOnlyHint: true,
  },
  outputSchema: {
    type: 'object',
    properties: {
      total: { type: 'number' },
    },
    required: ['total'],
  },
  execute: () => ({ total: this.$.total }),
});
```

- `title` and `outputSchema`, like `description` and `inputSchema`, can be functions of the owner.
- Agents may reject a result that does not match `outputSchema`. Symbiote does not check it.
- `annotations` accepts the WebMCP hints: `readOnlyHint`, `consequentialHint`, `untrustedContentHint` and `debugging`.

### Cancellation

`execute(args, owner, event, { signal })` receives an `AbortSignal` that aborts when the agent cancels the call. Pass it to requests, or check it between the steps of a long operation:

```js
new ToolDescriptor({
  description: 'Search the catalog.',
  execute: async ({ query }, owner, event, { signal }) => {
    let response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal });
    return response.json();
  },
});
```

The signal is always present, including when the descriptor runs from a UI event. Cancelling does not undo work that is already done.

## Context Tools

`ToolDescriptor` values inside named or shared `PubSub` contexts are registered once per context:

```js
import { PubSub } from '@symbiotejs/symbiote';
import { ToolDescriptor } from '@symbiotejs/symbiote/webmcp';

PubSub.registerCtx({
  search_docs: new ToolDescriptor({
    description: 'Search the current documentation context.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
      },
      required: ['query'],
    },
    execute: ({ query }) => {
      return searchDocs(query);
    },
  }),
}, 'DOCS');
```

Template bindings to external named contexts can trigger context tool registration without duplicating tools per component.

## Component Context

Use `componentDescription` to give agents extra page-specific context. It can be a string or an async function:

```js
class UserCard extends Symbiote {
  componentDescription = async () => {
    let data = await fetch('/api/current-user-context').then((res) => res.text());
    return data;
  };
}
```

The returned text is appended to each component-owned tool description.

The text is read when the component renders, when it returns to the DOM, and when `syncWebMCPTools()` is called. List tools include the texts of all their rows, without repetitions, and wait until every row has its text. Automatic updates, such as list changes and `deps`, reuse the last text, so a request inside the function is not repeated for them. Call `component.syncWebMCPTools()` when the context changes.

## Browser Registration

Symbiote registers tools with `window.toolManager` when the browser has it, and with `document.modelContext` otherwise. Components and descriptors are the same for both.

`window.toolManager` requires an output schema for every tool:

- automatic tools send the schema of their [response](#responses);
- `ToolDescriptor` tools send their `outputSchema`, or one that accepts any result.

It also needs `type: 'object'` at the root of `inputSchema`, which Symbiote adds when it is missing, and a serializable result, so `undefined` is passed to the browser as `null`.

While an async `componentDescription` is loading, Symbiote asks agents to wait for the tools with `waitForToolsUntil()`, where the browser has it.

Browsers confirm a registration asynchronously. `nativeActive` is `false` until then and stays `false` if the browser rejects the tool, for example because of an invalid or duplicate name. A rejection is reported as [W18](./dev-mode.md#w18), and the next synchronization of the owner tries again.

## Direct Invocation

Applications can discover and invoke tools through public APIs without native browser WebMCP support:

```js
import { getActiveWebMCPTools, executeWebMCPTool } from '@symbiotejs/symbiote/webmcp';

let tools = getActiveWebMCPTools();
let result = await executeWebMCPTool('submit_order_in_webmcp-panel', { note: 'Ready' });
```

Use a currently registered name from discovery. `executeWebMCPTool(name, input = {}, { signal })` invokes the same executor used by native WebMCP, preserving its owner and automatic event-binding context. Synchronous handlers return their result directly; asynchronous handlers return a promise. See [Responses](#responses) for the format of automatic tools.

Thrown errors, rejected promises, refused calls, and unavailable tools return `{ isError: true, content: [{ type: 'text', text: '...' }] }`. Hidden or removed tools cannot be invoked. The optional `signal` is passed to the tool; a call with an already aborted signal is refused. Calls already running are not cancelled when a tool is removed. Rediscover tools after interface changes; names identify current registrations, not permanent instances.

Discovery returns metadata only. `title`, `outputSchema` and `annotations` are present when they are set. `nativeActive` indicates [browser registration](#browser-registration); a value of `false` does not prevent direct invocation.

Direct invocation is an application API and does not provide browser-mediated consent or enforce native `exposedTo` restrictions. An external transport adapter is responsible for authentication, authorization, target selection, input-schema validation, and result serialization. Symbiote supplies no MCP server or transport. Native browser registration options remain unchanged.

## Development Warnings

[Dev mode](./dev-mode.md) reports tools that agents or browsers cannot use well:

- callbacks that failed: [W17](./dev-mode.md#w17) for `when()`, [W19](./dev-mode.md#w19) for the others
- names that browsers reject ([W20](./dev-mode.md#w20)) or that needed a number ([W21](./dev-mode.md#w21))
- tools without a description ([W22](./dev-mode.md#w22)) and controls left without a tool ([W23](./dev-mode.md#w23))
- more than 50 tools on the page ([W24](./dev-mode.md#w24))

## Notes

- This is an experimental release. Names, metadata shape, and browser APIs may change.
- Import `@symbiotejs/symbiote/webmcp` before rendering participating components.
- The original `bind` attribute is preserved in `mcpToolMode` so agent tooling can inspect Symbiote-specific markup context.
- Browser-side tool registration follows component lifecycle: tools register when components render and unregister when components leave the DOM.
- List, `deps` and component state updates are combined into one synchronization per component in the next microtask. `syncWebMCPTools()` runs at once.
- A tool whose name, description, schema and options did not change keeps its registration.
- When rows are added, removed or reused for other items, the list tools are updated once in the next microtask, also after `syncWebMCPTools()` of a row.

---

Next: [Routing →](./routing.md)
