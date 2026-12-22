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
