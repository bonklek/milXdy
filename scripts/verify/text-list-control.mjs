// Shared App SDK `textList` control contract (docs/sdk/APP_SDK.md): a bounded list of
// strings stored as an array. Used by first-party compliance and local package checks.
export const TEXT_LIST_MAX_ITEMS = 20;
export const TEXT_LIST_MAX_LENGTH = 280;

/** Returns human-readable problems with a textList setting; empty when valid or not a textList. */
export function textListControlErrors(setting) {
  const control = setting?.control;
  if (control?.type !== "textList") return [];
  const errors = [];
  if (!Number.isInteger(control.maxItems) || control.maxItems < 1 || control.maxItems > TEXT_LIST_MAX_ITEMS) {
    errors.push(`textList requires a bounded maxItems between 1 and ${TEXT_LIST_MAX_ITEMS}`);
  }
  if (!Number.isInteger(control.maxLength) || control.maxLength < 1 || control.maxLength > TEXT_LIST_MAX_LENGTH) {
    errors.push(`textList requires a bounded maxLength between 1 and ${TEXT_LIST_MAX_LENGTH}`);
  } else if (setting.defaultValue !== undefined && (!Array.isArray(setting.defaultValue) || setting.defaultValue.some((value) => typeof value !== "string" || value.length > control.maxLength))) {
    errors.push("textList defaultValue must be strings within maxLength");
  }
  return errors;
}
