export function fragmentSource(owner: Node): {
    url: string;
    chain: string[];
    scripts?: import("./fragment-scripts.js").ScriptMode;
};
export function fragmentTemplate(document: Document, text: string, base: string, mode?: import("./fragment-scripts.js").ScriptMode): DocumentFragment;
export function importSource(owner: Element, source: string): {
    url: string;
    scripts: import("./fragment-scripts.js").ScriptMode;
    chain: string[];
};
export let fragmentSources: WeakMap<Node, {
    url: string;
    chain: string[];
    scripts?: import("./fragment-scripts.js").ScriptMode;
}>;
//# sourceMappingURL=fragment-source.d.ts.map