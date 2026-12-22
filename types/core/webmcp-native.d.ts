export function hasNativeTools(): boolean;
export function holdNativeTools(promise: Promise<any>): void;
export function hasNativeFormTools(form: HTMLFormElement): boolean;
export function registerNativeTool(entry: {
    controller: AbortController | null;
    nativeActive: boolean;
}, tool: NativeTool, onSettled: (error?: any) => void): void;
export type NativeTool = {
    name: string;
    title?: string;
    description: string;
    inputSchema: any;
    outputSchema?: any;
    annotations?: any;
    exposedTo?: string[];
    execute: (input?: any, options?: {
        signal?: AbortSignal;
    }) => any;
};
//# sourceMappingURL=webmcp-native.d.ts.map