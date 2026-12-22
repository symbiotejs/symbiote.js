# Symbiote HTML-app foundation

**Write the application in HTML, including the interactions.**

A form adds a task. Its checkbox marks it complete. A filtered list updates immediately, and Save keeps your edits for the next visit. HTML-app lets you describe that whole workflow with HTML tags, attributes and JSON, without writing component classes or event handlers.

Symbiote supplies the reactive state and Runtime Agnostic Templates (RAT). Your markup declares the data, connects controls to it, and composes reusable views. The same data can drive several parts of the page, so an edit in one place updates its bound views. Record actions, filtering, navigation and local saving are available declaratively; JSON endpoints and trusted HTML fragments can supply external data and content.

**Create your own components in HTML, too.** Declare a custom tag with `sym-component reg="..."`, supply a template and JSON defaults, then reuse it like any other HTML element. Each instance gets its own state and can use declarative bindings and actions. Templates can be inline or referenced with `use-template`; no JavaScript class is needed. See [reusable component declarations](#reusable-component-declarations).

**Compose applications from portable HTML chunks.** Split screens into [imported sections](#html-fragments), nest reusable components, and combine them with inline or referenced templates. Bind a chunk to caller-provided data or let its nested components own their state. You can reuse the same markup across views and rearrange the application without rewriting its bindings or adding glue scripts.

**Combine Markdown and interactive UI in compact AI output.** In a host with HTML-app loaded and a Markdown renderer that preserves [embedded HTML](https://spec.commonmark.org/0.31.2/#raw-html), prose and interactive components can share one document. An AI agent can generate explanations, HTML chunks and JSON data together, reusing built-in actions instead of writing event handlers and state-management code. For workflows covered by those actions, this can reduce generated code and output token consumption.

Start on a static HTTP server with one external module script. Keep native HTML controls and your choice of CSS. When needed, opt into WebMCP to make the declared UI actions discoverable and callable by agents. The application stays readable HTML that people and coding agents can inspect and revise.

Try the [compact Todo](./examples/todo-ref.html), explore the [interactive feature guide](./examples/full-app.html), or read [HTML-app and htmx](../docs/html-app-vs-htmx.md) to choose an approach for your application.

## Load the foundation

The optional entry registers `sym-component`, `sym-context`, `sym-collection`, `sym-conditional`, `sym-import` and `sym-router`. It works alongside ordinary Symbiote components and leaves the core entry independent. Serve the package's ES modules over HTTP and load the entry:

```html
<script type="module" src="/vendor/symbiote/html-app/index.js"></script>

<sym-context ctx="APP">
  <script type="application/json">
    {
      "title": "Contacts",
      "contact": {"name": "Alex", "role": "Editor"}
    }
  </script>
  <h1>{{title}}</h1>
  <sym-context bind="$: APP/contact" pub-to="APP/contact"
    use-template="#contact-template"></sym-context>
</sym-context>

<template id="contact-template">
  <h2>{{name}}</h2>
  <p>{{role}}</p>
</template>
```

For a bundler or an existing module, import `@symbiotejs/symbiote/html-app`. No application build step is required for directly served modules.

### WebMCP

Load the dedicated entry to enable automatic UI tools:

```html
<script type="module" src="/vendor/symbiote/html-app/webmcp/index.js"></script>
```

For a bundler or an existing module:

```js
import '@symbiotejs/symbiote/html-app/webmcp';
```

For a CDN module bundle:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@symbiotejs/symbiote/html-app/webmcp/+esm"></script>
```

This entry loads WebMCP and enables automatic tools for foundation components before they register, including generated items and imported fragments. It re-exports the HTML-app components and the [WebMCP APIs](../docs/webmcp.md), so a module can import components, discovery and invocation from the same entry. Activation uses static module dependencies and works through bundlers or CDN wrappers without inspecting script tags. Ordinary Symbiote components keep their existing `mcpToolMode` setting. The standard `html-app` entry leaves WebMCP unloaded; the full example uses the WebMCP entry, while the compact Todo uses the standard entry.

Automatic tools cover click, submit, change, and input operations. Incidental events such as mouseup and focus retain normal UI behavior without creating tools. Set `toolname` and `tooldescription` on an operation's control to provide a useful public name and description. Generated handlers without a description, label, or authored tool name are skipped. Descriptions include the event, control label, existing element ID, and component context. Rows of a list share one tool per action; its `item` input takes the record `id` or the Itemize key. See [list tools](../docs/webmcp.md#list-tools).

For an existing `UI/note` property:

```html
<label>Note
  <input id="note-editor" toolname="edit_note" tooldescription="Edit the current note."
    bind="value: UI/note; oninput: [pub-to]UI/note">
</label>
```

Calling `executeWebMCPTool('edit_note', { value: 'New note' })` inserts the text and invokes the declared publication handler. Change tools also support checkbox/radio `checked` booleans and select values. See [data insertion](../docs/webmcp.md#data-insertion) for schemas and control support.

Forms with native declarative WebMCP support own their submission tools; Symbiote avoids registering the same submission twice. `toolparamdescription` and `toolautosubmit` retain their native meanings. Without native support, annotated forms that require user review do not receive an immediate-submit fallback. See [native forms](../docs/webmcp.md#native-forms) for discovery and fallback behavior. WebMCP's dictionary and binding implementation remain optional imports.

## Examples

- [todo-ref.html](./examples/todo-ref.html): a compact, unstyled Todo with creation, editing, completion and removal.
- [full-app.html](./examples/full-app.html): a styled feature guide. Its navigation loads external sections, each with a short explanation and a working demonstration of state, actions, collections, templates, conditions, imports, requests, storage or routing. Styling uses the local [page.css](./examples/assets/css/page.css) stylesheet; application behavior remains HTML and JSON.

Serve the examples with a static HTTP server. The guide loads its shared `APP` context from [app.json](./examples/assets/data/app.json) through a reactive `src` attribute binding. The context stays mounted while feature sections change. Its controls mount after the JSON defaults arrive; Collections includes JSON source loading, editing, local saving and restoring in one view. Reload JSON replaces the current list; Restore saved tasks returns to the last browser save. Saved browser data takes precedence over the JSON defaults. Feature sections and the nested import fragment live in `examples/assets/html/`; sample JSON lives in `examples/assets/data/`.

Use Send tasks in JSON requests with an HTTP endpoint that accepts the configured method and JSON document. Collections saves in the browser and does not require a write endpoint.

## State and templates

### Binding component configuration and status

HTML-app configuration can be bound through normal element properties:

```html
<sym-context ctx="APP" bind="src: jsonUrl; sync: saveUrl"></sym-context>
<sym-import bind="src: ROUTER/src"></sym-import>
<sym-collection bind="data: collectionRef; search: searchRef"></sym-collection>
<sym-conditional bind="when: conditionRef"><p>Visible content</p></sym-conditional>
```

Properties reflect the corresponding HTML attributes, so setting `element.src` or using `bind="src: url"` follows the same loading lifecycle as changing `src="..."`. Attribute changes are visible through the property getter too. Assigning `null` or `undefined` removes the attribute; an absent attribute reads as an empty string. Values are reflected as strings; request limits also accept numbers.

| Component | Configuration properties |
| --- | --- |
| All HTML-app components | `pubMap` (`pub-map`) |
| `sym-context`, `sym-router` | `src`, `sync`, `syncMethod`, `syncKeys`, `storageKey`, `storageKeys`, `requestTimeout`, `maxBytes` |
| `sym-import` | `src`, `scripts`, `requestTimeout`, `maxBytes` |
| `sym-collection` | `data`, `filter`, `search`, `searchFields`, `sort` |
| `sym-conditional` | `when`, `is`, `isType`, `behavior` |

Multiword properties reflect kebab-case attributes, such as `syncMethod` → `sync-method` and `searchFields` → `search-fields`. Collection and conditional reference properties still contain context references: `data="APP/tasks"` selects the authoritative array, while `when="APP/visible"` subscribes to that field. Component declarations and context names remain configured with `reg`, `use-template` and `ctx` attributes.

Request and storage status is available without a computed-property prefix: for example, `APP/loading`, `APP/loadErrorMessage`, `APP/storageDirty`, or local `loading` inside an import. Router outputs are `ROUTER/src` and `ROUTER/params`. Collections already expose ordinary `items`, `count`, `totalCount` and `empty` outputs. These values stay reactive.

Existing `@src` attribute bindings and `+loading`, `+src`, `+params` and other prefixed outputs remain supported. Application data with the same name as a status field takes precedence over its plain alias; use the prefixed field to read framework status in that case. Status aliases are excluded from synchronization, storage and data revision tracking. Router `src` and `params` outputs are read-only and reserved, so source data cannot replace the validated navigation outputs. The router element's `src` property loads its route configuration; its context's `ROUTER/src` output contains the selected HTML fragment URL.

- Put one strict JSON object in a direct `<script type="application/json">` child of an owner. Each instance parses its own defaults before its children bind. Referenced templates and Itemize templates can also provide defaults; incoming item data takes precedence. Nested owners read their own data scripts.
- Declare a child property before addressing it with `bind="$.property: APP/value"`. Use `bind="$: APP/object"` to merge and register a whole object instead.
- `sym-component` owns local state and processes authored HTML. It supports native `use-template` lookup and Itemize. Native generated item scopes also use the foundation base class.
- `sym-context` without `ctx` owns local state. With `ctx="APP"`, its local data and `APP/property` refer to the same native PubSub context. Named contexts need unique owners; an existing store is never overwritten.
- `bind="$: APP/contact"` uses native shallow merging: supplied fields update, missing fields are registered, and omitted fields remain. It does not replace the local state proxy or publish changes back automatically.
- Optional `pub-to="APP/contact"` publishes a fresh data object after an owned field changes. Incoming merges do not echo. The target must already exist in another context. Use native bindings for incoming state and explicit outgoing publication for edits.
- `process-inner-html="false"` disables an owner's inner binding parsing. An enclosing template can still bind through this explicitly non-parsing layout, without a second parsing pass. Other nested foundation elements own and process their contents. The default is `true`.
- Removal releases subscriptions and owned named contexts after the native destruction delay. A move retains state; reconnecting a destroyed instance restores its authored markup and latest data.
- JSON keys are data-only local properties. Context prefixes and prototype-related keys are rejected. Only trusted templates and binding declarations belong in authored HTML.

See Symbiote's [templates](../docs/templates.md), [context](../docs/context.md), [state](../docs/properties.md) and [lists](../docs/list-rendering.md) references for the underlying APIs.

## Declarative actions

Use action descriptors on native event bindings. Ordinary named handlers and ToolDescriptor bindings keep their native behavior.

```html
<sym-context ctx="UI">
  <script type="application/json">
    {
      "open": false,
      "note": "",
      "section": "home"
    }
  </script>
  <button type="button" bind="onclick: [toggle]UI/open">Toggle</button>
  <button type="button" value="settings" bind="onclick: [set]UI/section">Settings</button>
  <label>Note
    <input bind="value: UI/note; oninput: [pub-to-200]UI/note">
  </label>
</sym-context>
```

- `[toggle]REF` requires an existing boolean. `[set]REF` publishes the control's native value; `action-data="APP/value"` instead reads typed data through a native context reference. Literal button values `true` and `false` are converted when the target is boolean.
- `[pub-to]REF` reads text inputs and single selects as strings, checkboxes as booleans, checked radios as their string value, multiple selects as string arrays, and number/range inputs as finite numbers. An empty numeric input publishes null. Text such as `0012` stays text.
- An optional millisecond suffix, such as `[pub-to-200]`, debounces publication. Values are captured during input handling. Composition remains a draft until completion; incoming target updates, rebinds, removal and item reuse cancel stale publications.
- References use native local, named, shared and pop-up contexts. Targets must exist and be writable data properties. Non-null target types must match the supplied data. Invalid descriptors and incompatible values fail explicitly; there is no expression evaluation or action-chain syntax.
- Native disabled fieldsets, read-only controls and inert content block actions. A binding uses its own control, including when an inner icon receives the click.
- A configured form action validates the form and flushes pending field publications before reading data. A submit button can supply `action-data` or its native value. Only configured form actions prevent navigation; ordinary form submission and named handlers retain their behavior.
- Framework-generated handler keys are reserved implementation details. Optional WebMCP uses the native event discovery path; enable automatic discovery with the [entry script opt-in](#webmcp) or native JavaScript API.

## Publish several properties

```html
<sym-component pub-map="APP/section: section; APP/heading: heading">
  <script type="application/json">
    {
      "section": "settings",
      "heading": "Settings"
    }
  </script>
</sym-component>
```

Declare the destination fields in their owning context first. `pub-map` publishes local data, including initialization and computed sources, through native context resolution. It coalesces synchronous source changes into one microtask, skips unchanged values, and releases subscriptions when remapped or disconnected. Its writes remain sequential; it is not a transaction across contexts.

## Collections and immutable record actions

[Open the basic Todo](./examples/todo-ref.html) through your HTTP server. Its external module script loads the foundation; application behavior is entirely in HTML attributes and JSON.

`sym-collection data="APP/tasks"` owns a derived view of an existing array. Records must be JSON objects with unique nonempty string `id` values. IDs remain stable; Itemize metadata stays outside application records and DOM attributes.

```html
<sym-collection data="APP/tasks" filter="APP/filter"
  search="APP/query" search-fields="title,notes" sort="APP/sort"
  pub-map="APP/shown: count; APP/total: totalCount">
  <ul itemize="items">
    <template>
      <li>
        <label><input type="checkbox" bind="checked: done; onchange: [item-pub]done">Done</label>
        <label>Title<input required bind="value: title; oninput: [item-pub]title"></label>
        <button type="button" bind="onclick: [item-remove]">Delete</button>
      </li>
    </template>
  </ul>
  <p bind="hidden: !empty">No matching records.</p>
</sym-collection>
```

- Declare the referenced properties in an owning context. `data` is a writable array reference, not a URL. The derived view properties are `items`, `count`, `totalCount` and `empty`.
- Optional `filter` references a record of scalar field/value pairs, matched with typed AND equality. Optional `search` references a string and requires comma-separated `search-fields`. Optional `sort` references `{"field":"title","direction":"asc"}` or `desc`. Filtering, search and sorting never replace the source array.
- Render `items` with native Itemize and an authored template or registered foundation item component. Keyed reconciliation preserves each record's element and focus. No item controls, wrappers or styles are imposed.
- `[append]REF` and `[prepend]REF` clone the record referenced by `action-data` and insert it at the end or beginning of the source array, generating a missing ID. A form applies native validation and flushes pending field publications first. Optional `action-reset="APP/draft"` restores that property's initial JSON default only after success (inline defaults take precedence over source defaults); invalid or failed operations retain the draft. Filtering and sorting still determine the displayed order.

```html
<sym-context bind="$: APP/draft" pub-to="APP/draft">
  <form action-data="APP/draft" action-reset="APP/draft"
    bind="onsubmit: [prepend]APP/tasks">
    <input required bind="value: title; oninput: [pub-to-200]title">
    <button type="submit">Add first</button>
  </form>
</sym-context>
```

- `[item-pub]FIELD` publishes the control's typed value to an existing field of the current source record. `[item-toggle]FIELD` toggles a boolean. `[item-remove]` removes the record. Fields are local record keys; IDs cannot be edited. Invalid native controls keep their draft without publishing or announcing errors on every keystroke.
- `[item-pub-200]FIELD` supports the same debounce and composition handling as `[pub-to-200]`. Source changes, retargeting, disposal and item reuse cancel stale work.
- `[patch-matching]REF` requires explicit `action-match` and `action-data` record references. An empty match patches every record. `[remove-matching]REF` requires a nonempty `action-match`; an empty match cannot clear the array. Matching uses typed AND equality, without expressions.
- Updates validate before publishing one fresh array and preserve untouched records and fields. JSON-only values, immutable IDs and compatible field types are enforced. The collection releases source subscriptions on removal and rebinds when its reference attributes change.

## Reusable component declarations

Register an autonomous custom element from a direct template or a native `use-template` reference:

```html
<sym-component reg="status-note">
  <template>
    <script type="application/json">{"message":"Ready"}</script>
    <p>{{message}}</p>
  </template>
</sym-component>

<status-note></status-note>

<template id="task-item">
  <label><input type="checkbox" bind="checked: done; onchange: [item-pub]done">Done</label>
  <label>Title<input required bind="value: title; oninput: [item-pub]title"></label>
  <button type="button" bind="onclick: [item-remove]">Delete</button>
</template>
<sym-component reg="task-item" use-template="#task-item"></sym-component>
```

- A declaration stays hidden and does not render an instance or process its template actions. Registration upgrades existing instances too. Declarations in a rendered template are registered before Itemize consumes that template.
- Each instance has its own native context and JSON defaults. Instance JSON, incoming data and native `use-template` overrides retain precedence over declaration defaults.
- Template lookup checks the containing root before the document. A declaration's `use-template` takes precedence over a direct template. Names are validated by the Custom Elements registry. Identical declarations are idempotent; conflicting declarations or unrelated registered tags fail explicitly. Definitions are static for the page lifetime.
- Use `item-tag="task-item"` on an Itemize container to use the registered item. Generated items can instead reuse an extracted template directly: `<ul itemize="items" use-template="#task-item"></ul>`. A registered `item-tag` supplies its own template.

## Conditional content

```html
<sym-conditional when="APP/showDetails" is="true">
  <label>Notes<textarea bind="value: APP/notes; oninput: [pub-to]APP/notes"></textarea></label>
</sym-conditional>
<sym-conditional when="APP/section" is="settings" behavior="dom-add">
  <settings-panel></settings-panel>
</sym-conditional>
```

- `when` references a declared native data property, including computed sources. Without `is`, matching uses truthiness. With `is`, matching is strict: `true` and `false` become booleans; other literals remain strings. Use `is-type="string"` to match the literal strings `true` or `false`.
- `behavior="show"` (the default) shows content when matched. `hide` hides it when matched. Both keep the same mounted content and unpublished control drafts.
- `dom-add` mounts when matched; `dom-remove` removes when matched. Both dispose inactive content immediately, including its actions, pending edits, subscriptions and owned contexts. A later mount creates fresh content from the authored template.
- Inactive content is hidden and inert. Local bindings retain the conditional owner's context. Nested components keep their own contexts. Attribute changes rebind the condition without retaining old subscriptions.
- Native `use-template` and `process-inner-html="false"` remain available. No expression evaluation, additional styling or action-chain syntax is introduced.

## Declarative routing

`sym-router` configures the existing [AppRouter](../docs/routing.md) from HTML. [The full app](./examples/full-app.html) loads feature sections through reusable templates and imports, while keeping shared contexts mounted without application JavaScript.

```html
<sym-router ctx="ROUTER">
  <script type="application/json">
    {
      "routes": {
        "tasks": {
          "title": "Tasks",
          "src": "./views/tasks.html",
          "default": true
        },
        "settings": {
          "title": "Settings",
          "src": "./views/settings.html"
        },
        "notFound": {
          "title": "Page not found",
          "src": "./views/not-found.html",
          "error": true
        }
      }
    }
  </script>
  <h1>{{title}}</h1>
  <nav aria-label="Pages">
    <a href="?tasks" bind="onclick: [navigate]ROUTER">Tasks</a>
    <a href="?settings" bind="onclick: [navigate]ROUTER">Settings</a>
  </nav>
  <sym-import bind="src: ROUTER/src"></sym-import>
</sym-router>
```

- Supply a nonempty `routes` object through inline JSON, native `use-template` defaults, incoming `$` bindings, or `src="./routes.json"` returning `{"routes": {...}}`. With `src` alone, routing waits for validated data and preserves the requested URL; inherited `loading`, `loadError` and `[load]ROUTER` provide status and retry. Use the native `title`, `default`, `error` and optional `pattern` fields. Titles and optional fragment `src` values are strings, flags are booleans, and each route may include JSON metadata. Executable `load` functions and module URLs are not part of this HTML API; compose `sym-import` explicitly instead.
- The required `ctx` name exposes native `route`, `options` and `title` state, including to components outside the router. The `src` output reads the selected route's declared `src` from the validated active map, independently of URL options. Bind it to one import's `src` to replace views; supply a source for the error route too. Without a declared source, `src` is an empty string and the importer retains its current content. Existing conditionals and extracted templates also work; the router adds no renderer. Reassign `routes` to replace configuration; nested object mutation does not notify.
- The `params` output provides scalar option fields with public data keys for safe native `$` object binding, such as `<sym-context bind="$: ROUTER/params">`. It excludes context paths, binding prefixes, runtime keys and non-scalar metadata. Declare local defaults for optional parameters; consume values through text bindings or conditions. Native `options` remains available for inspection, while fragment URLs come from `src`.
- Without patterns, AppRouter uses URLs such as `?settings`. For path routing, give every route an absolute pattern such as `/tasks/:id`; native matching populates `options`. Path mode requires your server to serve the app entry for those URLs. Use at most one default and one distinct error route.
- `[navigate]ROUTER` on a native button or select uses its string `value` as the route name. Optional `action-data="APP/parameters"` supplies a record of scalar URL options, including path parameters. A native form can validate and flush pending controls before navigating. Option objects are not mutated.
- Explicitly bound anchors retain useful `href` values. Plain internal clicks delegate URL matching and navigation to AppRouter; modifier clicks, new targets, downloads, external destinations, unknown routes and fragment links retain browser behavior. Query links to another document also keep normal navigation. Back/Forward uses the native popstate listener. Navigation actions await native guards/loaders, including through optional WebMCP.
- AppRouter is one application router. A second active `sym-router`, or an already configured independent native router, is rejected. Disconnecting releases its context listener, popstate handler and native map. A move reconnects the same owner; destruction releases its named context. Initialization does not enable WebMCP globally.
- URL options are input data. Keep template/import URLs and binding declarations authored rather than deriving them from unvalidated options. Native guards remain available to JavaScript integrations; no declarative guard language is added.

## JSON sources and explicit synchronization

[The full app](./examples/full-app.html) demonstrates explicit JSON synchronization. Its endpoint accepts a tasks document such as `{"tasks":[]}`. Authorization and persistence belong to the host application.

```html
<sym-context ctx="APP" src="/api/document" sync="/api/document" sync-keys="title">
  <script type="application/json">{"title":""}</script>
  <form bind="onsubmit: [sync]APP">
    <label>Title
      <input required bind="value: title; oninput: [pub-to-200]title">
    </label>
    <button type="submit" bind="disabled: APP/busy">Save</button>
  </form>
  <button type="button" bind="onclick: [load]APP; disabled: APP/busy">Reload</button>
  <p role="alert" bind="textContent: APP/syncErrorMessage"></p>
</sym-context>
```

- `src` automatically loads a JSON object with GET. `[load]APP` refreshes the named provider explicitly. Named references can bind before fetched fields arrive; use named references for source-only properties because pop-up lookup requires a declared ancestor field.
- Inline JSON initializes defaults. Fetched values merge through native `$` and override unchanged defaults; omitted fields remain. Incoming object-binding keys, published edits and pending debounced edits stay authoritative. A successful `load` event reports `applied` and `retained` field names in its detail.
- A provider can load its entire initial state through `src`. For `action-reset`, the first validated source value supplies a property's default when no inline default exists. Mount controls that require those fields after the data arrives, as in the feature guide.
- A `[load]APP` control with `action-overwrite` explicitly replaces prior edited or restored fields with JSON source values. Incoming bound fields and edits made after the request starts remain protected. It does not change the browser save; fetch or validation failures leave the current data intact.
- `sync` alone never writes. `[sync]APP` clones the provider's public JSON data and sends PUT. `sync-method="POST"` or `PATCH` selects an existing endpoint contract. A 204 response or valid JSON acknowledges the submitted snapshot; response data is not merged into newer local edits.
- `sync-keys` selects comma-separated public fields. Omit it to save JSON fields supplied by defaults, fetched data, incoming merges or authored edits. Prefer an explicit selection when UI state shares the provider. Handler functions, descriptors, computed values and request metadata are excluded; invalid selected data fails before a request is sent.
- Save through a native form to validate controls and flush pending publications before the snapshot. Concurrent saves share the pending request; newer edits require another explicit save. Starting the other operation while loading or saving reports `BUSY`. Writes are never retried automatically.
- Request state exposes these status fields: `loading`, `saving`, `busy`, `dirty`, `revision` and `savedRevision`. Revisions track selected data changes; dirty state includes pending local edits. Only a successful write acknowledges a submitted revision. A late acknowledgment leaves newer edits dirty.
- `loadError` and `syncError` are separate structured errors with `operation`, `code`, `message` and nullable HTTP `status`. Their `loadErrorMessage` and `syncErrorMessage` counterparts are text bindings. Successful operations emit `load` or `sync`; failures emit `error`. Cancellation does not report a request failure.
- URL changes and disconnection abort active requests and ignore stale results. Useful data and drafts survive failures. Aborting a write stops client acknowledgment; it cannot undo a request already received by the server.
- URLs must use HTTP(S) without embedded credentials. Requests use same-origin credentials, normal browser CORS and no redirects. The default timeout is 15 seconds and maximum request/response size is 1 MiB; set positive integer `request-timeout` (milliseconds) and `max-bytes` limits when needed. Loading and saving are suppressed during SSR.
- Source and saved data follow the JSON-only field contract. Reserved keys, handler replacements and incompatible known value types are rejected. The endpoint remains responsible for authorization, application validation, persistence and CSRF protection.

## HTML fragments

[The full app](./examples/full-app.html) imports every feature section on navigation. Its HTML imports section also loads a [nested fragment](./examples/assets/html/guide.html), whose control publishes back to the surrounding preferences context. It also restores selected browser data independently of the API.

```html
<sym-import src="./examples/assets/html/guide.html">
  <p>Loading guide...</p>
</sym-import>
```

- `sym-import` fetches an authored HTML fragment and replaces its content through native Symbiote bindings. It adds no presentation styles. Local bindings share the import owner's context; nested components own their contexts normally. Incoming `$`, outgoing `pub-map`, context providers, declarations and Itemize work inside imported content.
- Local `loading`, `loadError` and `loadErrorMessage` provide the same status shape as JSON loading. A successful `load` event includes the resolved `url`; failure emits `error`. Bind these events on the import element from its parent owner. Each load clears its previous error. Changing `src` or disconnecting aborts old requests; canceled results do not publish or emit errors.
- Request or template-validation failure retains the previous fragment and drafts. Successful replacement immediately disposes only the old fragment's actions, pending publications, references, subscriptions and named contexts. Outer bindings stay connected. `process-inner-html="false"` leaves the fragment's ordinary markup unprocessed while nested owners still initialize.
- Relative HTML URL attributes, source sets and nested JSON/import URLs resolve against the containing fragment URL. Fragment-only links such as `#panel` keep targeting the composed document, and so do query-only link and form targets such as `?settings`, so router links work inside imported views. CSS `url()` values retain normal browser behavior; use absolute URLs in imported inline styles. Cycles fail explicitly, and nesting stops at 16 fragments.
- The shared Fetch limits, same-origin credentials, CORS and redirect rules apply. Responses must use `text/html`; imports do not run during SSR.
- Import only trusted application templates. By default, executable scripts, native `on*` attributes, executable URL schemes, embedded frames/plugins and document metadata are rejected, including inside templates. Inert `application/json` scripts are supported. HTTP(S) URL attributes are accepted; `href` also accepts `mailto:` and `tel:`. Declarative bindings and custom elements are active application behavior: these checks are not a sanitizer for arbitrary third-party HTML. Use a reviewed sanitization path for untrusted content instead.

### Section scripts and trusted embeds

Choose script handling on the import element; no application-level script loader is needed:

| `scripts` mode | Fragment handling |
| --- | --- |
| `none` | The default for a top-level import. Keeps the existing HTML checks and accepts only inert JSON scripts. |
| `integrity` | Also accepts external `type="module"` scripts with valid SRI hashes. Other HTML checks remain enabled. |
| `unsafe` | Bypasses the fragment-content checks. Allows inline and external scripts, event attributes, frames, embeds, metadata and executable URLs as authored. Use only for fully trusted application content. |

For integrity-checked modules, the host declares:

```html
<sym-import bind="src: RP/import" scripts="integrity"></sym-import>
```

The fetched section can contain:

```html
<h2>Test</h2>
<test-section></test-section>
<script
  type="module"
  src="../js/test.js"
  integrity="sha384-REPLACE_WITH_THE_GENERATED_BASE64_DIGEST"
  crossorigin="anonymous"></script>
```

Generate the digest from the approved local file, then prefix the output with `sha384-`:

```sh
openssl dgst -sha384 -binary ./js/test.js | openssl base64 -A
```

Supported algorithms are `sha256`, `sha384` and `sha512`, with complete base64 digests; multiple hashes are space-separated. Integrity mode requires static module declarations: no inline body or `bind` attribute. It supplies anonymous CORS when omitted and rejects credentialed CORS. Cross-origin servers must allow CORS. The browser verifies the downloaded entry module against the digest; module dependencies need their own integrity metadata or a bundled entry. A hash verifies bytes, not whether code is trustworthy. If an attacker controls both the chunk and its hashes, SRI alone does not establish approval. See [Subresource Integrity](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Subresource_Integrity).

For trusted environments that need unrestricted fragment markup:

```html
<sym-import bind="src: RP/import" scripts="unsafe"></sym-import>
```

This disables Symbiote's fragment-content checks, not browser CSP, CORS, origin isolation or native SRI attributes. HTML fetching still requires HTTP(S), `text/html`, request limits and cycle/depth checks. The `scripts` property reflects the attribute, and changing it reloads the current source. Nested imports inherit the containing fragment's mode unless they explicitly select a narrower one. A checked fragment cannot enable `unsafe` in a descendant, including through a template.

Executable HTML scripts are made inert until the fragment is mounted, then activated in DOM order. External scripts are awaited through their native load/error events; SRI, CORS or network failures report `SCRIPT_ERROR`, and script waits use `request-timeout`. Inline modules retain native asynchronous evaluation because they do not emit a load event. The import's successful `load` event follows this activation sequence; it does not wait for arbitrary asynchronous work or frame loads. Script bodies are not evaluated through `eval` or `Function`.

Modules retain browser caching by URL; classic scripts run again on each insertion. Put per-instance setup and cleanup in component lifecycle callbacks rather than module top-level code. Scripts in templates instantiate during the import's initial rendering; dormant templates remain inert. Relative external script and frame URLs follow the fragment URL. Inline code retains the browser's document-relative URL behavior.

Fetch or validation failures retain the previous fragment. Script loading failures occur after mounting, so the new fragment remains with an error and no successful `load` event; execution is not rolled back. Navigation or removal stops queued activations and stale load events, but removing a script cannot reliably cancel code already handed to the browser. Script globals, listeners and timers require application-owned cleanup. No imported scripts run during SSR.

## Optional browser persistence

Opt in with both a storage key and an explicit comma-separated field list. Nothing is written automatically, and backend `sync` never falls back to browser storage.

```html
<sym-context ctx="APP" storage-key="document-draft" storage-keys="title">
  <script type="application/json">{"title":"Untitled"}</script>
  <form bind="onsubmit: [persist]APP">
    <label>Title
      <input bind="value: title; oninput: [pub-to-200]title">
    </label>
    <button type="submit">Save in this browser</button>
  </form>
  <button type="button" bind="onclick: [restore]APP">Restore browser data</button>
  <p role="alert" bind="textContent: storageErrorMessage"></p>
  <sym-conditional when="APP/storageConflict">
    <p>Another tab changed the saved data. Choose which version to keep.</p>
    <button type="button" bind="onclick: [restore]APP">Use saved data</button>
    <button type="button" action-overwrite bind="onclick: [persist]APP">Keep this draft</button>
  </sym-conditional>
</sym-context>
```

- On first connection, selected stored fields restore before `src` starts. Incoming `$` fields and edits or pending drafts win over stored fields; accepted stored fields win over fetched defaults; fetched data wins over inline defaults. A move or reconnection keeps the current draft and checks for intervening storage changes.
- `[persist]APP` writes only `storage-keys`. Use a native form to validate and flush debounced controls first; pending selected edits outside that form cause `PENDING_DRAFT` rather than saving an older value. Local persistence never clears backend dirty state or acknowledges `savedRevision`.
- `[restore]APP` explicitly accepts the selected stored fields, discarding their unbound drafts and canceling their pending publications. Incoming bound fields and unselected data remain. A missing entry retains current data. Restoring does not claim backend synchronization.
- `storageFound` reports whether the last successful restore found a browser entry or a save created one. A missing entry reports false and leaves current data intact.
- `storageDirty` tracks selected changes since local persistence/restoration, including pending edits. `storageConflict` reports a changed storage entry without automatically replacing or merging data. `storageError` has `operation`, `code`, `message` and null `status`; `storageErrorMessage` is its text form. Successful operations emit `persist` or `restore`, and failures emit `error`.
- Normal persistence refuses changed or invalid entries. An explicit persist control with the boolean `action-overwrite` attribute replaces that entry deliberately. Other tabs receive conflicts through the native [storage event](https://developer.mozilla.org/en-US/docs/Web/API/Window/storage_event). A [Web Lock](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) serializes participating writers, while an atomic IndexedDB revision check rejects stale localStorage snapshots. Selected data stays in localStorage; IndexedDB holds only revision identifiers. Use the persistence API for writes so both stores stay coordinated.
- Persistence requires Web Locks in a secure context, such as HTTPS or loopback HTTP, and available IndexedDB revision coordination. Missing Web Locks reports `LOCK_UNAVAILABLE`; unavailable revision coordination reports `STORAGE_UNAVAILABLE`. No unsafe write fallback is selected. Blocked access, quota failures and invalid or incompatible envelopes leave current data intact. Reconfiguration, Restore and disconnection cancel queued writes.
- A normal restore accepts the saved envelope without writing it. If a raw storage entry is changed independently, or a page closes between reserving a revision and writing its envelope, saving may report a conflict until you review the data and explicitly overwrite it. A failed localStorage write releases its reservation before another save can proceed.
- The version-1 envelope contains `version`, a unique `revision`, `keys` and `data`. The property set must match `storage-keys` exactly, with compatible known field types. Invalid JSON, unsafe keys and incompatible versions fail visibly; there is no automatic migration. `max-bytes` also bounds storage envelopes, using the same 1 MiB default as requests.
- Storage is scoped to the browser origin and is accessible to that origin's scripts. Choose distinct application keys and select only appropriate non-secret data. This is optional local persistence, not backup, a database, or cross-device synchronization. Storage access is suppressed during SSR.

## Server rendering and hydration

Use the native [SSR API](../docs/ssr.md) after initializing its DOM environment, then import the foundation. Inline JSON contexts, native templates and collections can render without browser requests. Put referenced templates before their consumers in the server input. Server rendering preserves authored action descriptors for client attachment; it does not invoke actions or read browser storage. JSON sources, HTML imports and routing start in the browser. Supply their initial data in the server markup when needed.

For templated owners and collections, select the native `ssrMode` flag on the client through a binding, for example `bind="ssrMode: APP/hydrate"` with `"hydrate": true` in the context's inline JSON. The server ignores this flag while rendering. Prefer explicit `textContent` bindings to text tokens for nodes that must react after hydration. Reuse the same templates and initial records on both sides; hydration retains the existing nodes and attaches item actions.

Each rendering request must release its context owners before tearing down the DOM environment:

```js
import { SSR } from '@symbiotejs/symbiote/node';

await SSR.init();
let { BaseClass } = await import('@symbiotejs/symbiote/html-app');
let html;
try {
  html = await SSR.processHtml(markup, {
    nonce: responseNonce,
  });
} finally {
  let owners = [...document.querySelectorAll('*')].filter((element) => element instanceof BaseClass);
  document.body.replaceChildren();
  for (let owner of owners.reverse()) {
    owner.destroy();
  }
  SSR.destroy();
}
```

Use the native SSR lifecycle serially within a process; it owns global DOM state. Remote-data SSR, independently nested routers and arbitrary fragment hydration are outside this contract. `sym-import` renders its authored fallback on the server and fetches its content in the browser.

## CSP and template trust

The foundation does not evaluate expressions or require inline executable scripts. Serve modules from origins allowed by `script-src` and data/fragments from origins allowed by `connect-src`. Inline `application/json` is inert data. A strict policy can omit both `unsafe-eval` and `unsafe-inline`; server-rendered styles need the native SSR nonce option. The styled example loads a static local stylesheet; allow its origin in `style-src`.

Imported HTML is trusted application code, including its bindings, custom elements and actions. The default script policy rejects executable scripts, native event attributes and executable URLs; the explicit [script modes](#section-scripts-and-trusted-embeds) can permit more. These checks do not sanitize arbitrary third-party content. Render untrusted text through `textContent`. Keep the [core security contract](../docs/security.md), including Trusted Types, when integrating with a host. Script activation remains subject to the host's CSP and Trusted Types policy.
