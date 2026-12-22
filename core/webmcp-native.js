/**
 * @typedef {Object} NativeTool
 * @property {string} name
 * @property {string} [title]
 * @property {string} description
 * @property {any} inputSchema
 * @property {Object} [outputSchema]
 * @property {Object} [annotations]
 * @property {string[]} [exposedTo]
 * @property {(input?: Object, options?: {signal?: AbortSignal}) => any} execute
 */

/** Browsers require an output schema; an empty one accepts any result. */
const ANY_OUTPUT = {};

/**
 * Tool format of `window.toolManager`.
 * @param {NativeTool} tool
 */
function currentFormat({ name, title, description, inputSchema, outputSchema = ANY_OUTPUT, annotations, execute }) {
  return {
    name,
    async execute(input, options) {
      // The result must be serializable, so `undefined` would turn a finished call into a failed one.
      return await execute(input, options) ?? null;
    },
    naturalLanguageProperties: {
      title,
      description,
      // Chrome rejects a schema without the root type.
      inputSchema: inputSchema.type ? inputSchema : {
        type: 'object',
        ...inputSchema,
      },
      outputSchema,
      annotations,
    },
  };
}

/**
 * Tool format of `modelContext`, which browsers shipped before `toolManager`.
 * @param {NativeTool} tool
 */
function legacyFormat({ name, title, description, inputSchema, outputSchema, annotations, execute }) {
  return {
    name,
    title,
    description,
    inputSchema,
    outputSchema,
    annotations,
    execute,
  };
}

/** @param {any} scope Window to look in. */
function nativeApi(scope) {
  if (scope?.toolManager?.registerTool) {
    return {
      target: scope.toolManager,
      format: currentFormat,
    };
  }
  let target = [
    scope?.document?.modelContext,
    scope?.navigator?.modelContext,
  ].find((modelContext) => modelContext?.registerTool);
  return target ? {
    target,
    format: legacyFormat,
  } : null;
}

export function hasNativeTools() {
  return !!nativeApi(globalThis);
}

/**
 * Asks agents to wait before they read the tools of the page.
 * @param {Promise<any>} promise Settles when the tools are registered.
 */
export function holdNativeTools(promise) {
  try {
    nativeApi(globalThis)?.target.waitForToolsUntil?.(promise);
  } catch (error) {
    // Thrown where the page cannot expose tools at all; registration reports that.
  }
}

/**
 * SubmitEvent's WebMCP extensions are gated by declarative support, independently of the registration API.
 * @param {HTMLFormElement} form
 */
export function hasNativeFormTools(form) {
  let view = /** @type {any} */ (form.ownerDocument?.defaultView);
  let prototype = view?.SubmitEvent?.prototype;
  return !!(nativeApi(view) && prototype
    && 'agentInvoked' in prototype && typeof prototype.respondWith === 'function');
}

/**
 * Registers a tool in the browser and keeps `controller` and `nativeActive` of its registry entry up to date.
 * `controller` is set while the tool is registered or waits for the browser's answer.
 * @param {{controller: AbortController | null, nativeActive: boolean}} entry
 * @param {NativeTool} tool
 * @param {(error?: any) => void} onSettled Called when the browser accepts the tool, or with the error when it does not.
 */
export function registerNativeTool(entry, tool, onSettled) {
  let api = nativeApi(globalThis);
  if (!api) {
    return;
  }
  let controller = new AbortController();
  let { signal } = controller;
  entry.controller = controller;
  let accept = () => {
    if (signal.aborted) return;
    entry.nativeActive = true;
    onSettled();
  };
  let reject = (error) => {
    // Unregistering a tool rejects its pending registration too.
    if (signal.aborted) return;
    entry.controller = null;
    onSettled(error);
  };
  try {
    let result = api.target.registerTool(api.format(tool), {
      signal,
      exposedTo: tool.exposedTo,
    });
    result?.then ? result.then(accept, reject) : accept();
  } catch (error) {
    reject(error);
  }
}
