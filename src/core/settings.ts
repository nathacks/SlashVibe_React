export type Setting =
  | { title: string; type: 'string' | 'secret'; defaultValue?: string }
  | { title: string; type: 'number'; defaultValue?: number }
  | { title: string; type: 'boolean'; defaultValue?: boolean }
  | { title: string; type: 'choice'; options: readonly string[]; defaultValue?: string };

export type Settings = Record<string, Setting>;

export type SettingValue<S extends Setting> = S extends { type: 'number' }
  ? number
  : S extends { type: 'boolean' }
    ? boolean
    : S extends { type: 'choice'; options: readonly (infer Option)[] }
      ? Option
      : string;

export function defineSettings<const S extends Settings>(settings: S): S {
  return settings;
}

export function settingDefault(setting: Setting): string | number | boolean {
  if (setting.defaultValue !== undefined) {
    return setting.defaultValue;
  }

  // The app's own rules for a field without a default: the first choice, or an empty field.
  switch (setting.type) {
    case 'choice':
      return setting.options[0] ?? '';
    case 'number':
      return 0;
    case 'boolean':
      return false;
    default:
      return '';
  }
}
