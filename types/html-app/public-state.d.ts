export function publicState(context: import("../core/PubSub.js").PubSub<any>, name: string): boolean;
export class PublicState {
    constructor(owner: import("./BaseClass.js").BaseClass);
    releases: Map<string, () => void>;
    owner: import("./BaseClass.js").BaseClass;
    expose(name: string, source: string, readonly?: boolean): void;
    clear(): void;
}
//# sourceMappingURL=public-state.d.ts.map