export class BaseClass extends Symbiote<any> {
    static observedAttributes: string[];
    constructor();
    actionBindings: ActionBindings;
    outgoingBindings: PubMap;
    publicState: PublicState;
    get Symbiote(): typeof BaseClass;
    set 'pub-map'(_value: string | null);
    set pubMap(value: string | number | null | undefined);
    get pubMap(): string | number | null | undefined;
    connectFoundation(): void;
    seedDefaults(): void;
    prepare(): void;
    authoredContent(): DocumentFragment;
    restoreContent(): void;
    set$(values: Record<string, unknown>, force?: boolean): void;
    add$(values: Record<string, unknown>, rewrite?: boolean): void;
    #private;
}
export namespace BaseClass {
    let rootStyles: CSSStyleSheet;
}
export default BaseClass;
import Symbiote from '../core/Symbiote.js';
import { ActionBindings } from './actions.js';
import { PubMap } from './pub-map.js';
import { PublicState } from './public-state.js';
//# sourceMappingURL=BaseClass.d.ts.map