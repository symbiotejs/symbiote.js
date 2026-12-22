import { emptySchema } from './webmcp-descriptor.js';
import { WEBMCP_DICT as MCP } from './webmcp-dictionary.js';

/** @param {any} value */
export function normalizeText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * @param {any} el
 * @param {string} name
 */
export function textAttribute(el, name) {
  return normalizeText(el?.getAttribute?.(name));
}

/**
 * Boolean attributes, as `toolautosubmit`: only their presence matters.
 * @param {any} el
 * @returns {Object<string, boolean> | undefined}
 */
export function hintAttributes(el) {
  let hints = Object.entries(MCP.TOOL_HINT_ATTRS)
    .filter(([attr]) => el?.hasAttribute?.(attr))
    .map(([, hint]) => [hint, true]);
  return hints.length ? Object.fromEntries(hints) : undefined;
}

/** @param {any} el */
export function controlLabel(el) {
  let root = el?.getRootNode?.() || el?.ownerDocument;
  let references = textAttribute(el, 'aria-labelledby').split(' ').filter(Boolean);
  let label = references.map((id) => root?.getElementById?.(id)?.textContent || '').join(' ');
  label = normalizeText(label) || textAttribute(el, 'aria-label');
  if (!label) {
    label = normalizeText(Array.from(el?.labels || [], (label) => {
      let content = label.cloneNode(true);
      content.querySelectorAll('input, textarea, select, button, meter, output, progress').forEach((control) => control.remove());
      return content.textContent;
    }).join(' '));
  }
  if (!label && (['button', 'a'].includes(el?.localName) || textAttribute(el, 'role') === 'button')) {
    label = normalizeText(el.textContent);
  }
  if (!label && el?.localName === 'input' && ['button', 'submit', 'reset'].includes(el.type)) {
    label = normalizeText(el.value);
  }
  label ||= textAttribute(el, 'title');
  return label.length > 200 ? `${label.slice(0, 199)}…` : label;
}

/**
 * @param {any} el
 * @param {string} [prop] Event binding, such as `onclick`.
 * @returns {string} Why a user could not operate the control now, or an empty string.
 */
export function controlBlocker(el, prop) {
  if (el?.matches?.(':disabled')) {
    return 'the control is disabled';
  }
  if (el?.closest?.('[inert], [aria-disabled="true"]')) {
    return 'the control is inert or marked as disabled';
  }
  return el?.readOnly && (prop === 'oninput' || prop === 'onchange')
    ? 'the control is read-only'
    : '';
}

/**
 * Applies the browser's own submission rules, since handlers are called without a native submit.
 * @param {any} form
 * @param {any} [submitter]
 * @returns {string} Why a user could not submit the form now, or an empty string.
 */
export function formBlocker(form, submitter) {
  let controls = Array.from(form.elements || []);
  let submitters = controls.filter((control) => control.type === 'submit');
  submitter ||= submitters.find((control) => !controlBlocker(control));
  if (submitters.length && !submitter) {
    return 'the submit button is disabled';
  }
  if (form.noValidate || submitter?.formNoValidate || form.checkValidity?.() !== false) {
    return '';
  }
  let fields = controls
    .filter((control) => control.localName !== 'fieldset' && control.matches(':invalid'))
    .map((control) => {
      let name = controlLabel(control) || control.name || control.id || control.localName;
      return control.validationMessage ? `${name} (${normalizeText(control.validationMessage)})` : name;
    });
  return `the form has invalid fields: ${[...new Set(fields)].join(', ')}`;
}

/**
 * Tool input of an editable control, and how to apply it.
 * @param {any} el
 * @param {string} prop Event binding, such as `oninput`.
 */
export function controlInput(el, prop) {
  let editing = prop === 'oninput' || prop === 'onchange';
  let supported = ['input', 'textarea', 'select'].includes(el?.localName);
  if (!editing || !supported) {
    return prop === 'oninput' ? null : { inputSchema: emptySchema(), apply() {} };
  }
  if (el.localName === 'input' && ['file', 'hidden', 'button', 'submit', 'reset', 'image'].includes(el.type)) {
    return null;
  }
  let checked = el.localName === 'input' && ['checkbox', 'radio'].includes(el.type);
  let multiple = el.localName === 'select' && el.multiple;
  let numeric = el.localName === 'input' && ['number', 'range'].includes(el.type);
  let property = checked ? 'checked' : 'value';
  let type = checked ? 'boolean' : multiple ? 'array' : numeric ? ['string', 'number'] : 'string';
  let field = { type, description: checked ? 'Checked state to apply to the control.' : 'Value to insert into the control.' };
  let options = el.localName === 'select'
    ? Array.from(el.options).filter((option) => !option.disabled && !option.parentElement?.disabled).map((option) => option.value)
    : null;
  let valueSchema = multiple ? { ...field, items: { type: 'string', enum: options } }
    : options ? { ...field, enum: options } : field;
  return {
    inputSchema: {
      ...emptySchema(),
      properties: { [property]: valueSchema },
      required: prop === 'oninput' ? [property] : [],
    },
    apply(args) {
      if (!Object.hasOwn(args, property)) {
        if (prop === 'oninput') {
          throw new TypeError(`Input tool requires "${property}".`);
        }
        return;
      }
      let value = args[property];
      let valid = checked ? typeof value === 'boolean'
        : multiple ? Array.isArray(value) && value.every((item) => typeof item === 'string')
        : typeof value === 'string' || (numeric && typeof value === 'number' && Number.isFinite(value));
      if (!valid) {
        throw new TypeError(`Invalid control "${property}".`);
      }
      if (options && !(multiple ? value : [value]).every((item) => options.includes(item))) {
        throw new TypeError('Unknown or disabled select option.');
      }
      if (multiple) {
        for (let option of el.options) {
          option.selected = value.includes(option.value);
        }
      } else {
        let previous = el[property];
        el[property] = checked ? value : String(value);
        if (!checked && el.value !== String(value)) {
          el[property] = previous;
          throw new TypeError('The control cannot accept this value.');
        }
      }
    },
  };
}
