export class SymConditional extends BaseClass {
    set when(value: string | number | null | undefined);
    get when(): string | number | null | undefined;
    set is(value: string | number | null | undefined);
    get is(): string | number | null | undefined;
    set isType(value: string | number | null | undefined);
    get isType(): string | number | null | undefined;
    set behavior(value: string | number | null | undefined);
    get behavior(): string | number | null | undefined;
    attributeChangedCallback(name: string, previous: string | null, value: string | null): void;
    bindCondition(): void;
    updateContent(): void;
    unmount(): void;
    #private;
}
export default SymConditional;
import BaseClass from './BaseClass.js';
//# sourceMappingURL=sym-conditional.d.ts.map