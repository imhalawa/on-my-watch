// The Watch pane's latest run: a header, the filters, one card per name and environment. A function of the kit and
// plain data, so the pane and Veneer's Storybook draw the same thing.
import type { Kit } from '../kit'
import type { Part, Problem, Result } from '../../types'
import { RANKS, ROLE_OF, charted, entryKey, fromStart, nameOf, priorityIcon, plural, refreshed, sinceText, spanText, time, toneOfRank } from './format'
import { type Opt, pausedNote, refreshLine, serviceCount } from './shared'

export type WatchProps = {
  /** The run to draw, already narrowed by the filters. */
  r: Result
  /** An older run opened from History: its header says when it ran, and offers the way back. */
  archived?: boolean
  busy: Part | 'all' | null
  since: string | null
  pausedAt?: string | null
  windows: Opt[]; window: string
  priorities: Opt[]; priority: string
  names: Opt[]; name: string
  envs: Opt[]; env: string
  /** Entry keys whose notifications are off. */
  quiet: string[]
  /** Entry keys whose Chart is open under the row. */
  expanded?: string[]
  /** The columns the pane has, when the host says; a view of the kit alone assumes a wide one. */
  columns?: number
  on: {
    /** A choice in the dropdown `id`: window, priorities, names or envs. */
    pick: (id: string, value: string) => unknown
    refresh: (part: Part | 'all') => unknown
    history: () => unknown
    back: () => unknown
    toggle: (p: Problem) => unknown
    expand?: (key: string) => unknown
    investigate: (p: Problem) => unknown
    open: (href: string) => unknown
    signIn: () => unknown
  }
}

// Columns the header needs to hold the counts, the window and the three filters (short names), the time and the icons on one line.
const HEADER_COLUMNS = 88
const WARN_AT = 0.8

// Space between two blocks, a Box height since the host rounds fractional padding down: half a line, 9px to 10px.
const gap = (k: Kit, id: string) => <k.Box key={`gap:${id}`} height={0.5} flexShrink={0} />

