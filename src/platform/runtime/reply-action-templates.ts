import type { AppReplyActionTemplate, AppSettingDefinition } from "../app-sdk/app-platform";

function replySendSetting(template: AppReplyActionTemplate, settings: readonly AppSettingDefinition[]) {
  return settings.find(setting => setting.storage.key === template.sendAfterInsertStorageKey
    && setting.storage.area === "local" && !setting.storage.property && setting.control.type === "toggle"
    && typeof setting.defaultValue === "boolean"
    && (setting.defaultValue === false || typeof template.text === "string"));
}

export function replyTemplateStorageDefaults(templates: readonly AppReplyActionTemplate[], settings: readonly AppSettingDefinition[] = []): Record<string, unknown> {
  const defaults: Record<string, unknown> = Object.fromEntries(templates.flatMap(template => [template.storageKey, template.storageListKey])
    .filter((key): key is string => Boolean(key)).map(key => [key, false]));
  for (const template of templates) if (template.sendAfterInsertStorageKey) {
    defaults[template.sendAfterInsertStorageKey] = replySendSetting(template, settings)?.defaultValue ?? false;
  }
  return defaults;
}

export function resolveReplyTemplates(templates: readonly AppReplyActionTemplate[], settings: readonly AppSettingDefinition[], stored: Record<string, unknown> | null) {
  return templates.flatMap((template) => {
    const consent = replySendSetting(template, settings);
    const uniqueConsent = templates.filter((candidate) => candidate.sendAfterInsertStorageKey === template.sendAfterInsertStorageKey).length === 1;
    const saved = stored?.[template.sendAfterInsertStorageKey!];
    const sendAfterInsert = template.sendAfterInsert === true && uniqueConsent && Boolean(consent)
      && (saved === undefined ? consent?.defaultValue : saved) === true;
    if (template.storageListKey) {
      const setting = settings.find((candidate) => candidate.storage.key === template.storageListKey && candidate.control.type === "textList");
      const values = stored?.[template.storageListKey];
      return (Array.isArray(values) ? values : []).filter((value): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= (setting?.control.maxLength || 0))
        .slice(0, setting?.control.maxItems || 0).map((text, index) => ({ id: `${template.id}.${index}`, label: text, text, sendAfterInsert }));
    }
    const text = template.text ?? String(template.storageKey ? stored?.[template.storageKey] || "" : "");
    return template.storageKey && !text.trim() ? [] : [{ id: template.id, label: template.label, text, sendAfterInsert }];
  });
}

/** Keep the action the user saw: a late opt-in cannot turn an Insert row into a send. */
export function reconcileReplySelection(selected: { text: string; sendAfterInsert: boolean }, current: { text: string; sendAfterInsert: boolean } | undefined) {
  return current && current.text === selected.text ? { ...current, sendAfterInsert: selected.sendAfterInsert && current.sendAfterInsert } : null;
}
