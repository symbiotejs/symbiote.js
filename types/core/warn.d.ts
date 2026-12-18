export function isBrowserConsole(): boolean;
export function warnMsg(code: number, ...args: any[]): void;
export function warnFor(source: any, code: number, ...args: any[]): void;
export function errMsg(code: number, ...args: any[]): void;
export let devState: {
    devMode: boolean;
    hintShown: boolean;
    printed: Set<string>;
};
//# sourceMappingURL=warn.d.ts.map