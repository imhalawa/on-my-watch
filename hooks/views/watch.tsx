// The Watch pane's latest run: a header, the filters, one card per name and environment. A function of the kit and
// plain data, so the pane and Veneer's Storybook draw the same thing.
import type { Kit } from '../kit'
import type { Part, Problem, Result } from '../../types'
import { RANKS, ROLE_OF, charted, entryKey, fromStart, nameOf, plural, refreshed, sinceText, spanText, time, toneOfRank, when } from './format'
import { type Opt, dismiss, level, pausedNote, refreshLine, serviceCount } from './shared'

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
  /** The columns the pane has, when the host says; a view of the kit alone assumes a wide one. */
  columns?: number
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
// Medium has room for one line too, with a shorter name column.
const MEDIUM_NAME_CELLS = 20
const INLINE_COLUMNS = 72
// The four pickers share the header's line only from here; below it the three filters take a row of their own.
const HEADER_COLUMNS = 96
const ALERT_CELLS = 6
// An environment such as `Legacy production` is about 16 characters: a medium row keeps room for it.
const MEDIUM_ENV_CELLS = 12
const WARN_AT = 0.8
// The chart below medium, in px: also the width the `new` tag's slot keeps, so the columns after it stay put.
const CHART_SMALL = 50
const TIGHT_COLUMNS = 32
// Where an open menu starts, in cells from the pane's top left: under its trigger. With the four pickers on one row they sit
// side by side; below that the window is on the first row and the filters on their own row.
const MENU_AT: Record<string, { top: number; left: number }> = { window: { top: 1.5, left: 13 }, priorities: { top: 1.5, left: 29 }, names: { top: 1.5, left: 44 }, envs: { top: 1.5, left: 58 } }
// The cells the value's link takes at the start of a row's name column.
const REF_CELLS = 5
const SLOT_CELLS: Record<string, number> = { priorities: 11, names: 12, envs: 9 }
const SLOT_LEFT: Record<string, number> = { priorities: 0, names: 12, envs: 25 }
const menuAt = (id: string, inline: boolean, tight: boolean, narrow: boolean) => {
  const at = MENU_AT[id] ?? { top: 1.5, left: 0 }
  if (inline) return at
  // Medium: the filters sit in slots of fixed width, so a menu opens under its own trigger. Narrower they wrap and the menus open at the left edge.
  // Measured in the app: a line is 18px, the header's first row 24px, so the filters' row ends about 3 lines down.
  if (!narrow) return { top: id === 'window' ? 1.5 : 3, left: id === 'window' ? 13 : 1 + (SLOT_LEFT[id] ?? 0) }
  return { top: id === 'window' ? 1.5 : tight ? (id === 'envs' ? 9.8 : 7.5) : 5.3, left: 0 }
}
// Cells a row's detail loses to the card's padding and the type icon beside it.
const DETAIL_INSET = 2
const TREND_CELLS = 26
const SINCE_CELLS = 11
const MEDIUM_TREND_CELLS = 10
const MEDIUM_SINCE_CELLS = 10

// Space between two blocks, a Box height since the host rounds fractional padding down: half a line, 9px to 10px.
const gap = (k: Kit, id: string) => <k.Box key={`gap:${id}`} height={0.5} flexShrink={0} />

