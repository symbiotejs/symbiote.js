import { DICT } from '../core/dictionary.js';

let classCount = 0;

/**
 * Classes of inline list templates, kept for the next pages. A registered class cannot be released, so a new one for
 * each render would stay in memory.
 *
 * Lists of one page never share a class: when the browser defines an item tag, it upgrades all elements with this tag,
 * also in lists whose component is not ready yet.
 */
export class ItemClassPool {
  /** @type {Map<any, Map<string, any[]>>} Free classes by base class and template */
  #free = new Map();
  /** @type {{ classes: any[], itemClass: any }[]} */
  #used = [];

  /**
   * @param {any} base
   * @param {string} template
   * @param {() => any} create
   * @returns {any}
   */
  take(base, template, create) {
    let byTemplate = this.#free.get(base) || new Map();
    let classes = byTemplate.get(template) || [];
    this.#free.set(base, byTemplate.set(template, classes));
    let itemClass = classes.pop();
    if (!itemClass) {
      itemClass = create();
      // Not `sym-1`, as the browser gives such names to its own lists:
      itemClass.reg(`${DICT.AUTO_TAG_PX}-item-${++classCount}`);
    }
    this.#used.push({
      classes,
      itemClass,
    });
    return itemClass;
  }

  /** Return the classes of a finished page. In reverse, so the same page gets the same tags again. */
  release() {
    for (let { classes, itemClass } of this.#used.reverse()) {
      classes.push(itemClass);
    }
    this.#used = [];
  }
}
