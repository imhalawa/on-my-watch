// Compositions several panes share: parts of the kit put together, nothing host-specific.
import type { Kit } from '../kit'
import type { Part } from '../../types'
import { PRIORITY_NAMES, ROLE_OF, plural, time, toneOfRank } from './format'

export type Opt = { value: string; label: string }

// A dropdown: its trigger, and under it the menu while it is the one open. The terminal steps to the next value.
export function pickMenu(k: Kit, p: { id: string; options: readonly Opt[]; value: string; open: boolean; letter?: string; onToggle: () => unknown; onPick: (v: string) => unknown }) {
  const d = k.Dropdown({ id: p.id, value: p.value, options: [...p.options], open: p.open, letter: p.letter, onToggle: p.onToggle, onPick: p.onPick })
  return <k.Box key={`menu:${p.id}`} position="relative" flexShrink={0}>{d.trigger}{d.menu}</k.Box>
}

// A count of failing services: a service icon in the priority's tone; the words go to screen readers and the terminal.
export function serviceCount(k: Kit, rank: number | null, n: number) {
  const name = rank ? PRIORITY_NAMES[rank - 1]! : 'none'
  return k.Icon({ id: `services:${rank}`, name: 'project', role: ROLE_OF[toneOfRank(rank)], alt: plural(n, `${name} service`), glyph: name })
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
  return k.Action({ id: part === 'all' ? 'refresh' : `refresh:${part}`, label: 'Refresh', icon: 'refresh', letter: 'refresh', onPress: onRefresh })
}

// A 1px horizontal rule the width of its parent: a wide drawing clipped by a 1px-high box. Veneer's Divider is vertical.
// shortcut: the 4000px drawing caps the width; ask Veneer for a horizontal Divider.
export function rule(k: Kit, id: string) {
  const { ink, size } = k.tokens
  // The terminal draws no shapes: a line of box characters, cut at its width.
  if (!k.can.draw) return <k.Text key={`rule:${id}`} dimColor wrap="truncate-end">{'─'.repeat(200)}</k.Text>
  return (
    <k.Box key={`rule:${id}`} flexShrink={0} height={1 / 18} overflow="hidden" marginTop={0.5}>
      <k.Svg source={`<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="1"><rect width="4000" height="${size.rule}" fill="${ink.borderStrong}"/></svg>`} alt="" width={4000} height={1} />
    </k.Box>
  )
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