// One query as the data of a MetricRows row: Veneer draws it and lines its columns up with the other rows of the list.
export function metricRow(k: Kit, card: string, p: Problem, look: { off: boolean; open: boolean; same?: { alert: string; since: string }; allNew?: boolean }, on: WatchProps['on']) {
  const key = `${card}:${p.label}@${p.env}`
  const t = p.trend
  const tone = toneOfRank(p.priority)
  // Every colour of a row follows its priority: High in danger, Medium in warning, Low muted. A value under the line is neutral; from 80% of it up the line takes the priority's colour.
  const lineRole = ROLE_OF[tone]
  const nearRole = tone === 'danger' ? 'warning' as const : lineRole
  const direction = p.raw == null || t?.previous == null ? null : p.raw > t.previous ? 'up' as const : p.raw < t.previous ? 'down' as const : 'flat' as const
  // The signed change against the previous run: shown next to the arrow and said in its alt text.
  const delta = direction && direction !== 'flat' ? `${p.raw! > t!.previous! ? '+' : ''}${+(p.raw! - t!.previous!).toFixed(2)}` : undefined
  const since = sinceText(p) === look.same?.since ? undefined : sinceText(p) || undefined
  const values = t?.values ?? []
  const bell = p.notify === false
    ? k.Icon({ id: `quiet:${key}`, name: 'bell-off', alt: 'notifications off in the config', glyph: 'quiet', layout: { paddingX: 'xs' } })
    : k.IconButton({ id: `bell:${entryKey(p)}`, icon: look.off ? 'bell-off' : 'bell', role: look.off ? 'muted' : 'text', alt: look.off ? 'notifications off' : 'notifications on', onPress: () => on.toggle(p) })
  return {
    id: key,
    leading: k.Icon({ id: `type:${key}`, name: p.source === 'logs' ? 'log' : p.source, role: ROLE_OF[tone], alt: p.source, glyph: '' }),
    count: { text: p.value, href: p.link, onOpen: on.open },
    label: p.label,
    priority: { icon: priorityIcon(p.priority), role: ROLE_OF[tone], text: nameOf(p) },
    env: p.env,
    alert: p.alert === look.same?.alert ? undefined : p.alert || undefined,
    // The mark Veneer offers for the kind of query: a gauge for a current value, the zoned sparkline for a series of counts.
    chart: p.threshold == null ? undefined : p.source === 'metrics' && p.raw != null
      ? k.Gauge({ id: `gauge:${key}`, value: p.raw, limit: p.threshold, alt: `${p.label} is ${p.raw}, limit ${p.threshold}`, role: lineRole })
      : charted(p) ? k.Sparkline({
        id: `spark:${key}`, values: fromStart(values), threshold: p.threshold, role: 'muted', direction: 'above',
        zones: [{ from: p.threshold * WARN_AT, role: nearRole }, { from: p.threshold, role: lineRole }], domain: [0, p.threshold * 1.5],
        alt: `${p.label} over the last ${plural(values.length, 'run')}`, width: 96,
      }) : undefined,
    since: t?.isNew && !look.allNew ? 'new' : since,
    trend: direction ? { direction, alt: (direction === 'up' ? 'up since the last run' : direction === 'down' ? 'down since the last run' : 'the same as the last run') + (delta ? ` (${delta})` : ''), delta, role: lineRole } : undefined,
    actions: <k.Box key={`actions:${key}`} flexDirection="row" columnGap={1} alignItems="center">{bell}{k.IconButton({ id: `inv:${entryKey(p)}`, icon: 'investigate', role: 'text', alt: 'Investigate', onPress: () => on.investigate(p) })}</k.Box>,
    chevron: { open: look.open, onToggle: () => on.expand?.(entryKey(p)) },
    detail: look.open && values.length > 0 ? k.Chart({
      id: `chart:${key}`, title: 'runs', values, limit: p.threshold ?? undefined,
      // Each run coloured by how close it got: neutral under 80% of the line, then the row's priority colour.
      roles: p.threshold == null ? undefined : values.map(v => (v == null ? undefined : v >= p.threshold! ? lineRole : v >= p.threshold! * WARN_AT ? nearRole : 'muted')),
      from: `-${values.length} runs`, to: 'now',
      alt: `${p.label} over the last ${plural(values.length, 'run')}${p.threshold == null ? '' : `, limit ${p.threshold}`}`,
    }) : undefined,
  }
}

