import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SSR } from '../../node/SSR.js';

const PAGE_ATTRS = {
  ctx: 'page',
};

/** @param {AsyncIterable<string>} stream */
async function readStream(stream) {
  let html = '';
  for await (let chunk of stream) {
    html += chunk;
  }
  return html;
}

describe('SSR page data', () => {
  let Symbiote;
  let PubSub;
  let visitor = '';

  /**
   * @param {string} tag
   * @param {string} template
   * @param {any} [Class]
   */
  function define(tag, template, Class = class extends Symbiote {}) {
    Class.template = template;
    Class.reg(tag);
    return Class;
  }

  before(async () => {
    await SSR.init();
    ({ Symbiote } = await import('../../core/Symbiote.js'));
    ({ PubSub } = await import('../../core/PubSub.js'));

    define('page-visitor', '<b bind="textContent: *visitor"></b><i bind="textContent: *visitor"></i>', class extends Symbiote {
      init$ = {
        '*visitor': visitor,
      };
    });
  });

  after(() => {
    SSR.destroy();
  });

  describe('isolation of renders', () => {
    it('should not show shared data of the previous page', async () => {
      let render = {
        processHtml: () => SSR.processHtml('<page-visitor ctx="page"></page-visitor>'),
        renderToString: () => SSR.renderToString('page-visitor', PAGE_ATTRS),
        renderToStream: () => readStream(SSR.renderToStream('page-visitor', PAGE_ATTRS)),
      };
      for (let [name, run] of Object.entries(render)) {
        visitor = `Ann ${name}`;
        assert.match(await run(), new RegExp(visitor));
        visitor = 'Bob';
        let html = await run();
        assert.match(html, /Bob/);
        assert.doesNotMatch(html, /Ann/);
        assert.equal(PubSub.getCtx('page', false), null);
      }
    });

    it('should keep streams that overlap apart', async () => {
      visitor = 'Ann';
      let first = SSR.renderToStream('page-visitor', PAGE_ATTRS);
      let start = (await first.next()).value;
      visitor = 'Bob';
      let second = await readStream(SSR.renderToStream('page-visitor', PAGE_ATTRS));
      let html = start + await readStream(first);
      assert.ok(html.includes('Ann') && !html.includes('Bob'), html);
      assert.ok(second.includes('Bob') && !second.includes('Ann'), second);
    });

    it('should clean up after a stream that was not read to the end', async () => {
      let stream = SSR.renderToStream('page-visitor', PAGE_ATTRS);
      await stream.next();
      await stream.return();
      assert.equal(PubSub.getCtx('page', false), null);
      assert.equal(document.querySelector('page-visitor'), null);
    });

    it('should keep contexts and nodes that existed before the render', async () => {
      let ctx = PubSub.registerCtx({
        title: 'Shop',
      }, 'SHOP');
      define('shop-title', '<b bind="textContent: SHOP/title"></b>');
      let note = document.body.appendChild(document.createElement('p'));
      SSR.renderToString('shop-title');
      assert.equal(PubSub.getCtx('SHOP', false), ctx);
      assert.equal(ctx.callbackMap.title, undefined);
      assert.equal(note.isConnected, true);
      assert.equal(document.body.childNodes.length, 1);
      note.remove();
      PubSub.deleteCtx('SHOP');
    });

    it('should destroy every component of the page, in spite of an error in a callback', async () => {
      let destroyed = [];
      let track = (tag, template, flags = {}) => define(tag, template, class extends Symbiote {
        constructor() {
          super();
          Object.assign(this, flags);
        }
        destroyCallback() {
          destroyed.push(tag);
          throw new Error('No browser API');
        }
      });
      track('d-leaf', '<b>Leaf</b>');
      track('d-shadow', '<d-leaf></d-leaf>', {
        renderShadow: true,
      });
      track('d-paused', '', {
        pauseRender: true,
      });
      track('d-virtual', '<u>Virtual</u>', {
        isVirtual: true,
      });
      let html = await SSR.processHtml('<d-virtual></d-virtual><d-shadow></d-shadow><d-paused></d-paused>');
      assert.match(html, /<u>Virtual<\/u><d-shadow><template shadowrootmode="open"><d-leaf><b>Leaf<\/b>/);
      assert.deepEqual(destroyed.sort(), [
        'd-leaf',
        'd-paused',
        'd-shadow',
        'd-virtual',
      ]);
    });

    it('should not repeat earlier output of a virtual component', () => {
      define('v-note', '<u>Note</u>', class extends Symbiote {
        isVirtual = true;
      });
      assert.equal(SSR.renderToString('v-note'), '<u>Note</u>');
      assert.equal(SSR.renderToString('v-note'), '<u>Note</u>');
    });

    it('should reuse item classes of inline list templates, but not within a page', async () => {
      for (let [tag, item] of Object.entries({
        'inline-list': '<b bind="textContent: name"></b>',
        'other-list': '<i bind="textContent: name"></i>',
      })) {
        define(tag, `<ul itemize="rows"><template>${item}</template></ul>`, class extends Symbiote {
          init$ = {
            rows: [
              {
                name: 'One',
              },
              {
                name: 'Two',
              },
            ],
          };
        });
      }
      let page = '<inline-list></inline-list><inline-list></inline-list>';
      let html = await SSR.processHtml(page);
      let tags = [...html.matchAll(/<(sym-[^ ]+)/g)].map((match) => match[1]);
      assert.equal(tags.length, 4);
      assert.equal(tags[0], tags[1]);
      assert.equal(tags[2], tags[3]);
      assert.notEqual(tags[0], tags[2]);
      // The same tags mean that no new classes were registered:
      assert.equal(await SSR.processHtml(page), html);

      let other = await SSR.processHtml('<other-list></other-list>');
      assert.ok(!other.includes(tags[0]) && !other.includes(tags[2]), other);
    });

    it('should not bring a context back with a late write', async () => {
      let written;
      define('late-visitor', '<b bind="textContent: *visitor"></b>', class extends Symbiote {
        init$ = {
          '*visitor': '',
        };
        initCallback() {
          written = Promise.resolve().then(() => {
            this.$['*visitor'] = 'Late';
          });
        }
      });
      SSR.renderToString('late-visitor', PAGE_ATTRS);
      await written;
      assert.equal(PubSub.getCtx('page', false), null);
    });

    it('should clean up and report when a component fails', async () => {
      define('broken-page', '', class extends Symbiote {
        init$ = {
          '*visitor': 'Ann',
        };
        initCallback() {
          throw new Error('Broken');
        }
      });
      await assert.rejects(SSR.processHtml('<broken-page ctx="page"></broken-page>'), /Broken/);
      assert.equal(PubSub.getCtx('page', false), null);
    });
  });

  describe('text tokens', () => {
    let data = 'Use {{secret}} and {{leave}}';
    let calls = 0;

    before(() => {
      define('token-data', '<b bind="textContent: text"></b><i>{{text}}</i><em ref="note"></em>', class extends Symbiote {
        init$ = {
          text: data,
          secret: 'S3',
        };
        renderCallback() {
          this.ref.note.textContent = data;
        }
        leave() {
          calls++;
        }
      });
      define('token-owner', '', class extends Symbiote {
        init$ = {
          title: '<img src=x>',
          secret: 'S3',
        };
      });
    });

    it('should not read tokens in rendered data, and mark such text for the client', async () => {
      let html = await SSR.processHtml('<token-data></token-data>');
      assert.equal(html, '<token-data>'
        + `<b bind="textContent: text" skip-text-nodes="">${data}</b>`
        + `<i skip-text-nodes="">${data}</i>`
        + `<em ref="note" skip-text-nodes="">${data}</em>`
        + '</token-data>');
      assert.equal(await readStream(SSR.renderToStream('token-data')), html);
      assert.equal(calls, 0);
    });

    it('should resolve tokens of the page itself and escape their values', async () => {
      assert.equal(
        await SSR.processHtml('<token-owner><p>{{title}}</p></token-owner>'),
        '<token-owner><p>&lt;img src=x&gt;</p></token-owner>'
      );
    });

    it('should keep marked text and template contents as written', async () => {
      let html = '<token-owner><script skip-text-nodes="" type="application/json">{"a":"{{title}}"}</script>'
        + '<template><b>{{title}}</b></template></token-owner>';
      assert.equal(await SSR.processHtml(html), html);
      define('template-owner', '<template><b>{{title}}</b></template>');
      assert.equal(SSR.renderToString('template-owner'), '<template-owner><template><b>{{title}}</b></template></template-owner>');
    });
  });

  describe('HTML output', () => {
    it('should keep the is attribute of registered custom elements', async () => {
      define('is-item', '');
      define('is-owner', '<is-item\n title="this is good" is="a b"></is-item>');
      for (let html of [
        '<is-item is="board"></is-item>',
        '<is-item is></is-item>',
        '<is-item is=board title=\'x is="y"\'></is-item>',
      ]) {
        await SSR.processHtml(html).then((result) => assert.match(result, /<is-item[^>]* is="(board)?"/));
      }
      let owner = SSR.renderToString('is-owner');
      assert.match(owner, / is="a b"/);
      assert.match(owner, / title="this is good"/);
    });

    it('should not change text that looks like a custom element', async () => {
      define('is-text', '');
      let html = '<!-- <is-text is="a"></is-text> --><script>let tag = \'<is-text is="b">\';</script>'
        + '<p title="&lt;is-text is=&quot;c&quot;&gt;">&lt;is-text is="d"&gt;</p>';
      assert.equal(await SSR.processHtml(html), html);
      assert.equal(
        await SSR.processHtml('<p title=\'<is-text is="c">\'></p>'),
        '<p title="&lt;is-text is=&quot;c&quot;&gt;"></p>'
      );
    });

    it('should escape textarea text once', async () => {
      let area = '<textarea>x &lt; y &amp;amp; &lt;/textarea&gt;&lt;img src=x&gt;</textarea>';
      assert.equal(await SSR.processHtml(area), area);
      define('area-owner', area);
      assert.equal(SSR.renderToString('area-owner'), `<area-owner>${area}</area-owner>`);
      define('area-list', `<ul itemize="rows"><template>${area}</template></ul>`, class extends Symbiote {
        init$ = {
          rows: [
            {},
          ],
        };
      });
      assert.ok(SSR.renderToString('area-list').includes(area));
      define('area-bound', '<textarea bind="value: note"></textarea>', class extends Symbiote {
        init$ = {
          note: 'a &lt; b',
        };
      });
      assert.ok(SSR.renderToString('area-bound').includes('>a &amp;lt; b</textarea>'));
    });

    it('should repair markup in a new environment too', async () => {
      SSR.destroy();
      await SSR.init();
      define('new-item', '<b>Item</b>');
      assert.match(await SSR.processHtml('<new-item is="board"></new-item>'), /<new-item is="board"><b>Item<\/b>/);
    });

    it('should not close void elements', async () => {
      let html = '<p>One<br>Two<img src="a.png"><input value="b"></p><hr>';
      assert.equal(await SSR.processHtml(html), html);
    });
  });
});
