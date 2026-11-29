export function scriptMode(value: string | null | undefined): ScriptMode;
export function scriptPolicy(owner: Element, parent?: ScriptMode): ScriptMode;
export function validIntegrity(metadata: string | null): boolean;
export function validateModule(script: Element): void;
export function prepareScripts(fragment: DocumentFragment, mode: ScriptMode): Map<string, HTMLScriptElement>;
export function activateScripts(root: Element, scripts: Map<string, HTMLScriptElement>, signal: AbortSignal, timeout: number): Promise<void>;
export type ScriptMode = "none" | "integrity" | "unsafe";
//# sourceMappingURL=fragment-scripts.d.ts.map