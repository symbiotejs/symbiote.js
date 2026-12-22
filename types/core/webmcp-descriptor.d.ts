export function emptySchema(): {
    type: string;
    properties: {};
    additionalProperties: boolean;
};
export function descriptorsOf(owner: any): Map<any, any>;
export let imperativeTools: WeakMap<object, Map<string, ToolDescriptor>>;
export const DEFAULT_DESCRIPTION: "Symbiote WebMCP tool.";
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
//# sourceMappingURL=webmcp-descriptor.d.ts.map