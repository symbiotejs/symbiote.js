# HTML-app foundation

HTML-app is an optional Symbiote entry for building interactive applications with HTML and JSON. It provides reactive contexts, reusable components, record actions, HTML imports and routing without application-defined JavaScript for the supported workflows.

A page can load server-rendered HTML, consume JSON APIs and update local views through bindings. Native forms and controls keep their browser behavior, and ordinary Symbiote components can supply custom application logic alongside the declarative elements.

## Get started

Serve an HTML document over HTTP and load the HTML-app entry:

```html
<script
  type="module"
  src="https://cdn.jsdelivr.net/npm/@symbiotejs/symbiote/html-app/+esm"></script>

<sym-context ctx="APP">
  <script type="application/json">
    {"name": "Alex", "showDetails": false}
  </script>
  <label>Name<input bind="value: name; oninput: [pub-to]name"></label>
  <p>Hello, {{name}}.</p>
  <button type="button" bind="onclick: [toggle]showDetails">Toggle details</button>
  <sym-conditional when="APP/showDetails"><p>Details are visible.</p></sym-conditional>
</sym-context>
```

The context declares the data. `value: name` updates the input from state; `oninput: [pub-to]name` publishes user edits back. The text binding reacts to those edits. The button toggles a boolean, and the conditional controls the details' visibility.

The example needs no build step or component class. For an installed package used through a bundler or import map, load the same entry with:

```js
import '@symbiotejs/symbiote/html-app';
```

The core package entry does not register HTML-app elements. See [loading the foundation](../html-app/README.md#load-the-foundation) for directly served modules.

## Building views

HTML-app uses Symbiote's native bindings and Runtime Agnostic Templates (RAT). Templates remain HTML, and bindings name data properties or actions rather than evaluating JavaScript expressions.

| Element | Use |
| --- | --- |
| `sym-context` | Declare local or named JSON state, bind incoming objects and publish changes. |
| `sym-component` | Compose a view or declare a reusable custom element with a template and defaults. |
| `sym-collection` | Filter, search and sort records, then render them with native Itemize. |
| `sym-conditional` | Show, hide, mount or remove content based on state. |
| `sym-import` | Fetch a trusted HTML fragment and initialize its components and bindings. |
| `sym-router` | Declare routes and expose the current route, URL parameters and page title. |

Named contexts connect views across the page. For example, `APP/name` addresses the `name` property in `APP`, while a plain `name` addresses the current owner's local context. Incoming `$` bindings merge data into a child; `pub-to` and `pub-map` publish changes explicitly. See [state and templates](../html-app/README.md#state-and-templates) and [context resolution](./context.md).

### Reusable components

Declare a component once, then instantiate its custom tag:

```html
<sym-component reg="toggle-note">
  <template>
    <script type="application/json">
      {"message": "More details.", "expanded": false}
    </script>
    <button type="button" bind="onclick: [toggle]expanded">Details</button>
    <sym-conditional when="^expanded"><p>{{^message}}</p></sym-conditional>
  </template>
</sym-component>

<toggle-note></toggle-note>
<toggle-note></toggle-note>
```

Each instance has its own state. Opening one note leaves the other unchanged. The `^` prefix resolves properties from the nearest ancestor context that declares them. See [reusable component declarations](../html-app/README.md#reusable-component-declarations) for shared templates and instance defaults.

### Records and forms

Declarative form actions can append a record, flush pending input publications and reset the draft after valid submission. Item actions edit or remove records by stable ID; collection filters, search and sorting derive views from the source array.

Start with the [compact Todo](../html-app/examples/todo-ref.html), then read [actions and forms](../html-app/README.md#declarative-actions) and [collections and record actions](../html-app/README.md#collections-and-immutable-record-actions).

## JSON data and HTML fragments

Set a fixed JSON source URL:

```html
<sym-context ctx="PROFILE" src="/api/profile"></sym-context>
```

Or, if `APP/dataSrcPath` is declared in a surrounding context, bind the URL and load new data when it changes:

```html
<sym-context ctx="PROFILE" bind="src: APP/dataSrcPath"></sym-context>
```

Either form can load a static JSON file or a server-generated JSON object. The `src` binding updates the watched HTML attribute. Fetched fields merge into the context while protecting local edits and incoming bindings. Loading status, errors and explicit reload actions are described in [JSON sources and synchronization](../html-app/README.md#json-sources-and-explicit-synchronization).

Use `sym-import` for HTML responses:

```html
<sym-import src="/profile/view"><p>Loading profile...</p></sym-import>
```

The endpoint can serve a static fragment or generate HTML dynamically. Imported bindings use the import owner's context; nested components can own their state. Keep long-lived shared contexts outside replaceable fragments. Imports accept trusted application templates; render untrusted text through text bindings. By default, executable scripts and embeds are rejected. Opt into `scripts="integrity"` for external modules with SRI, or `scripts="unsafe"` for fully trusted scripts, frames and other markup. See the [HTML fragment contract](../html-app/README.md#html-fragments) and [section script modes](../html-app/README.md#section-scripts-and-trusted-embeds).

## Navigation and saving

`sym-router` configures path or query-string routes in HTML and supports URL parameters, page titles and Back/Forward navigation. Bind `ROUTER/src` to a single `sym-import` to switch views while keeping shared contexts mounted. Ordinary links retain full-page navigation for non-SPA pages. Path routes need the server to serve the application entry at their URLs. See [declarative routing](../html-app/README.md#declarative-routing).

Local edits update browser state. Persistence is explicit: `[persist]APP` and `[restore]APP` use configured browser storage; `[sync]APP` sends selected JSON fields to a configured HTTP endpoint. The backend owns authorization, validation and persistence. Editing fetched data does not write it back to the source URL. See [browser persistence](../html-app/README.md#optional-browser-persistence) and [HTTP synchronization](../html-app/README.md#json-sources-and-explicit-synchronization).

## Optional WebMCP tools

Choose the dedicated entry to expose declared UI actions to agents:

```js
import '@symbiotejs/symbiote/html-app/webmcp';
```

This entry enables tools for foundation components before they register and re-exports the HTML-app components and WebMCP APIs. It works with direct modules, bundlers and CDN bundles. The standard HTML-app entry keeps WebMCP optional. See [HTML-app WebMCP loading](../html-app/README.md#webmcp) and the [WebMCP reference](./webmcp.md).

## Continue

The [feature guide](../html-app/examples/full-app.html) demonstrates state, actions, collections, components, conditions, imports, requests, storage and routing. Its layout uses a local stylesheet, and its interactions are declared in HTML and JSON.

Use the [HTML-app guide](../html-app/README.md) for the full behavior contracts, [HTML-app and htmx](./html-app-vs-htmx.md) to compare their declarative features, and the [SSR guide](../html-app/README.md#server-rendering-and-hydration) when rendering initial content on the server.
