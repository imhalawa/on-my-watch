// Compositions several panes share: parts of the kit put together, nothing host-specific.
import type { Kit } from '../kit'
import type { Part } from '../../types'
import { ROLE_OF, plural, priorityIcon, rankName, time, toneOfRank } from './format'

export type Opt = { value: string; label: string }


// A priority as its own icon in its tone; the name goes to screen readers and the terminal.
export function level(k: Kit, id: string, rank: number | null | undefined, alt: string) {
  return k.Icon({ id, name: priorityIcon(rank), role: ROLE_OF[toneOfRank(rank)], alt, glyph: rankName(rank) })
}

// A count of failing services: the priority's icon.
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
  return k.Action({ id: part === 'all' ? 'refresh' : `refresh:${part}`, label: 'Refresh', icon: 'refresh', role: 'info', letter: 'refresh', onPress: onRefresh })
}


// Page numbers under a long list: ‹ 1 2 3 … 10 ›, the page shown as the main button. Nothing for one page.
export function pager(k: Kit, key: string, page: number, pages: number, go: (n: number) => unknown) {
  if (pages <= 1) return null
  const shown = pages <= 7 ? Array.from({ length: pages }, (_, i) => i + 1)
    : [...new Set([1, page - 1, page, page + 1, pages].filter(n => n >= 1 && n <= pages))].sort((a, b) => a - b)
  const items: unknown[] = []
  if (page > 1) items.push(k.Action({ id: `${key}-prev`, label: '‹', onPress: () => go(page - 1) }))
  shown.forEach((n, i) => {
    if (i > 0 && n - shown[i - 1]! > 1) items.push(<k.Text key={`${key}-gap:${n}`} dimColor>…</k.Text>)
    items.push(k.Action({ id: `${key}:${n}`, label: String(n), primary: n === page, onPress: () => go(n) }))
  })
  if (page < pages) items.push(k.Action({ id: `${key}-next`, label: '›', onPress: () => go(page + 1) }))
  return <k.Box key={`${key}-pager`} flexDirection="row" columnGap={1} alignItems="center">{items}</k.Box>
}

// Rows drawn per page. The desktop app stops drawing a pane whose tree grows past what it takes: 60 closed pull
// requests with their reviewers' pictures drew, 90 did not, nor one repository's 142 queries in Config.
export const PAGE = 30

// Vertical space of exact pixels: an Svg sizes exactly, where a Box's fractional height and padding are rounded by the host.
export const px = (k: Kit, id: string, height: number) => !k.can.draw ? null : (
  <k.Svg key={`px:${id}`} source={`<svg xmlns="http://www.w3.org/2000/svg" width="1" height="${height}"/>`} alt="" width={1} height={height} />
)
