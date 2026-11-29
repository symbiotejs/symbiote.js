/** @type {WeakMap<import('../core/PubSub.js').PubSub, Map<string, boolean>>} */
let outputs = new WeakMap();

/**
 * @param {import('../core/PubSub.js').PubSub} context
 * @param {string} name
 */
export function publicState(context, name) {
  return outputs.get(context)?.get(name);
}

/** Prefix-free views of framework state, separate from authored JSON data. */
export class PublicState {
  /** @type {Map<string, () => void>} */
  releases = new Map();

  /** @param {import('./BaseClass.js').BaseClass} owner */
  constructor(owner) {
    this.owner = owner;
  }

  /**
   * @param {string} name
   * @param {string} source
   * @param {boolean} [readonly]
   */
  expose(name, source, readonly = false) {
    let context = this.owner.localCtx;
    if (context.has(name)) {
      if (readonly) {
        throw new TypeError('Reserved HTML-app output: ' + name);
      }
      return;
    }
    let names = outputs.get(context);
    if (!names) {
      names = new Map();
      outputs.set(context, names);
    }
    names.set(name, readonly);
    /** @type {{ remove(): void } | undefined} */
    let subscription;
    let release = () => {
      subscription?.remove();
      names.delete(name);
      this.releases.delete(name);
    };
    Object.defineProperty(context.store, name, {
      configurable: true,
      // Runtime views are excluded from JSON snapshots and lifecycle data copies.
      enumerable: false,
      get: () => context.read(source),
      set: (value) => {
        if (readonly) {
          throw new TypeError('Read-only HTML-app output: ' + name);
        }
        // Authored data keeps priority over a convenient status name.
        release();
        Object.defineProperty(context.store, name, {
          configurable: true, enumerable: true, writable: true, value,
        });
      },
    });
    // Initialize the computed dependency before forwarding its later updates.
    let initial = context.read(source);
    if (!names.has(name)) {
      return;
    }
    subscription = this.owner.sub(source, (value) => context.notify(name, value), false);
    this.releases.set(name, () => {
      release();
      delete context.store[name];
    });
    // Named consumers can already be waiting when the public field is created.
    context.notify(name, initial);
  }

  clear() {
    for (let release of [...this.releases.values()]) {
      release();
    }
  }
}