// One query over its line: its priority, the value as a link to Datadog, its label and alert line; under it what it
// reads, the chart, since when and up or down; the bell and Investigate at the end.
export function queryRow(k: Kit, card: string, p: Problem, look: { narrow: boolean; wide: boolean; inline: boolean; tight: boolean; off: boolean; columns: number; same?: { alert: string; since: string }; slots?: { trend: boolean; alert: boolean; since: boolean }; fit?: { name: number; env: number }; allNew?: boolean }, on: WatchProps['on']) {
  const { color } = k.tokens
  const key = `${card}:${p.label}@${p.env}`
  const t = p.trend
  const tone = toneOfRank(p.priority)
  const flowing = look.narrow || look.tight
  // Up or down against the last run: what an on-call glance needs, not the threshold it crossed.
  // Flat is said too: no arrow would read as no data.
  const moved = p.raw == null || t?.previous == null ? null
    : p.raw > t.previous ? ['↑', color.text] as const : p.raw < t.previous ? ['↓', color.success] as const : ['→', color.muted] as const
  const since = sinceText(p) === look.same?.since ? '' : sinceText(p)
  // The environment first, in a column of its own width, so it lines up down every card.
  const bars = <k.Box key={`level:${key}`} flexShrink={0}>{level(k, `level:${key}`, p.priority, `${nameOf(p)} priority`)}</k.Box>
  const envCell = <k.Box key={`env:${key}`} width={flowing ? undefined : look.fit?.env ?? (look.wide ? ENV_CELLS : MEDIUM_ENV_CELLS)} flexShrink={flowing ? 1 : 0} minWidth={0}><k.Text dimColor wrap="truncate-end">{p.env}</k.Text></k.Box>
  // One slot for the chart or `new`, so the words after it start at the same x on every row.
  const trend = (
    <k.Box key={`trend:${key}`} width={flowing ? undefined : look.wide ? TREND_CELLS : MEDIUM_TREND_CELLS} flexShrink={0} flexDirection="row" alignItems="center">
      {t?.isNew && !look.allNew && k.Tag({ id: `new:${key}`, text: 'new', tone: 'muted', emphasis: 'plain' })}
      {/* On a panel and 24px tall, so a small rise still reads against the threshold line. */}
      {charted(p) && <k.Box key={`chart:${key}`} flexShrink={0} backgroundColor={color.panel}>{k.Sparkline({
        id: `spark:${key}`, values: fromStart(t!.values), role: p.threshold == null ? 'text' : 'success',
        threshold: p.threshold ?? undefined,
        // The same scale in every chart, so the line sits at the same height and runs compare.
        domain: p.threshold == null ? undefined : [0, Math.max(p.threshold * 1.5, ...t!.values)],
        // Normal under 80% of the line, a warning from there, an error past it: the colour says how close the run got.
        zones: p.threshold == null ? undefined : [{ from: p.threshold * WARN_AT, role: 'warning' }, { from: p.threshold, role: 'danger' }],
        alt: `${p.label} over the last ${plural(t!.values.length, 'run')}`, width: flowing ? CHART_SMALL : look.wide ? 200 : 72, height: 24,
      })}</k.Box>}
    </k.Box>
  )
  // The dashed line in the chart is the threshold; its words sit right after it.
  const over = <k.Box key={`alert:${key}`} flexShrink={look.tight ? 1 : 0} minWidth={0}><k.Text dimColor wrap="truncate-end">{p.alert === look.same?.alert ? '' : p.alert}</k.Text></k.Box>
  const sinceSlot = <k.Box key={`since-slot:${key}`} width={flowing ? undefined : look.wide ? SINCE_CELLS : MEDIUM_SINCE_CELLS} flexShrink={look.tight ? 1 : 0}>{since && <k.Text key={`since:${key}`} dimColor wrap="truncate-end">{since}</k.Text>}</k.Box>
  const arrow = moved && !charted(p) && <k.Text key={`moved:${key}`} color={moved[1]}>{moved[0]}</k.Text>
  const bell = p.notify === false
    ? k.Icon({ id: `quiet:${key}`, name: 'bell-off', alt: 'notifications off in the config', glyph: 'quiet', layout: { paddingX: 'xs' } })
    : k.IconButton({ id: `bell:${entryKey(p)}`, icon: look.off ? 'bell-off' : 'bell', role: look.off ? 'muted' : 'success', alt: look.off ? 'notifications off' : 'notifications on', onPress: () => on.toggle(p) })
  const actions = <k.Box key={`actions:${key}`} flexDirection="row" columnGap={1} alignItems="center">{bell}{k.IconButton({ id: `inv:${entryKey(p)}`, icon: 'investigate', role: 'info', alt: 'Investigate', onPress: () => on.investigate(p) })}</k.Box>
  const overArrow = <k.Box key={`over-arrow:${key}`} width={flowing ? undefined : ALERT_CELLS + 2} flexDirection="row" columnGap={1} flexShrink={flowing ? 1 : 0} minWidth={0}>{over}{arrow}</k.Box>
  // Medium and wide have the room for one line. Narrower, the pieces flow and wrap where the width ends, so nothing is cut and no
  // column stays empty; in a side pane the buttons are the last piece of the flow instead of a column of their own.
  const detail = flowing ? (
    // Three fixed lines. A side pane: the name; priority and environment with the buttons at the right edge; the chart, threshold
    // and since. Narrow: the buttons stay beside the name, the chart takes the right end of line two, the rest is line three.
    // The detail takes the row's whole width (the row less its type icon and padding), so the right edge is the same on every row.
    <k.Box key={`detail:${key}`} flexDirection="column" width={look.columns - DETAIL_INSET}>
      <k.Box flexDirection="row" columnGap={1} alignItems="center" justifyContent="space-between" flexGrow={1}>
        <k.Box flexDirection="row" columnGap={1} alignItems="center" flexShrink={1} minWidth={0}>{bars}{envCell}</k.Box>
        {look.tight ? actions : trend}
      </k.Box>
      <k.Box key={`detail-mid:${key}`} height={0.25} flexShrink={0} />
      <k.Box flexDirection="row" flexWrap="wrap" columnGap={1} alignItems="center">{look.tight && trend}{overArrow}{sinceSlot}</k.Box>
    </k.Box>
  ) : (
    // A column no row of the run fills (an archived run has no charts) is left out, and the others take its room.
    // As tall as the buttons at its end (24px, a line being 18px), so their hover highlight is not cut when no chart makes the row taller.
    <k.Box key={`detail:${key}`} flexDirection="row" columnGap={look.wide ? 2 : 1} alignItems="center" height={24 / 18}>{bars}{envCell}{(look.slots?.trend ?? true) && trend}{(look.slots?.alert ?? true) && overArrow}{(look.slots?.since ?? true) && sinceSlot}</k.Box>
  )
  return k.TreeRow({
    id: `q:${key}`, name: p.label, depth: 0, selected: false,
    // `leading` is a 16px status icon in TreeRow: each priority has its own shape, so colour is never the only cue, and its name is the icon's alt.
    leading: k.Icon({ id: `type:${key}`, name: p.source === 'logs' ? 'log' : p.source, role: ROLE_OF[tone], alt: p.source, glyph: '' }),
    ref: { text: p.value, role: 'info', href: p.link, onOpen: on.open },
    // Wide: one line, with a fixed name column so the environment, chart and since start at the same x on every row.
    // Medium and narrow: the detail goes under the name, where it can't be cut or push the name into a wrap.
    detail, detailPlacement: look.inline ? 'inline' : 'below', nameWidth: look.inline ? look.fit?.name ?? (look.wide ? NAME_CELLS : MEDIUM_NAME_CELLS) : undefined,
    // The value is what the owner scans for: a column of its own width, in the text colour, bold.
    // In a side pane the detail starts at the row's left edge and no chevron slot is kept: every pixel goes to the information.
    compact: true, detailAlign: 'start', reserve: { chevron: false, meta: false },
    refWidth: look.tight ? 3 : look.narrow ? 4 : 5, refEmphasis: 'strong',
    // In a side pane the buttons end the detail line instead: beside the name they would wrap it.
    // In a side pane the buttons go on the chart's line: beside the name they would push it under its count.
    reveal: look.tight ? undefined : { pinned: true, slots: 2, children: actions },
  })
}

