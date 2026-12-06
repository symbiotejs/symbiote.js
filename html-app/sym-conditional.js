import BaseClass from './BaseClass.js';
import { setAttributeValue } from './attributes.js';
import { FragmentContent, disposeContent } from './fragment-content.js';
import { dataReference } from './action-data.js';
import { conditionState } from './conditions.js';

export class SymConditional extends BaseClass {
  get when() { return this.getAttribute('when') ?? ''; }
  /** @param {string | number | null | undefined} value */
  set when(value) { setAttributeValue(this, 'when', value); }

  get is() { return this.getAttribute('is') ?? ''; }
  /** @param {string | number | null | undefined} value */
  set is(value) { setAttributeValue(this, 'is', value); }

  get isType() { return this.getAttribute('is-type') ?? ''; }
  /** @param {string | number | null | undefined} value */
  set isType(value) { setAttributeValue(this, 'is-type', value); }

  get behavior() { return this.getAttribute('behavior') ?? ''; }
  /** @param {string | number | null | undefined} value */
  set behavior(value) { setAttributeValue(this, 'behavior', value); }

  static observedAttributes = [
    ...BaseClass.observedAttributes,
    'when',
    'is',
    'is-type',
    'behavior',
  ];

  #reference = '';
  /** @type {{ remove(): void } | undefined} */
  #subscription;
  /** @type {DocumentFragment | undefined} */
  #blueprint;
  /** @type {FragmentContent | undefined} */
  #content;
  #active = false;

  /**
   * @param {string} name
   * @param {string | null} previous
   * @param {string | null} value
   */
  attributeChangedCallback(name, previous, value) {
    if (name === 'pub-map') {
      super.attributeChangedCallback(name, previous, value);
    } else if (previous !== value && this.#active) {
      this.bindCondition();
    }
  }

  prepare() {
    super.prepare();
    this.processInnerHtml = false;
  }

  /**
   * @param {string | DocumentFragment} [template]
   * @param {boolean} [shadow]
   */
  render(template, shadow) {
    this.restoreContent();
    // Nested components may already have rendered into the live children before this deferred render.
    // Copy the authored markup instead, so each mount renders those components exactly once.
    this.#blueprint = this.authoredContent();
    this.replaceChildren();
    let custom = this.allowCustomTemplate;
    this.allowCustomTemplate = false;
    try {
      super.render(template, shadow);
    } finally {
      this.allowCustomTemplate = custom;
    }
    this.#active = true;
    this.bindCondition();
  }

  connectFoundation() {
    super.connectFoundation();
    if (this.isConnected && this.connectedOnce && !this.#active) {
      this.#active = true;
      this.bindCondition();
    }
  }

  bindCondition() {
    this.#subscription?.remove();
    this.#subscription = undefined;
    let reference = this.getAttribute('when');
    if (!reference) {
      throw new TypeError('sym-conditional requires a when context reference.');
    }
    dataReference(this, reference, true);
    this.#reference = reference;
    this.updateContent();
    this.#subscription = this.sub(reference, () => this.updateContent());
  }

  updateContent() {
    if (!this.#active || !this.isConnected || !this.#reference) {
      return;
    }
    let source = dataReference(this, this.#reference, true);
    let value = source?.ctx.has(source.name) ? source.ctx.read(source.name) : undefined;
    let {
      visible,
      dom,
    } = conditionState(
      value,
      this.getAttribute('is'),
      this.getAttribute('behavior') ?? 'show',
      this.getAttribute('is-type'),
    );
    this.hidden = !visible;
    this.inert = !visible;
    if (dom && !visible) {
      this.unmount();
    } else if (!this.#content) {
      let content = new FragmentContent();
      content.context = this.localCtx;
      content.style.display = 'contents';
      content.append(this.#blueprint.cloneNode(true));
      for (let name of [
        'use-template',
        'process-inner-html',
      ]) {
        if (this.hasAttribute(name)) {
          content.setAttribute(name, this.getAttribute(name));
        }
      }
      this.#content = content;
      this.append(content);
    }
  }

  unmount() {
    let content = this.#content;
    this.#content = undefined;
    if (content) {
      content.remove();
      disposeContent(content);
    }
  }

  disconnectedCallback() {
    this.#active = false;
    this.#subscription?.remove();
    this.#subscription = undefined;
    super.disconnectedCallback();
  }

  destroyCallback() {
    this.unmount();
    super.destroyCallback();
  }
}

export default SymConditional;
