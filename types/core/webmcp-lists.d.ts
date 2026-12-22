export function itemPath(el: any): string | null;
export function leaveListScope(el: any): ListScope | undefined;
export function joinListScope(el: any): ListScope[];
export function listScopeOf(el: any): ListScope | undefined;
export function scopesAround(row: any): ListScope[];
export function sortByPosition(bindings: any): any;
export function identifyRows(bindings: ToolBinding[]): Map<string, ToolBinding>;
export function pickRow(rows: Map<string, ToolBinding>, item: any): ToolBinding;
export function differs(bindings: ToolBinding[], field: string): boolean;
export function sharedHints(bindings: any): {
    [k: string]: any;
};
export function listInputSchema(rows: Map<string, ToolBinding>): any;
export class ListScope {
    constructor(tag: string, list: string, repeated: boolean);
    members: Set<any>;
    refreshed: boolean;
    tag: string;
    list: string;
    instance: string;
}
export type ToolBinding = {
    owner: any;
    source: any;
    path: string | null;
    binding: import("./webmcp-bindings.js").MCPEventBinding;
    metadata: any;
};
//# sourceMappingURL=webmcp-lists.d.ts.map