// The History pane: past runs, newest first, grouped by day. A function of the kit and plain data, like the Watch view.
import type { Kit } from '../kit'
import { RANKS, ROLE_OF, day, plural, priorityIcon, rankName, time, toneOfRank } from './format'
import { pager } from './shared'

export type HistoryRun = {
  id: number
  checkedAt: string
  status: string
  reason?: string | null
  problems: number
  labels?: { label: string; count: number; priority: number | null }[]
  span?: { from: string; to: string }
}

export type HistoryProps = {
  runs: HistoryRun[]
  columns?: number
  page: number
  pages: number
  on: { select: (id: number) => unknown; page: (n: number) => unknown; back: () => unknown }
}

const minutes = (span?: { from: string; to: string }) => (span ? Math.round((Date.parse(span.to) - Date.parse(span.from)) / 60000) : 0)
const lasted = (n: number) => (n >= 60 && n % 60 === 0 ? `${n / 60} h` : `${n} min`)
const TIME_CELLS = 6

export function HistoryView(k: Kit, p: HistoryProps) {
  const { Box, Text } = k
  const { color } = k.tokens
  const back = k.Action({ id: 'back', label: '← Latest', letter: 'back', onPress: p.on.back })
  // Runs that all checked the same stretch say it once under the title, not on every row.
  const spans = new Set(p.runs.filter(r => r.status !== 'failed' && r.span).map(r => minutes(r.span)))
  const same = spans.size === 1 ? [...spans][0]! : 0
  // Beside the title while there is room; a side pane puts it on its own line, where it is not cut.
  const stacked = (p.columns ?? k.columns) < 40
  const note = <Text key="note" {...k.tokens.type.caption} dimColor>{`each checked ${lasted(same)}`}</Text>
  const row = (run: HistoryRun) => {
    const failed = run.status === 'failed'
    const own = !failed && run.span && minutes(run.span) !== same ? lasted(minutes(run.span)) : ''
    const counts = failed
      ? [{ icon: 'fail', role: 'danger' as const, text: 'failed' }]
      : !run.problems
        ? [{ icon: 'check', role: 'success' as const, text: 'clear' }]
        : RANKS.flatMap(rank => {
          const n = (run.labels ?? []).filter(l => l.priority === rank).reduce((sum, l) => sum + l.count, 0)
          return n > 0 ? [{ icon: priorityIcon(rank), role: ROLE_OF[toneOfRank(rank)], text: String(n), alt: plural(n, `${rankName(rank)} service`), glyph: rankName(rank) }] : []
        })
    return k.TreeRow({
      id: `run:${run.id}`, name: time(run.checkedAt), depth: 0, selected: false, compact: true, reserve: { chevron: false, meta: false },
      onSelect: () => p.on.select(run.id), counts,
      detail: failed && run.reason ? <Box key={`why:${run.id}`} width={(p.columns ?? k.columns) - 4}><Text {...k.tokens.type.caption} dimColor>{run.reason}</Text></Box> : own ? <Text {...k.tokens.type.caption} dimColor>{own}</Text> : undefined,
      detailPlacement: failed ? 'below' : 'inline', nameWidth: TIME_CELLS,
    })
  }
  return (
    <Box flexDirection="column">
      <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={1} paddingX={1}>
        <Box flexDirection="row" columnGap={1} alignItems="center" flexShrink={1} minWidth={0}>
          <Text {...k.tokens.type.caption} bold>History</Text>
          {same > 0 && !stacked && note}
        </Box>
        {back}
      </Box>
      {same > 0 && stacked && <Box key="note-row" paddingX={1}>{note}</Box>}
      {p.runs.length === 0 && <Box paddingX={1}><Text {...k.tokens.type.caption} dimColor>No runs yet.</Text></Box>}
      {p.runs.map((run, i) => (
        <Box key={`run-block:${run.id}`} flexDirection="column">
          {(i === 0 || day(run.checkedAt) !== day(p.runs[i - 1]!.checkedAt)) && (
            <Box key={`day:${run.checkedAt}`} flexDirection="column" backgroundColor={color.panel} marginTop={i === 0 ? 0.5 : 0.5}>
              <Box key={`day-top:${run.id}`} height={0.25} flexShrink={0} />
              <Box key={`day-pad:${run.id}`} paddingX={1}><Text {...k.tokens.type.caption} bold>{day(run.checkedAt)}</Text></Box>
              <Box key={`day-bottom:${run.id}`} height={0.25} flexShrink={0} />
            </Box>
          )}
          <Box key={`run-pad:${run.id}`} paddingX={1}>{row(run)}</Box>
        </Box>
      ))}
      <Box key={"pager-gap"} height={0.5} flexShrink={0} />
      {pager(k, 'history-page', p.page, p.pages, p.on.page)}
    </Box>
  )
}
