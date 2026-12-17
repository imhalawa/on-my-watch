// Compositions several panes share: parts of the kit put together, nothing host-specific.
import type { Kit } from '../kit'
import type { Part } from '../../types'
import { LEVELS, ROLE_OF, filledOf, plural, rankName, time, toneOfRank } from './format'

export type Opt = { value: string; label: string }

// A dropdown: its trigger, and under it the menu while it is the one open. The terminal steps to the next value.
export function pickMenu(k: Kit, p: { id: string; options: readonly Opt[]; value: string; open: boolean; letter?: string; onToggle: () => unknown; onPick: (v: string) => unknown }) {
  const d = k.Dropdown({ id: p.id, value: p.value, options: [...p.options], open: p.open, letter: p.letter, onToggle: p.onToggle, onPick: p.onPick })
  return <k.Box key={`menu:${p.id}`} position="relative" flexShrink={0}>{d.trigger}{d.menu}</k.Box>
}

// A priority drawn as bars, the most urgent with all filled, in its tone: shape and colour say it, the name goes to screen readers.
export function level(k: Kit, id: string, rank: number | null | undefined, alt: string) {
  return k.Level({ id, filled: filledOf(rank), of: LEVELS, role: ROLE_OF[toneOfRank(rank)], alt })
}

// A count of failing services: the priority's bars; the words go to screen readers and the terminal.
export function serviceCount(k: Kit, rank: number | null, n: number) {
  return level(k, `services:${rank}`, rank, plural(n, `${rankName(rank)} service`))
}

// A paused schedule, said in a pane's header: resuming it is in Config.
export function pausedNote(k: Kit, pausedAt: string | null | undefined) {
  if (!pausedAt) return null
  return (
    <k.Box key="paused" flexDirection="row" columnGap={1} alignItems="center">
      {k.Icon({ id: 'paused', name: 'pause', alt: 'Scheduled runs paused', role: 'warning', glyph: '' })}
      {k.Tag({ id: 'paused-text', text: 'Schedule paused', tone: 'warning', emphasis: 'plain' })}
    </k.Box>
  )
}

// The engine's Button has no disabled state: while its part runs, a plain line takes its place.
export function refreshLine(k: Kit, part: Part | 'all', busy: Part | 'all' | null, since: string | null, onRefresh: () => unknown) {
  if (busy === part) {
    return (
      <k.Box key={part === 'all' ? 'refreshing' : `refreshing:${part}`} flexShrink={0} flexDirection="row" columnGap={1}>
        <k.Text dimColor>Refreshing</k.Text><k.Text dimColor>{`since ${since ? time(since) : 'now'}`}</k.Text>
      </k.Box>
    )
  }
  return k.Action({ id: part === 'all' ? 'refresh' : `refresh:${part}`, label: 'Refresh', icon: 'refresh', role: 'info', letter: 'refresh', onPress: onRefresh })
}

// While a menu is open, a transparent button behind it covers the pane: a press anywhere else closes the menu.
// The pane's root Box needs `position="relative"`; the menu's own box is positioned and later, so it draws above.
export function dismiss(k: Kit, open: string, close: () => unknown) {
  if (!open) return null
  return (
    <k.Box key="dismiss" position="absolute" top={0} left={0} right={0} bottom={0}>
      <k.Button key="dismiss-button" plain fill label="Close menu" onPress={close}><k.Text color="transparent">{' '}</k.Text></k.Button>
    </k.Box>
  )
}
