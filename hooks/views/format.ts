// Pure helpers the views share: no host, no atoms, so Veneer's Storybook can import them.
import type { ColorRole, Tone } from '../kit'
import type { Problem } from '../../types'

// A query's priority: 1, 2 or 3, the most urgent first.
export const PRIORITY_NAMES = ['High', 'Medium', 'Low']

// Datadog's monitor priorities run P1 (highest) to P5 (lowest); the first three have names, P4 and P5 show as `P4`, `P5`.
export const RANKS = [1, 2, 3, 4, 5] as const
// How many levels the scale has: a priority is shown as bars, the most urgent with all of them filled.
export const LEVELS = RANKS.length
export const filledOf = (rank?: number | null) => (rank == null ? 0 : Math.max(0, Math.min(LEVELS, LEVELS - rank + 1)))
// A priority's tone, by rank: High is danger, Medium warning, the rest muted. The shape tells them apart, never the colour alone.
export const toneOfRank = (rank?: number | null): Tone => (rank === 1 ? 'danger' : rank === 2 ? 'warning' : 'muted')
// A priority's icon, by rank: a different shape for each, none included.
const ICON_OF_RANK = ['fail', 'warn', 'info', 'target', 'dot'] as const
export const iconOfRank = (rank?: number | null) => (rank != null && rank >= 1 && rank <= 5 ? ICON_OF_RANK[rank - 1]! : 'point')
// A priority's word: High, Medium, Low, then P4 and P5; `none` for a query without one.
export const rankName = (rank?: number | null) => (rank == null ? 'none' : PRIORITY_NAMES[rank - 1] ?? `P${rank}`)
// The color role a tone's icon takes.
export const ROLE_OF: Record<Tone, ColorRole> = { danger: 'danger', warning: 'warning', success: 'success', info: 'accent', muted: 'muted' }

// High, Medium or Low; a run stored before they had names keeps its own.
export const nameOf = (p: Problem) => (p.priority != null && PRIORITY_NAMES[p.priority - 1]) || p.priorityName || (p.priority == null ? 'P–' : `P${p.priority}`)

// One entry's notifications on or off; the general Mute still silences everything.
export const entryKey = (p: Problem) => `${p.name}|${p.service}|${p.env}|${p.label}`

// A run's day as people say it: Today, Yesterday, else the weekday and date.
export function day(iso: string) {
  const at = new Date(iso)
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const ago = Math.round((start(new Date()) - start(at)) / 86_400_000)
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : at.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })
}
export const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
// A time today, else with its day: a time alone from yesterday would read as later than today's.
export const when = (iso: string) => (day(iso) === 'Today' ? time(iso) : `${day(iso)} ${time(iso)}`)
// The same, short enough for a row: a weekday this week, else the date.
export const short = (iso: string) => {
  const days = (Date.now() - new Date(iso).getTime()) / 86_400_000
  const on = day(iso) === 'Today' ? '' : days < 6 ? new Date(iso).toLocaleDateString([], { weekday: 'short' }) : new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' })
  return on ? `${on} ${time(iso)}` : time(iso)
}
// When a refresh last ran, as the panes say it: `Last refresh 16:02`, or with the day when not today.
export const refreshed = (iso: string) => `Last refresh ${when(iso)}`
export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`

// A row's runs from where its history begins.
export const fromStart = (all: (number | null)[]) => all.slice(Math.max(0, all.findIndex(v => v != null)))
// Two counts draw a hook, not a trend: a row's chart waits for a third.
export const charted = (p: Problem) => !!p.trend && !p.trend.isNew && p.trend.values.filter(v => v != null).length >= 3
export const sinceText = (p: Problem) => (p.trend?.since && !p.trend.isNew ? `since ${short(p.trend.since)}` : '')

// The span a run checked, as `11:34–12:34`.
export const spanText = (span?: { from: string; to: string }) => (span ? `${time(span.from)}–${time(span.to)}` : '')
