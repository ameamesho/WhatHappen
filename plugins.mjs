import { activePlugins } from './plugin-store.mjs'
export const generic = { id: 'generic', match: () => true, review: () => [] }
export const modules = [...await activePlugins(),generic]
export const pluginFor = id => modules.find(m => m.id === id) ?? generic
export const forReport = encounter => modules.find(m => m.manifest?.fflogs.includes(encounter)) ?? generic
