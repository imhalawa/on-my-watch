// The Watch pane's latest run: a header, the filters, one card per name and environment. A function of the kit and
// plain data, so the pane and Veneer's Storybook draw the same thing.
import type { Kit } from '../kit'
import type { Part, Problem, Result } from '../../types'
import { RANKS, ROLE_OF, charted, entryKey, fromStart, iconOfRank, nameOf, plural, refreshed, sinceText, spanText, time, toneOfRank, when } from './format'
import { type Opt, dismiss, pausedNote, pickMenu, refreshLine, serviceCount } from './shared'

export type WatchProps = {
  /** The run to draw, already narrowed by the filters. */
  r: Result
  /** An older run opened from History: its header says when it ran, and offers the way back. */
  archived?: boolean
  /** The dropdown whose menu is open, by id; empty for none. */
  open: string
  busy: Part | 'all' | null
  since: string | null
  pausedAt?: string | null
  windows: Opt[]; window: string
  priorities: Opt[]; priority: string
  names: Opt[]; name: string
  envs: Opt[]; env: string
  /** Entry keys whose notifications are off. */
  quiet: string[]
  on: {
    menu: (id: string) => unknown
    /** A choice in the dropdown `id`: window, priorities, names or envs. */
    pick: (id: string, value: string) => unknown
    refresh: (part: Part | 'all') => unknown
    history: () => unknown
    back: () => unknown
    toggle: (p: Problem) => unknown
    investigate: (p: Problem) => unknown
    open: (href: string) => unknown
    signIn: () => unknown
  }
}

// The environment's column, in cells; a longer name is cut.
const ENV_CELLS = 18
// The name column, in cells: the value, label and alert line.
const NAME_CELLS = 28

// Space between two blocks, a Box height since the host rounds fractional padding down: half a line, 9px to 10px.
const gap = (k: Kit, id: string) => <k.Box key={`gap:${id}`} height={0.5} flexShrink={0} />

// One query over its line: its priority, the value as a link to Datadog, its label and alert line; under it what it
// reads, the chart, since when and up or down; the bell and Investigate at the end.
export function queryRow(k: Kit, card: string, p: Problem, look: { narrow: boolean; wide: boolean; off: boolean }, on: WatchProps['on']) {
  const { color } = k.tokens
  const key = `${card}:${p.label}@${p.env}`
  const t = p.trend
  const tone = toneOfRank(p.priority)
  // Up or down against the last run: what an on-call glance needs, not the threshold it crossed.
  // Flat is said too: no arrow would read as no data.
  const moved = p.raw == null || t?.previous == null ? null
    : p.raw > t.previous ? ['↑', color.danger] as const : p.raw < t.previous ? ['↓', color.success] as const : ['→', color.muted] as const
  const since = sinceText(p)
  // The environment first, in a column of its own width, so it lines up down every card.
  const detail = (
    <k.Box key={`detail:${key}`} flexDirection="row" columnGap={2} alignItems="center">
      <k.Box key={`env:${key}`} width={look.wide ? ENV_CELLS : undefined} flexShrink={0}><k.Text dimColor wrap="truncate-end">{p.env}</k.Text></k.Box>
      {look.wide && k.Icon({ id: `source:${key}`, name: p.source === 'logs' ? 'log' : p.source, alt: p.source, glyph: '' })}
      {t?.isNew && k.Tag({ id: `new:${key}`, text: 'new', tone: 'info', emphasis: 'plain' })}
      {charted(p) && k.Sparkline({
        id: `spark:${key}`, values: fromStart(t!.values), role: ROLE_OF[tone],
        threshold: p.threshold ?? undefined,
        alt: `${p.label} over the last ${plural(t!.values.length, 'run')}`, width: look.wide ? 96 : look.narrow ? 40 : 80, height: 16,
      })}
      {since && <k.Text key={`since:${key}`} dimColor wrap="truncate-end">{since}</k.Text>}
      {moved && <k.Text key={`moved:${key}`} color={moved[1]}>{moved[0]}</k.Text>}
    </k.Box>
  )
  const bell = p.notify === false
    ? k.Icon({ id: `quiet:${key}`, name: 'bell-off', alt: 'notifications off in the config', glyph: 'quiet' })
    : k.IconButton({ id: `bell:${entryKey(p)}`, icon: look.off ? 'bell-off' : 'bell', alt: look.off ? 'notifications off' : 'notifications on', onPress: () => on.toggle(p) })
  return k.TreeRow({
    id: `q:${key}`, name: p.label, depth: 0, selected: false,
    // `leading` is a 16px status icon in TreeRow: each priority has its own shape, so colour is never the only cue, and its name is the icon's alt.
    leading: k.Icon({ id: `priority:${key}`, name: iconOfRank(p.priority), role: ROLE_OF[tone], alt: `${nameOf(p)} priority`, glyph: '' }),
    ref: { text: p.value, href: p.link, onOpen: on.open },
    count: p.alert,
    // Wide: one line, with a fixed name column so the environment, chart and since start at the same x on every row.
    // Medium and narrow: the detail goes under the name, where it can't be cut or push the name into a wrap.
    detail, detailPlacement: look.wide ? 'inline' : 'below', nameWidth: look.wide ? NAME_CELLS : undefined,
    reveal: { pinned: true, slots: 2, children: <k.Box key={`actions:${key}`} flexDirection="row" columnGap={1} alignItems="center">{bell}{k.IconButton({ id: `inv:${entryKey(p)}`, icon: 'investigate', alt: 'Investigate', onPress: () => on.investigate(p) })}</k.Box> },
  })
}