export function WatchView(k: Kit, p: WatchProps) {
  const { Box, Text } = k
  const { color } = k.tokens
  const { r, on } = p
  const narrow = k.breakpoint === 'narrow'
  // A side pane of about 28 columns: the detail takes two lines so the since and the threshold stay whole.
  const tight = narrow && (p.columns ?? k.columns) < TIGHT_COLUMNS
  // Wide rows also say since when and what they read; below that the label keeps the room.
  const wide = k.breakpoint === 'wide'
  const inline = wide || (!narrow && (p.columns ?? k.columns) >= INLINE_COLUMNS)
  const headInline = (p.columns ?? k.columns) >= HEADER_COLUMNS
  // The host has no z-index and paints in tree order, so an open menu is drawn last, at the root's end, where its trigger is.
  const menus = new Map<string, unknown>()
  const picker = (id: string, letter: string, options: Opt[], value: string) => {
    const d = k.Dropdown({ id, value, options, open: p.open === id, letter, at: menuAt(id, headInline, tight, narrow), onToggle: () => on.menu(id), onPick: (v: string) => on.pick(id, v) })
    menus.set(id, d.menu)
    return <Box key={`menu:${id}`} position="relative" flexShrink={0} width={!headInline && !narrow ? SLOT_CELLS[id] : undefined}>{d.trigger}</Box>
  }
  const refresh = (part: Part | 'all') => refreshLine(k, part, p.busy, p.since, () => on.refresh(part))
  const back = k.Action({ id: 'back', label: '← Latest', letter: 'back', onPress: on.back })

  // One card per name, its services under it, the environment on each row; the most urgent first, a query without
  // priority after all that have one.
  const rank = (q: Problem) => (q.priority == null ? Number.MAX_SAFE_INTEGER : q.priority)
  const cards: Problem[][] = [...r.problems.reduce((all, q) => all.set(q.name, [...(all.get(q.name) ?? []), q]), new Map<string, Problem[]>()).values()]
    .map(list => [...list].sort((a, b) => rank(a) - rank(b) || a.env.localeCompare(b.env) || a.label.localeCompare(b.label)))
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
  const alertOf = (q: Problem) => (q.alert === same.alert ? '' : q.alert ?? '')
  const slots = {
    trend: r.problems.some(q => charted(q) || (q.trend?.isNew && !allNew)),
    alert: r.problems.some(q => alertOf(q) || (q.raw != null && q.trend?.previous != null && !charted(q))),
    since: r.problems.some(q => sinceText(q) && sinceText(q) !== same.since),
  }
  // Columns as wide as the longest label and environment this run has, not the most any could have: the room goes to the rest.
  const longest = (of: (q: Problem) => string) => Math.max(0, ...r.problems.map(q => of(q).length))
  const fit = {
    name: Math.min(wide ? NAME_CELLS : MEDIUM_NAME_CELLS, Math.max(12, longest(q => q.label) + 1 + REF_CELLS)),
    env: Math.min(slots.trend || slots.since ? (wide ? ENV_CELLS : MEDIUM_ENV_CELLS) : 22, Math.max(8, longest(q => q.env) + 1)),
  }
  const sameNote = [same.alert, same.since, allNew ? 'all new' : ''].filter(Boolean).join('  ')
  cards.sort((a, b) => rank(a[0]!) - rank(b[0]!) || a[0]!.name.localeCompare(b[0]!.name))

  return (
    <Box flexDirection="column" position="relative">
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
            <Box key="header" flexDirection="row" flexWrap="wrap" justifyContent="space-between" alignItems="center" columnGap={2} rowGap={1} paddingX={1}>
              <Box flexDirection="row" flexShrink={1} minWidth={0} columnGap={1} rowGap={1} alignItems="center" flexWrap={headInline ? undefined : 'wrap'}>
                {!r.checkedAt
                  ? <Text dimColor>not checked yet</Text>
                  : r.status === 'failed'
                    ? k.Tag({ id: 'failed', text: 'check failed', tone: 'danger', emphasis: 'plain' })
                    : r.problems.some(q => (q.priority ?? 9) <= 2)
                      // How many services each urgent priority has failing, the most urgent first; the lowest level stays in the rows.
                      ? <Box key="counts" flexDirection="row" columnGap={2} alignItems="center">
                        {RANKS.filter(rk => rk <= 2).map(rk => [rk, r.problems.filter(q => (q.priority ?? null) === rk).length] as const)
                          .filter(([, n]) => n > 0)
                          .map(([rk, n]) => (
                            <Box key={`count:${rk}`} flexDirection="row" columnGap={1} alignItems="center">
                              {serviceCount(k, rk, n)}<Text bold color={k.tokens.color[ROLE_OF[toneOfRank(rk)]]}>{String(n)}</Text>
                            </Box>
                          ))}
                      </Box>
                      : <Text dimColor>{r.problems.length ? 'Nothing urgent' : 'Checked'}</Text>}
                {picker('window', 'window', p.windows, p.window)}
                {/* Wide, all four pickers fit one row; narrower, the three filters take a row of their own. */}
                {headInline && <>{picker('priorities', 'priorities', p.priorities, p.priority)}{picker('names', 'names', p.names, p.name)}{picker('envs', 'envs', p.envs, p.env)}</>}
                {r.checkedAt && wide && <Text key="checked" dimColor>{refreshed(r.checkedAt)}</Text>}
              </Box>
              <Box flexDirection="row" columnGap={1} alignItems="center" flexShrink={0} flexGrow={1} justifyContent={wide ? 'flex-end' : 'space-between'}>
                {/* In a side pane the time shares the line the two icons are on, instead of taking one of its own. */}
                {r.checkedAt && !wide && <Text key="checked" dimColor>{refreshed(r.checkedAt)}</Text>}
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

      {sameNote && <>{gap(k, 'same-above')}<Box key="same" paddingX={1}><Text dimColor wrap="truncate-end">{sameNote}</Text></Box></>}
      {gap(k, 'cards')}
      {/* Nothing crossed a line: say so in the middle of where the cards would be. */}
      {r.checkedAt && r.status !== 'failed' && cards.length === 0 && k.Notice({ id: 'clear', tone: 'success', title: 'All clear', text: 'No query crossed its alert line' })}
      {cards.map((list, i) => {
        const first = list[0]!
        const id = `card:${first.name}`
        // A card: its name on a band of its own, then a heading per service and a row per query, with space between the rows.
        return (
          <Box key={id} flexDirection="column">
            {i > 0 && gap(k, `above:${id}`)}
            <Box key={`band:${id}`} flexDirection="column" backgroundColor={color.panel}>
              <Box key={`band-top:${id}`} height={0.25} flexShrink={0} />
              <Box key={`title-pad:${id}`} paddingX={1}><Text key={`title:${id}`} bold>{first.name}</Text></Box>
              <Box key={`band-bottom:${id}`} height={0.25} flexShrink={0} />
            </Box>
            <Box key={`inner:${id}`} flexDirection="column" paddingX={1}>
              {/* A service heading only where the card has several: with one it repeats the card's name. */}
              {[...new Set(list.map(q => q.service ?? ''))].map((service, _at, services) => (
                <Box key={`svc:${id}:${service}`} flexDirection="column">
                  {gap(k, `svc-gap:${id}:${service}`)}
                  {service && services.length > 1 && <Text key={`svc-name:${id}:${service}`} dimColor wrap="truncate-end">{service}</Text>}
                  {list.filter(q => (q.service ?? '') === service).map((q, at) => (
                    <Box key={`slot:${id}:${service}:${q.label}@${q.env}`} flexDirection="column">
                      {gap(k, `row-gap:${id}:${service}:${q.label}@${q.env}`)}
                      {at > 0 && <>{k.Divider({ id: `row-rule:${id}:${service}:${q.label}@${q.env}`, direction: 'horizontal', variant: 'dashed', tone: 'strong' })}{gap(k, `row-rule-gap:${id}:${service}:${q.label}@${q.env}`)}</>}
                      {queryRow(k, `${id}:${service}`, q, { narrow, wide, inline, tight, columns: p.columns ?? k.columns, off: p.quiet.includes(entryKey(q)), same, slots, fit, allNew }, on)}
                    </Box>
                  ))}
                </Box>
              ))}
            </Box>
          </Box>
        )
      })}

      {r.errors.map(err => <Text key={`error:${err}`} dimColor wrap="truncate-end">{err}</Text>)}
      {/* After everything it can cover, before the menu: a press on anything else closes the menu. */}
      {dismiss(k, p.open, () => on.menu(p.open))}
      {menus.get(p.open)}
    </Box>
  )
}
