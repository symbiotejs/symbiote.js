import Symbiote, { html } from '../../../core/Symbiote.js';

class HydratedList extends Symbiote {
  isoMode = true;
  init$ = {
    clicks: 0,
    rows: [
      {
        name: 'One',
      },
      {
        name: 'Two',
      },
    ],
    onRow: () => {
      this.$.clicks++;
    },
  };
}
HydratedList.template = html`
  <output ${{textContent: 'clicks'}}></output>
  <ul itemize="rows">
    <template>
      <li ${{textContent: 'name', onclick: '^onRow'}}></li>
    </template>
  </ul>
`;

class BrowserList extends Symbiote {
  init$ = {
    rows: [
      {
        name: 'Browser',
      },
    ],
  };
}
BrowserList.template = html`
  <div itemize="rows">
    <template>
      <b ${{textContent: 'name'}}></b>
    </template>
  </div>
`;

// The browser-only list goes first, as its item class is named before the server-rendered lists are ready:
if (!globalThis.__SYMBIOTE_SSR) {
  BrowserList.reg('browser-list');
}
HydratedList.reg('hydrated-list');
