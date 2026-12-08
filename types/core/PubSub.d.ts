export class PubSub<T extends Record<string, unknown>> {
    static registerCtx<S extends Record<string, unknown>>(schema: S, uid?: string | Symbol): PubSub<S>;
    static deleteCtx(uid: string | Symbol): void;
    static getCtx(uid: string | Symbol, notify?: boolean): PubSub<any>;
    constructor(schema: T);
    store: any;
    callbackMap: Record<keyof T, Set<(val: unknown) => void>>;
    read(prop: keyof T): any;
    private __computedMap;
    has(prop: string): any;
    add(prop: string, val: unknown, rewrite?: boolean): void;
    pub(prop: keyof T, val: unknown): void;
    get proxy(): T;
    multiPub(updObj: Partial<T>): void;
    delete(prop: keyof T): void;
    notify(prop: keyof T, val: any): void;
    sub(prop: keyof T, callback: (val: unknown) => void, init?: boolean, wait?: boolean): {
        remove: () => void;
        callback: (val: unknown) => void;
    };
    set uid(uid: string | Symbol);
    get uid(): string | Symbol;
    #private;
}
export namespace PubSub {
    let globalStore: Map<string | Symbol, PubSub<any>>;
    let pendingDeps: Map<string | Symbol, Array<Function>>;
}
export default PubSub;
//# sourceMappingURL=PubSub.d.ts.map