export function isBrowserConsole(): boolean;
export function onDevMessage(listener: (message: DevMessage) => void): () => void;
export function warnMsg(code: number, ...args: any[]): void;
export function warnFor(source: any, code: number, ...args: any[]): void;
export function errMsg(code: number, ...args: any[]): void;
export let devState: {
    devMode: boolean;
    hintShown: boolean;
    printed: Set<string>;
};
export type DevMessage = {
    type: "warn" | "error";
    code: number;
    id: string;
    args: any[];
    source?: any;
};
//# sourceMappingURL=warn.d.ts.map