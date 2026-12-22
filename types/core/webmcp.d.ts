export function registerWebMCPTool(owner: any, key: string, descriptor: ToolDescriptor): (WebMCPRegistryEntry & {
    controller: AbortController | null;
}) | Promise<WebMCPRegistryEntry & {
    controller: AbortController | null;
}>;
export function syncWebMCPTools(owner: any): void;
export function unregisterWebMCPTools(owner: any): void;
export function getActiveWebMCPTools(): WebMCPRegistryEntry[];
export function executeWebMCPTool(name: string, input?: any, options?: Partial<ToolCallOptions>): any | Promise<any>;
export function installWebMCP(SymbioteClass?: typeof Symbiote): void;
export class ToolDescriptor {
    constructor(options?: ToolDescriptorOptions);
    name: string;
    title: string | ((owner?: any) => string);
    description: string | ((owner?: any) => string);
    inputSchema: any;
    outputSchema: any;
    when: (owner?: any) => boolean;
    deps: string[];
    exposedTo: string[];
    annotations: any;
    execute(args?: any, owner?: any, event?: Event, { signal }?: Partial<ToolCallOptions>): any;
    #private;
}
export const webMCPRegistry: PubSub<any>;
declare namespace _default {
    export { ToolDescriptor };
    export { installWebMCP };
    export { webMCPRegistry };
    export { registerWebMCPTool };
    export { unregisterWebMCPTools };
    export { syncWebMCPTools };
    export { getActiveWebMCPTools };
    export { executeWebMCPTool };
}
export default _default;
export type WebMCPToolResultText = {
    type: "text";
    text: string;
};
export type WebMCPToolResult = {
    content?: WebMCPToolResultText[];
    isError?: boolean;
};
export type ToolCallOptions = {
    signal: AbortSignal;
};
export type ToolExecute = (args: any, owner: any, event: Event | undefined, options: ToolCallOptions) => any;
export type ToolDescriptorOptions = {
    name?: string;
    title?: string | ((owner?: any) => string);
    description?: string | ((owner?: any) => string);
    inputSchema?: any | ((owner?: any) => any);
    outputSchema?: any | ((owner?: any) => any);
    execute?: ToolExecute;
    when?: (owner?: any) => boolean;
    deps?: string[];
    exposedTo?: string[];
    annotations?: any;
};
export type WebMCPRegistryEntry = {
    name: string;
    key: string;
    ownerId: string;
    ownerType: "component" | "context" | "list";
    ownerName: string;
    componentDescription: string;
    title?: string;
    description: string;
    inputSchema: any;
    outputSchema?: any;
    annotations?: any;
    active: boolean;
    nativeActive: boolean;
};
import Symbiote from './Symbiote.js';
import PubSub from './PubSub.js';
//# sourceMappingURL=webmcp.d.ts.map