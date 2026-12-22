export function isToolDescriptor(value: any): boolean;
export function attachParentBindings(owner: any): Set<any>;
export function detachParentBindings(owner: any): Set<any>;
export function parentBindingTargets(owner: any): Set<any>;
export function eventBindings(owner: any): MCPEventBinding[];
export namespace webMCPBindings {
    export function beforeRender(owner: any): void;
    export { collectMcpEventHandler as binding };
    export function bindingValue(value: any, owner: any, prop: any): any;
    export { mcpToolMode as preserveBindings };
}
export type MCPEventBinding = {
    prop: string;
    key: string;
    el: Element;
    sourceOwner?: import("./Symbiote.js").Symbiote<any>;
};
declare function collectMcpEventHandler(owner: any, prop: string, key: string, el: Element): void;
declare function mcpToolMode(owner: any): boolean;
export {};
//# sourceMappingURL=webmcp-bindings.d.ts.map