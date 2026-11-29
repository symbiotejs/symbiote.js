export class SymCollection extends BaseClass {
    set data(value: string | number | null | undefined);
    get data(): string | number | null | undefined;
    set filter(value: string | number | null | undefined);
    get filter(): string | number | null | undefined;
    set search(value: string | number | null | undefined);
    get search(): string | number | null | undefined;
    set searchFields(value: string | number | null | undefined);
    get searchFields(): string | number | null | undefined;
    set sort(value: string | number | null | undefined);
    get sort(): string | number | null | undefined;
    init$: {
        items: any[];
        count: number;
        totalCount: number;
        empty: boolean;
    };
    attributeChangedCallback(name: string, previous: string | null, value: string | null): void;
    source(): import("../core/parseProp.js").ParsedProp;
    bindSource(): void;
    project(): void;
    #private;
}
export default SymCollection;
import BaseClass from './BaseClass.js';
//# sourceMappingURL=sym-collection.d.ts.map