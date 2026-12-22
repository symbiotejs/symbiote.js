export function normalizeText(value: any): string;
export function textAttribute(el: any, name: string): string;
export function hintAttributes(el: any): {
    [x: string]: boolean;
} | undefined;
export function controlLabel(el: any): string;
export function controlBlocker(el: any, prop?: string): string;
export function formBlocker(form: any, submitter?: any): string;
export function controlInput(el: any, prop: string): {
    inputSchema: {
        type: string;
        properties: {};
        additionalProperties: boolean;
    };
    apply(): void;
} | {
    inputSchema: {
        properties: {
            [x: string]: {
                type: string | string[];
                description: string;
            };
        };
        required: string[];
        type: string;
        additionalProperties: boolean;
    };
    apply(args: any): void;
};
//# sourceMappingURL=webmcp-controls.d.ts.map