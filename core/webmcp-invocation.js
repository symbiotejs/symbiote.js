import { isToolDescriptor } from './webmcp-bindings.js';

/** Describes every response built here, including errors. */
export const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    content: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: {
            const: 'text',
          },
          text: {
            type: 'string',
          },
        },
        required: [
          'type',
          'text',
        ],
      },
    },
    isError: {
      type: 'boolean',
    },
  },
  required: [
    'content',
  ],
};

/** @param {string} text */
function textResponse(text) {
  return {
    content: [{
      type: 'text',
      text,
    }],
  };
}

/** @param {any} error */
export function errorResponse(error) {
  let message = error?.message || String(error);
  return {
    ...textResponse(`Response status - error\nDetails: ${message}`),
    isError: true,
  };
}

/** @param {string} name */
export function unavailableTool(name) {
  return errorResponse(new Error(`WebMCP tool "${name}" is not available.`));
}

/**
 * Handlers get a real event, so `preventDefault()` and the other methods work.
 * @param {Element} [el]
 * @returns {Event}
 */
export function toolEvent(el) {
  let event = new Event('webmcp', {
    cancelable: true,
  });
  return Object.defineProperties(event, {
    target: {
      value: el,
    },
    currentTarget: {
      value: el,
    },
  });
}

/**
 * Nodes are skipped because serializing a component would expose its whole state.
 * `this[key]` is the original value: `value` has already passed through `toJSON()`.
 * @this {any}
 * @param {string} key
 * @param {any} value
 */
function dataOnly(key, value) {
  let source = this[key];
  let isNode = typeof Node !== 'undefined' && source instanceof Node;
  return isNode || isToolDescriptor(source) ? undefined : value;
}

/**
 * @param {any} value
 * @returns {string | undefined} JSON, or undefined when the value is not data.
 */
function serialize(value) {
  try {
    return JSON.stringify(value, dataOnly);
  } catch (e) {
    return JSON.stringify(String(value));
  }
}

/** @param {any} owner */
function exposedState(owner) {
  let exposed = owner.mcpToolState ?? owner.constructor?.mcpToolState;
  if (!exposed) {
    return '';
  }
  let store = owner.localCtx?.store || {};
  let source = exposed === true ? store : owner.$;
  let keys = exposed === true ? Object.keys(store) : exposed;
  let fields = [];
  for (let key of keys) {
    let json = serialize(source[key]);
    if (json !== undefined) {
      fields.push(`${JSON.stringify(key)}:${json}`);
    }
  }
  return `{${fields.join(',')}}`;
}

/**
 * @param {any} owner
 * @param {any} result Value returned by the bound handler.
 */
export function handlerResponse(owner, result) {
  let text = typeof result === 'string' ? result : serialize(result);
  let state = exposedState(owner);
  return textResponse(`Response status - ok${text ? `: ${text}` : ''}${state ? `\nDetails: ${state}` : ''}`);
}
