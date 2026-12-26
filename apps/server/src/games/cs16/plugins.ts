// AMX Mod X plugin settings, as the main process applies them and the Plugins tab shows them. Pure, so both sides share them.
import type { PluginOptions } from './settings.ts'
import type { Plugin, PluginChoice, PluginOption } from '../../shared/types.ts'

/** The setting's choice for this value: the one it names, else the setting's default, else its first. */
export const chosen = (setting: PluginOption, value: unknown): PluginChoice | undefined =>
  setting.choices.find(choice => choice.id === value) ??
  setting.choices.find(choice => choice.id === setting.default) ??
  setting.choices[0]

/** Each of a plugin's settings with the choice it has. */
export function pluginSettings(
  plugin: Plugin,
  options: PluginOptions
): { setting: PluginOption; choice: PluginChoice }[] {
  return (plugin.options ?? []).flatMap(setting => {
    const choice = chosen(setting, options[plugin.id]?.[setting.id])
    return choice ? [{ setting, choice }] : []
  })
}

/** The settings with one plugin's setting changed, and every other kept. */
export const withOption = (options: PluginOptions, plugin: string, setting: string, value: string): PluginOptions => ({
  ...options,
  [plugin]: { ...options[plugin], [setting]: value }
})

/** Which of its choices' climbs a setting shows: the choices of the settings it climbs by, as `climbs` keys them. */
export function climbKey(plugin: Plugin, setting: PluginOption, options: PluginOptions): string {
  return (setting.climbsBy ?? [])
    .map(id => {
      const other = plugin.options?.find(option => option.id === id)
      return (other && chosen(other, options[plugin.id]?.[id])?.id) ?? ''
    })
    .join(' ')
}

/** Each choice's climb for a climbs key, in the setting's order; null unless every choice has one. */
export function choiceClimbs(setting: PluginOption, key: string): (readonly number[])[] | null {
  const climbs = setting.choices.map(choice => choice.climbs?.[key])
  return climbs.every((climb): climb is readonly number[] => !!climb?.length) ? climbs : null
}

/** The console variables a plugin's choices set. */
export const choiceCvars = (plugin: Plugin, options: PluginOptions): Record<string, string> =>
  Object.assign({}, ...pluginSettings(plugin, options).map(({ choice }) => choice.cvars ?? {}))
