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
//# sourceMappingURL=webmcp-invocation.d.ts.map