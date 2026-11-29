export class SymImport extends BaseClass {
    set scripts(value: string | number | null | undefined);
    get scripts(): string | number | null | undefined;
    set src(value: string | number | null | undefined);
    get src(): string | number | null | undefined;
    set requestTimeout(value: string | number | null | undefined);
    get requestTimeout(): string | number | null | undefined;
    set maxBytes(value: string | number | null | undefined);
    get maxBytes(): string | number | null | undefined;
    attributeChangedCallback(name: string, previous: string | null, value: string | null): void;
    status(loading: boolean, error?: {
        operation: string;
        code: string;
        message: string;
        status: number | null;
    } | null): void;
    cancel(): void;
    schedule(): void;
    mount(fragment: DocumentFragment, source?: ReturnType<typeof importSource>): FragmentContent;
    unmount(): void;
    load(): Promise<void>;
    #private;
}
export default SymImport;
import BaseClass from './BaseClass.js';
import { importSource } from './fragment-source.js';
import { FragmentContent } from './fragment-content.js';
//# sourceMappingURL=sym-import.d.ts.map