export function WatchView(k: Kit, p: WatchProps) {
  const { Box, Text } = k
  const { color } = k.tokens
  const { r, on } = p
  const narrow = k.breakpoint === 'narrow'
  // A side pane of about 28 columns: the detail takes two lines so the since and the threshold stay whole.
  // Wide rows also say since when and what they read; below that the label keeps the room.
  const wide = k.breakpoint === 'wide'
  // The host draws the control, its menu and where it opens.
  const picker = (id: string, _letter: string, options: Opt[], value: string) => (
    <Box key={`dropdown:${id}`} flexShrink={0}>{k.Dropdown({ id, value, options, onPick: (v: string) => on.pick(id, v) })}</Box>
  )
  const refresh = (part: Part | 'all') => refreshLine(k, part, p.busy, p.since, () => on.refresh(part))
  const back = k.Action({ id: 'back', label: '← Latest', letter: 'back', onPress: on.back })

  // One card per name, its services under it, the environment on each row; the most urgent first, a query without
  // priority after all that have one.
  const rank = (q: Problem) => (q.priority == null ? Number.MAX_SAFE_INTEGER : q.priority)
  // Within a priority the bigger count first: it is the one to open first.
  const bigger = (a: Problem, b: Problem) => (b.raw ?? 0) - (a.raw ?? 0)
  const cards: Problem[][] = [...r.problems.reduce((all, q) => all.set(q.name, [...(all.get(q.name) ?? []), q]), new Map<string, Problem[]>()).values()]
    .map(list => [...list].sort((a, b) => rank(a) - rank(b) || bigger(a, b) || a.env.localeCompare(b.env) || a.label.localeCompare(b.label)))
  // What every row says is said once, under the header, instead of on each row: a value shared by more than one row.
  const shared = (of: (q: Problem) => string) => {
    const seen = new Map<string, number>()
    for (const q of r.problems) if (of(q)) seen.set(of(q), (seen.get(of(q)) ?? 0) + 1)
    const [top] = [...seen.entries()].sort((a, b) => b[1] - a[1])
    return top && top[1] > 1 ? top[0] : ''
  }
  const same = { alert: shared(q => q.alert ?? ''), since: shared(sinceText) }
  // Every query new, as after a reset: said once under the header, not as a tag on each row.
  const allNew = r.problems.length > 1 && r.problems.every(q => q.trend?.isNew)
  // The filters share the header's line once it has room for the counts, the four dropdowns, the time and the two icons.
  const headInline = wide || (p.columns ?? k.columns) >= HEADER_COLUMNS
  const sameNote = [same.alert && `Alert line ${same.alert}`, same.since && `over it ${same.since}`, allNew ? 'all new' : ''].filter(Boolean).join('  ')
  cards.sort((a, b) => rank(a[0]!) - rank(b[0]!) || bigger(a[0]!, b[0]!) || a[0]!.name.localeCompare(b[0]!.name))
  // Every row of the pane is built once, so each list can share one column grid with all the others through `align`.
  const lists = cards.map(list => ({
    list, id: `card:${list[0]!.name}`,
    services: [...new Set(list.map(q => q.service ?? ''))].map(service => ({
      service,
      rows: list.filter(q => (q.service ?? '') === service)
        .map(q => metricRow(k, `card:${list[0]!.name}:${service}`, q, { off: p.quiet.includes(entryKey(q)), open: (p.expanded ?? []).includes(entryKey(q)), same, allNew }, on)),
    })),
  }))
  const everyRow = lists.flatMap(c => c.services.flatMap(s => s.rows))

  return (
    <Box flexDirection="column">
      {r.setup?.filter(s => s.tool === 'pup').map(s => (
        <Box key={`setup:${s.tool}`} flexDirection="row" flexWrap="wrap" columnGap={2} alignItems="center">
          {k.Notice({ id: `setup:${s.tool}`, tone: 'warning', text: s.fix })}
          {s.need === 'login' && k.Action({ id: 'signin:pup', label: 'Sign in', onPress: on.signIn })}
        </Box>
      ))}
      {p.archived
        ? (
          <Box key="archived" flexDirection="row" justifyContent="space-between" columnGap={1}>
            <Box flexDirection="row" columnGap={1}>
              <Text {...k.tokens.type.caption} dimColor>{`Run ${r.checkedAt ? time(r.checkedAt) : ''}`}</Text>
              {r.span && <Text {...k.tokens.type.caption} dimColor>{spanText(r.span)}</Text>}
            </Box>
            {back}
          </Box>
        )
        : (
          // Line one: what the last check found, History and Refresh; line two: what to show and check.
          <Box key="watch" flexDirection="column">
            <Box key="header" flexDirection="row" flexWrap="wrap" justifyContent="space-between" alignItems="center" columnGap={2} rowGap={1} paddingX={1}>
              <Box flexDirection="row" flexShrink={1} minWidth={0} columnGap={1} rowGap={1} alignItems="center" flexWrap={narrow ? 'wrap' : undefined}>
                <Box key="status" flexShrink={0}>
                {!r.checkedAt
                  ? <Text {...k.tokens.type.caption} dimColor>not checked yet</Text>
                  : r.status === 'failed'
                    ? k.Tag({ id: 'failed', text: 'check failed', tone: 'danger', emphasis: 'plain' })
                    : r.problems.some(q => (q.priority ?? 9) <= 2)
                      // How many services each urgent priority has failing, the most urgent first; the lowest level stays in the rows.
                      ? <Box key="counts" flexDirection="row" columnGap={2} alignItems="center">
                        {RANKS.filter(rk => rk <= 2).map(rk => [rk, r.problems.filter(q => (q.priority ?? null) === rk).length] as const)
                          .filter(([, n]) => n > 0)
                          .map(([rk, n]) => (
                            <Box key={`count:${rk}`} flexDirection="row" columnGap={1} alignItems="center">
                              {serviceCount(k, rk, n)}<Text {...k.tokens.type.caption} bold color={k.tokens.color[ROLE_OF[toneOfRank(rk)]]}>{String(n)}</Text>
                            </Box>
                          ))}
                      </Box>
                      : <Text {...k.tokens.type.caption} dimColor>{r.problems.length ? 'Nothing urgent' : 'Checked'}</Text>}
                </Box>
                {picker('window', 'window', p.windows, p.window)}
                {headInline && [picker('priorities', 'priorities', p.priorities, p.priority), picker('names', 'names', p.names, p.name), picker('envs', 'envs', p.envs, p.env)]}
                {r.checkedAt && wide && <Text key="checked" {...k.tokens.type.caption} dimColor>{refreshed(r.checkedAt)}</Text>}
              </Box>
              <Box flexDirection="row" columnGap={1} alignItems="center" flexShrink={0} flexGrow={1} justifyContent={wide ? 'flex-end' : 'space-between'}>
                {/* In a side pane the time shares the line the two icons are on, instead of taking one of its own. */}
                {r.checkedAt && !wide && <Text key="checked" {...k.tokens.type.caption} dimColor>{refreshed(r.checkedAt)}</Text>}
                <Box key="header-actions" flexDirection="row" columnGap={1} alignItems="center">
                  {pausedNote(k, p.pausedAt)}
                  {k.Action({ id: 'history', label: 'History', icon: 'history', role: 'info', letter: 'history', onPress: on.history })}
                  {refresh('watch')}
                </Box>
              </Box>
            </Box>
            {!headInline && <>
              {gap(k, 'filters')}
              <Box key="filters" flexDirection="row" flexWrap="wrap" columnGap={1} rowGap={1} alignItems="center" paddingX={1}>
                {picker('priorities', 'priorities', p.priorities, p.priority)}
                {picker('names', 'names', p.names, p.name)}
                {picker('envs', 'envs', p.envs, p.env)}
              </Box>
            </>}
          </Box>
        )}

      {sameNote && <>{gap(k, 'same-above')}<Box key="same" paddingX={1}><Text {...k.tokens.type.caption} dimColor wrap="truncate-end">{sameNote}</Text></Box></>}
      {gap(k, 'cards')}
      {/* Nothing crossed a line: say so in the middle of where the cards would be. */}
      {r.checkedAt && r.status !== 'failed' && cards.length === 0 && k.Notice({ id: 'clear', tone: 'success', title: 'All clear', text: 'No query crossed its alert line' })}
      {lists.map(({ list, id, services }, i) => {
        const first = list[0]!
        // A card: its name on a band of its own, then a heading per service and a row per query, with space between the rows.
        // One inset for the band, the headings and the rows, so they share a left and a right edge with the header.
        return (
          <Box key={id} flexDirection="column" paddingX={1}>
            {i > 0 && gap(k, `above:${id}`)}
            <Box key={`band:${id}`} flexDirection="column" backgroundColor={color.panel}>
              <Box key={`band-top:${id}`} height={0.25} flexShrink={0} />
              <Box key={`title-pad:${id}`} paddingX={1}><Text key={`title:${id}`} {...k.tokens.type.caption} bold>{first.name}</Text></Box>
              <Box key={`band-bottom:${id}`} height={0.25} flexShrink={0} />
            </Box>
            <Box key={`inner:${id}`} flexDirection="column">
              {/* Every row list sits under its service heading, so every card has the same depth; only a service named like the card is left out, it would repeat it. */}
              {services.map(({ service, rows }) => (
                <Box key={`svc:${id}:${service}`} flexDirection="column">
                  {gap(k, `svc-gap:${id}:${service}`)}
                  {service && service !== first.name && <Text key={`svc-name:${id}:${service}`} {...k.tokens.type.caption} dimColor wrap="truncate-end">{service}</Text>}
                  {k.MetricRows({ id: `rows:${id}:${service}`, align: everyRow, rows })}
                </Box>
              ))}
            </Box>
          </Box>
        )
      })}

      {r.errors.map(err => <Text key={`error:${err}`} {...k.tokens.type.caption} dimColor wrap="truncate-end">{err}</Text>)}
    </Box>
  )
}
