export function escapeHtml(text: string): string;
export function serialize(nodes: Iterable<Node>, options?: SerializeOptions): string[];
export type SerializeOptions = {
    nonce?: string;
    authoredText?: Map<Node, string>;
};
export type Scope = {
    owner: any;
    emittedStyles: Set<Function>;
    isPreformatted: boolean;
    isTemplate: boolean;
};
//# sourceMappingURL=serialize.d.ts.map