export function WatchView(k: Kit, p: WatchProps) {
  const { Box, Text } = k
  const { r, on } = p
  const narrow = k.breakpoint === 'narrow'
  // Wide rows also say since when and what they read; below that the label keeps the room.
  const wide = k.breakpoint === 'wide'
  const picker = (id: string, letter: string, options: Opt[], value: string) =>
    pickMenu(k, { id, options, value, letter, open: p.open === id, onToggle: () => on.menu(id), onPick: v => on.pick(id, v) })
  const refresh = (part: Part | 'all') => refreshLine(k, part, p.busy, p.since, () => on.refresh(part))
  const back = k.Action({ id: 'back', label: '← Latest', letter: 'back', onPress: on.back })

  // One card per name, its services under it, the environment on each row; the most urgent first, a query without
  // priority after all that have one.
  const rank = (q: Problem) => (q.priority == null ? Number.MAX_SAFE_INTEGER : q.priority)
  const cards: Problem[][] = [...r.problems.reduce((all, q) => all.set(q.name, [...(all.get(q.name) ?? []), q]), new Map<string, Problem[]>()).values()]
    .map(list => [...list].sort((a, b) => rank(a) - rank(b) || a.env.localeCompare(b.env) || a.label.localeCompare(b.label)))
  cards.sort((a, b) => rank(a[0]!) - rank(b[0]!) || a[0]!.name.localeCompare(b[0]!.name))

  return (
    <Box flexDirection="column" position="relative">
      {dismiss(k, p.open, () => on.menu(p.open))}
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
              <Text dimColor>{`Run ${r.checkedAt ? time(r.checkedAt) : ''}`}</Text>
              {r.span && <Text dimColor>{spanText(r.span)}</Text>}
            </Box>
            {back}
          </Box>
        )
        : (
          // Line one: what the last check found, History and Refresh; line two: what to show and check.
          <Box key="watch" flexDirection="column">
            <Box key="header" flexDirection="row" flexWrap="wrap" justifyContent="space-between" alignItems="center" columnGap={2}>
              <Box flexDirection="row" flexShrink={1} minWidth={0} columnGap={1} alignItems="center" flexWrap="wrap">
                {!r.checkedAt
                  ? <Text dimColor>not checked yet</Text>
                  : r.status === 'failed'
                    ? k.Tag({ id: 'failed', text: 'check failed', tone: 'danger', emphasis: 'plain' })
                    : r.problems.length
                      // How many services each priority has failing, the most urgent first.
                      ? <Box key="counts" flexDirection="row" columnGap={2} alignItems="center">
                        {[...RANKS, null].map(rk => [rk, r.problems.filter(q => (q.priority ?? null) === rk).length] as const)
                          .filter(([, n]) => n > 0)
                          .map(([rk, n]) => (
                            <Box key={`count:${rk}`} flexDirection="row" columnGap={1} alignItems="center">
                              {serviceCount(k, rk, n)}<Text bold color={k.tokens.color[ROLE_OF[toneOfRank(rk)]]}>{String(n)}</Text>
                            </Box>
                          ))}
                      </Box>
                      : <Text dimColor>Checked</Text>}
                {picker('window', 'window', p.windows, p.window)}
                {r.checkedAt && <Text key="checked" dimColor>{wide ? refreshed(r.checkedAt) : when(r.checkedAt)}</Text>}
              </Box>
              <Box flexDirection="row" columnGap={2} alignItems="center" flexShrink={0} flexGrow={1} justifyContent="flex-end">
                {pausedNote(k, p.pausedAt)}
                {k.Action({ id: 'history', label: 'History', icon: 'history', letter: 'history', onPress: on.history })}
                {refresh('watch')}
              </Box>
            </Box>
 {gap(k, 'filters')}
            <Box key="filters" flexDirection="row" flexWrap="wrap" columnGap={1} alignItems="center">
              {picker('priorities', 'priorities', p.priorities, p.priority)}
              {picker('names', 'names', p.names, p.name)}
              {picker('envs', 'envs', p.envs, p.env)}
            </Box>
          </Box>
        )}

      {gap(k, 'cards')}
      {/* Nothing crossed a line: say so in the middle of where the cards would be. */}
      {r.checkedAt && r.status !== 'failed' && cards.length === 0 && k.Notice({ id: 'clear', tone: 'success', title: 'All clear', text: 'No query crossed its alert line' })}
      {cards.map((list, i) => {
        const first = list[0]!
        const id = `card:${first.name}`
        // A card: the name with its most urgent priority and how many queries are over, then a heading per service and
        // a row per query. No outline: the divider above it sets a card apart.
        return (
          <Box key={id} flexDirection="column">
            {i > 0 && <>{gap(k, `above:${id}`)}{k.Divider({ id: `rule:${id}`, direction: 'horizontal' })}{gap(k, `below:${id}`)}</>}
            <Box key={`head:${id}`} flexDirection="row" alignItems="center" columnGap={2}>
              <Box key={`title:${id}`} flexGrow={1} minWidth={0}><Text bold>{first.name}</Text></Box>
              <Box key={`card-tags:${id}`} flexDirection="row" columnGap={2} alignItems="center" flexShrink={0}>
                {/* Words, not boxed tags: the worst priority in its tone, the count dim. */}
                <Text key={`${id}:priority`} color={k.tokens.color[ROLE_OF[toneOfRank(first.priority)]]}>{nameOf(first)}</Text>
                <Text key={`${id}:count`} dimColor>{plural(list.length, 'alert')}</Text>
              </Box>
            </Box>
            {/* Every service gets its heading, one query or many, so every card reads the same way. */}
            {[...new Set(list.map(q => q.service ?? ''))].map(service => (
              <Box key={`svc:${id}:${service}`} flexDirection="column" paddingTop={0}>
                {service && <Text key={`svc-name:${id}:${service}`} bold dimColor wrap="truncate-end">{service}</Text>}
                {list.filter(q => (q.service ?? '') === service).map(q => queryRow(k, `${id}:${service}`, q, { narrow, wide, off: p.quiet.includes(entryKey(q)) }, on))}
              </Box>
            ))}
          </Box>
        )
      })}

      {r.errors.map(err => <Text key={`error:${err}`} dimColor wrap="truncate-end">{err}</Text>)}
    </Box>
  )
}
