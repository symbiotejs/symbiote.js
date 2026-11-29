export class SymContext extends BaseClass {
    set src(value: string | number | null | undefined);
    get src(): string | number | null | undefined;
    set sync(value: string | number | null | undefined);
    get sync(): string | number | null | undefined;
    set syncMethod(value: string | number | null | undefined);
    get syncMethod(): string | number | null | undefined;
    set syncKeys(value: string | number | null | undefined);
    get syncKeys(): string | number | null | undefined;
    set requestTimeout(value: string | number | null | undefined);
    get requestTimeout(): string | number | null | undefined;
    set maxBytes(value: string | number | null | undefined);
    get maxBytes(): string | number | null | undefined;
    set storageKey(value: string | number | null | undefined);
    get storageKey(): string | number | null | undefined;
    set storageKeys(value: string | number | null | undefined);
    get storageKeys(): string | number | null | undefined;
    contextData: ContextData;
    requests: ContextRequests;
    storage: ContextStorage;
    attributeChangedCallback(name: string, previous: string | null, value: string | null): void;
    watchData(key: string): void;
    publishData(key: string, value: unknown): void;
    mergeSource(data: Record<string, unknown>): void;
    #private;
}
export default SymContext;
import BaseClass from './BaseClass.js';
import { ContextData } from './context-data.js';
import { ContextRequests } from './context-requests.js';
import { ContextStorage } from './context-storage.js';
//# sourceMappingURL=sym-context.d.ts.map