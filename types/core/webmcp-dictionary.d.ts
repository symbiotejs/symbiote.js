export namespace WEBMCP_DICT {
    let TOOL_NAME_ATTR: string;
    let TOOL_DESCRIPTION_ATTR: string;
    let TOOL_AUTOSUBMIT_ATTR: string;
    let TOOL_TITLE_ATTR: string;
    namespace TOOL_HINT_ATTRS {
        let toolreadonly: string;
        let toolconsequential: string;
        let tooluntrusted: string;
    }
    namespace TOOL_EVENTS {
        namespace onclick {
            let event: string;
            let description: string;
        }
        namespace onsubmit {
            let event_1: string;
            export { event_1 as event };
            let description_1: string;
            export { description_1 as description };
        }
        namespace onchange {
            let event_2: string;
            export { event_2 as event };
            let description_2: string;
            export { description_2 as description };
        }
        namespace oninput {
            let event_3: string;
            export { event_3 as event };
            let description_3: string;
            export { description_3 as description };
        }
    }
    let EVENTS_KEY: string;
    let FORWARDED_EVENTS_KEY: string;
    let TOOL_DESCRIPTOR_MARKER: string;
    let OWNER_ID_KEY: string;
    let SYNC_OWNER_KEY: string;
    let UNREGISTER_OWNER_KEY: string;
    let EVENT_TARGET_OWNERS_KEY: string;
}
//# sourceMappingURL=webmcp-dictionary.d.ts.map