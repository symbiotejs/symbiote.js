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
export type ToolCallOptions = import("./webmcp-descriptor.js").ToolCallOptions;
export type ToolExecute = import("./webmcp-descriptor.js").ToolExecute;
export type ToolDescriptorOptions = import("./webmcp-descriptor.js").ToolDescriptorOptions;
export type WebMCPRegistryEntry = import("./webmcp-registry.js").WebMCPRegistryEntry;
import { ToolDescriptor } from './webmcp-descriptor.js';
import Symbiote from './Symbiote.js';
import { webMCPRegistry } from './webmcp-registry.js';
export { ToolDescriptor, webMCPRegistry };
//# sourceMappingURL=webmcp.d.ts.map