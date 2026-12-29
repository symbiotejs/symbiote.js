[![Tests](https://github.com/symbiotejs/symbiote.js/actions/workflows/tests.yml/badge.svg)](https://github.com/symbiotejs/symbiote.js/actions/workflows/tests.yml)
[![npm version](https://img.shields.io/npm/v/@symbiotejs/symbiote)](https://www.npmjs.com/package/@symbiotejs/symbiote)
[![npm downloads](https://img.shields.io/npm/dm/@symbiotejs/symbiote)](https://www.npmjs.com/package/@symbiotejs/symbiote)
![license](https://img.shields.io/badge/license-MIT-green)

# Symbiote.js

<img src="https://rnd-pro.com/svg/symbiote/index.svg" width="200" alt="Symbiote.js">

**UI templates that are just HTML with names in it. Any stack can produce them, and the component brings them to life.**

Symbiote.js is a UI library built on Web Components. It adds reactive state, shared data contexts, lists, routing and server rendering to standard Custom Elements, and has no dependencies.

## Names instead of references

This is the template of a product card:

```js
// src/product-card/template.js
import { html } from '@symbiotejs/symbiote/core/html.js';

export default html`
  <h2 ${{textContent: '@name'}}></h2>
  <data ${{textContent: '@price'}}></data>
  <button ${{onclick: 'addToCart'}}>Add to cart</button>
`;
```

The `html` helper returns a string. Print it in Node.js, and you see plain HTML:

```html
<h2 bind="textContent:@name;"></h2>
<data bind="textContent:@price;"></data>
<button bind="onclick:addToCart;">Add to cart</button>
```

In JSX, `onClick={addToCart}` is a reference to a live function, and a function can't travel inside HTML. Here the handler is a name. A name is text, so it goes wherever the markup goes. We call this Runtime Agnostic Templates, or RAT.

The component gives the names their meaning:

```js
// src/product-card/logic.js
import Symbiote from '@symbiotejs/symbiote';
import template from './template.js';

class ProductCard extends Symbiote {
  isoMode = true;

  addToCart() {
    console.log('Added:', this.$['@name']);
  }
}

ProductCard.template = template;
ProductCard.reg('product-card');
```

`addToCart` is a method of the class, and `@name` is an attribute of the tag:

```html
<product-card name="Mechanical Keyboard" price="129.00"></product-card>
```

Attributes that only the template mentions are read once, at the start. Declare them in the class, for example `init$ = {'@price': ''}`, and the card follows their changes.

## One component, any stack

With `isoMode`, the component first looks at what is already inside its tag. If it finds markup there, it connects to it by the names. If the tag is empty, without even a line break inside, it renders its own template.

So the markup can come from a server that knows nothing about JavaScript. This is a Django template, and PHP or Rails can print the same HTML:

```django
{% for product in products %}
<product-card name="{{ product.name }}" price="{{ product.price }}">
  <h2 bind="textContent: @name">{{ product.name }}</h2>
  <data bind="textContent: @price">{{ product.price }}</data>
  <button bind="onclick: addToCart">Add to cart</button>
</product-card>
{% endfor %}
```

It can also be a part of a React component:

```jsx
export function Catalog({ products }) {
  return products.map((item) => (
    <product-card key={item.name} name={item.name} price={item.price}>
      <h2 bind="textContent: @name">{item.name}</h2>
      <data bind="textContent: @price">{item.price}</data>
      <button bind="onclick: addToCart">Add to cart</button>
    </product-card>
  ));
}
```

The class is the same in both cases. The markup can also differ from the component's own template: change the tags, their order or the text on the button, and the names still connect.

## Try it

Save this as an `.html` file and open it in a browser:

```html
<!DOCTYPE html>
<script type="module">
  import Symbiote, { html } from 'https://esm.run/@symbiotejs/symbiote';

  class ProductCard extends Symbiote {
    isoMode = true;

    addToCart() {
      alert(`Added: ${this.$['@name']}`);
    }
  }

  ProductCard.template = html`
    <h2 ${{textContent: '@name'}}></h2>
    <data ${{textContent: '@price'}}></data>
    <button ${{onclick: 'addToCart'}}>Add to cart</button>
  `;

  ProductCard.reg('product-card');
</script>

<!-- Rendered in the browser, from the template of the component -->
<product-card name="Mechanical Keyboard" price="129.00"></product-card>

<!-- Ready HTML with its own layout, connected by the names -->
<product-card name="Trackball" price="89.00">
  <h3 bind="textContent: @name">Trackball</h3>
  <a href="#" bind="onclick: addToCart">Buy for 89.00</a>
</product-card>
```

In an npm project:

```bash
npm install @symbiotejs/symbiote
```

There are more examples, all of them editable, in the [live examples](https://rnd-pro.com/symbiote/3x/examples/).

## Pages and server rendering

A template that is a string and a module that exports a string are the same thing. [JSDA-Kit](https://github.com/rnd-pro/jsda-kit), our companion tool, is built on this: it turns such modules into pages. It builds a static site or serves pages on request, renders the components on the server and bundles the scripts for the browser, all from the same template file.

Start a project with both in an empty folder:

```bash
npx jsda-kit scaffold
npm install
npx jsda serve
```

The article [RAT + JSDA](https://rnd-pro.com/pulse/rat-plus-jsda/) explains how the two ideas work together. If you have your own Node.js server, use the [SSR module](./docs/ssr.md) of Symbiote.js directly.

## Where a name can lead

One character in front of a name tells the template where to look:

- `quantity`: the component's own state
- `@name`: an HTML attribute of the component
- `+total`: a computed value
- `^onAdd`: the nearest ancestor that declares it
- `*files`: components with the same `ctx` attribute share it
- `APP/user`: a named context, available from anywhere
- `--label`: a CSS custom property

So a component gets its data from the place where it stands. Move a tag into another parent, and `^onAdd` calls the handler of that parent. See [Context](./docs/context.md).

### State

```js
class CartLine extends Symbiote {
  init$ = {
    price: 129,
    quantity: 1,
    '+total': () => this.$.price * this.$.quantity,
  };

  addOne() {
    this.$.quantity++;
  }
}

CartLine.template = html`
  <p>{{quantity}} x {{price}} = {{+total}}</p>
  <button ${{onclick: 'addOne'}}>One more</button>
`;

CartLine.reg('cart-line');
```

A change in the state updates the bound DOM properties directly, without a virtual DOM. The component is a real DOM element, so any other code on the page can work with its state too:

```js
document.querySelector('cart-line').$.quantity = 3;
```

`{{quantity}}` is a short form for text. In components that are rendered on the server, use `${{textContent: 'quantity'}}`: it stays in the HTML, and the browser can find it. See [Properties](./docs/properties.md) and [Templates](./docs/templates.md).

### Lists

```js
class TaskList extends Symbiote {
  tasks = [
    {
      name: 'Buy groceries',
    },
    {
      name: 'Write docs',
    },
  ];
}

TaskList.template = html`
  <ul itemize="tasks">
    <template>
      <li>{{name}}</li>
    </template>
  </ul>
`;

TaskList.reg('task-list');
```

An item can be a component of its own. With the `lazy` attribute, a long list renders only the items on the screen. See [List rendering](./docs/list-rendering.md).

### Shared context

Radio buttons with the same `name` work as a group. Components with the same `ctx` do too:

```html
<upload-button ctx="gallery"></upload-button>
<upload-list ctx="gallery"></upload-list>
```

```js
class UploadButton extends Symbiote {
  init$ = {
    '*files': [],
  };

  addFile(file) {
    this.$['*files'] = [...this.$['*files'], file];
  }
}

class UploadList extends Symbiote {
  init$ = {
    '*files': [],
  };
}

UploadList.template = html`
  <ul itemize="*files">
    <template>
      <li>{{name}}</li>
    </template>
  </ul>
`;
```

The two components don't know about each other, and they need no common parent and no store.

### Named contexts

A named context is app state that any component and any template can use:

```js
import { PubSub, html } from '@symbiotejs/symbiote';

let app = PubSub.registerCtx({
  user: 'Alex',
}, 'APP');

let greeting = html`<p>Hello, {{APP/user}}!</p>`;

app.pub('user', 'Sam');
```

Localization works in the same way: a translated string is one more name, for example `L10N/addToCart`.

### Styles

Components use the regular CSS of the page. Shadow DOM is optional:

```js
CartLine.rootStyles = css`
  cart-line {
    display: flex;
    gap: 1rem;

    & button {
      color: var(--accent);
    }
  }
`;
```

Use `shadowStyles` instead of `rootStyles` to isolate a component. See [Styling](./docs/styling.md).

### Routing

```js
import { AppRouter } from '@symbiotejs/symbiote/core/AppRouter.js';

AppRouter.initRoutingCtx('R', {
  home: {
    pattern: '/',
    default: true,
  },
  profile: {
    pattern: '/user/:id',
  },
  about: {
    pattern: '/about',
    load: () => import('./about.js'),
  },
});
```

The current route is a named context, so a template can use `R/route`. See [Routing](./docs/routing.md).

## What else is inside

- [Server rendering and hydration](./docs/ssr.md), with or without Shadow DOM, as complete HTML or as a stream.
- [Object bindings](./docs/properties.md#merging-state) that pass several values to a child component at once.
- [Lazy mode](./docs/flags.md#lazymode): components start when they enter the viewport.
- [Exit animations](./docs/animations.md) made with CSS transitions.
- [Types](./docs/typescript.md) for JavaScript and TypeScript, including the bindings in templates.
- [Dev mode](./docs/dev-mode.md) with detailed warnings.
- [WebMCP](./docs/webmcp.md): the buttons and fields of your interface become tools for AI agents in the browser. Experimental.

## Apps without application JavaScript

The optional [HTML-app](./html-app/README.md) module goes one step further. State, forms, lists, conditions and navigation are described in HTML:

```html
<script type="module" src="https://esm.run/@symbiotejs/symbiote/html-app"></script>

<sym-context ctx="TRIP">
  <script type="application/json">
    {"city": "Lisbon", "showNotes": false}
  </script>
  <label>City <input bind="value: city; oninput: [pub-to]city"></label>
  <h2>Weekend in {{city}}</h2>
  <button bind="onclick: [toggle]showNotes">Notes</button>
  <sym-conditional when="TRIP/showNotes">
    <p>Book the tram tour.</p>
  </sym-conditional>
</sym-context>
```

Any server can send such a view, and an AI agent can write it. Start with the [small Todo app](./html-app/examples/todo-ref.html) or the [full example](./html-app/examples/full-app.html), or read [how HTML-app compares with htmx](./docs/html-app-vs-htmx.md).

## Best for

- Widgets and microfrontends that have to live inside somebody else's page
- Component libraries that work in React, Vue, Angular and plain HTML
- Sites and apps with server rendering
- Interfaces that come as HTML from a CMS, a backend or an AI agent

## Use with coding agents

Install the [Symbiote.js skill](./skills/symbiote/SKILL.md) in your project directory:

```bash
npx skills add symbiotejs/symbiote.js --skill symbiote
```

The [skills CLI](https://skills.sh/docs/cli) lets you choose your coding agent. Add `--global` to install the skill for all projects.

## Learn more

- [Documentation](./docs/README.md)
- [Live examples](https://rnd-pro.com/symbiote/3x/examples/)
- [JSDA-Kit](https://github.com/rnd-pro/jsda-kit): static sites, server and bundling for Symbiote.js
- [Symbiote.js Labs](https://github.com/rnd-pro/sym-labs): small browser apps
- [Symbiote.js vs Lit](https://dev.to/foxeyes/lit-vs-symbiotejs-22gj)
- [Symbiote.js: v3 highlights](https://dev.to/foxeyes/symbiotejs-v3-web-components-with-ssr-in-6kb-10n6)
- [Symbiote.js: superpowers for Web Components](https://dev.to/foxeyes/symbiotejs-superpowers-for-web-components-1gid)

Questions and ideas are welcome in [Discussions](https://github.com/symbiotejs/symbiote.js/discussions).

---

© [rnd-pro.com](https://rnd-pro.com), MIT License
