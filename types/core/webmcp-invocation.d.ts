export function errorResponse(error: any): {
    isError: boolean;
    content: {
        type: string;
        text: string;
    }[];
};
export function unavailableTool(name: string): {
    isError: boolean;
    content: {
        type: string;
        text: string;
    }[];
};
export function toolEvent(el?: Element): Event;
export function handlerResponse(owner: any, result: any): {
    content: {
        type: string;
        text: string;
    }[];
};
export namespace RESPONSE_SCHEMA {
    export let type: string;
    export namespace properties {
        namespace content {
            let type_1: string;
            export { type_1 as type };
            export namespace items {
                let type_2: string;
                export { type_2 as type };
                export namespace properties_1 {
                    export namespace type_3 {
                        let _const: string;
                        export { _const as const };
                    }
                    export { type_3 as type };
                    export namespace text {
                        let type_4: string;
                        export { type_4 as type };
                    }
                }
                export { properties_1 as properties };
                export let required: string[];
            }
        }
        namespace isError {
            let type_5: string;
            export { type_5 as type };
        }
    }
    let required_1: string[];
    export { required_1 as required };
}
//# sourceMappingURL=webmcp-invocation.d.ts.map