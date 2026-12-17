// The Pull requests pane: the pull requests of the span, grouped by whom they wait on. A function of the kit and plain data.
import type { Kit } from '../kit'
import type { PullRequest, Result, Tone } from '../../types'
import { ROLE_OF, plural, refreshed } from './format'
import { PAGE, pager, pausedNote, refreshLine } from './shared'

// A pull request's state as GitHub gives it: Closed is closed without merging.
export const STATES = [
  { value: 'open', label: 'Open' },
  { value: 'merged', label: 'Merged' },
  { value: 'closed', label: 'Closed' },
] as const

export function age(iso: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000))
  return minutes < 60 ? `${minutes}m` : minutes < 1440 ? `${Math.round(minutes / 60)}h` : `${Math.round(minutes / 1440)}d`
}

export const DAY = 86_400_000

export const SPANS = [
  { value: 'today', label: 'Today', since: () => new Date().setHours(0, 0, 0, 0) },
  { value: '3d', label: 'Last 3 days', since: () => Date.now() - 3 * DAY },
  { value: 'week', label: 'Last week', since: () => Date.now() - 7 * DAY },
  { value: 'month', label: 'Last month', since: () => Date.now() - 30 * DAY },
]

// A pull request idle this many days has stalled: its idle time turns amber.
export const STALE_DAYS = 7
// Whose move it is on an open pull request, and in which tone.
export function waitingOn(pr: PullRequest, me: string | null): readonly [string, Tone] | null {
  const pending = (pr.reviewers ?? []).filter(r => r.review === 'pending').map(r => r.login)
  if (pr.conflicts) return ['Conflicts', 'warning']
  if (pr.review === 'CHANGES_REQUESTED') return ['Changes requested', 'danger']
  if (pr.draft) return ['Draft', 'muted']
  if (pr.review === 'APPROVED' && pr.ci !== 'failing') return ['Ready to merge', 'success']
  if (me && pending.includes(me)) return ['Waiting on you', 'info']
  if (pending.length) return [`Waiting on ${pending[0]}${pending.length > 1 ? ` +${pending.length - 1}` : ''}`, 'muted']
  return ['Waiting on review', 'muted']
}
// Open and on you: your review is asked for, or it is yours and changes were asked for or CI is red.
export const needsYou = (pr: PullRequest, me: string | null) => !!me && (pr.state ?? 'OPEN') === 'OPEN' && (
  (pr.reviewers ?? []).some(r => r.review === 'pending' && r.login === me)
  || (pr.author === me && (pr.review === 'CHANGES_REQUESTED' || pr.ci === 'failing')))
// A PR opened in the last day gets the "new" mark.
export const isNew = (pr: PullRequest) => Date.now() - new Date(pr.createdAt).getTime() < DAY

// When a PR last moved: closed ones when they closed, open ones when last updated.
export const moved = (pr: PullRequest) => pr.closedAt ?? pr.updatedAt ?? pr.createdAt
export const freshest = (a: PullRequest, b: PullRequest) => moved(b).localeCompare(moved(a))

// PRs active in the span, grouped by repo; repos and PRs freshest first.
export function repos(prs: PullRequest[], chosen: string, bots: string[], state: string) {
  const since = (SPANS.find(s => s.value === chosen) ?? SPANS[1]!).since()
  // Runs stored before `state` existed held open PRs only.
  const inState = prs.filter(pr => (pr.state ?? 'OPEN') === state.toUpperCase())
  const fresh = inState
    .filter(pr => new Date(moved(pr)).getTime() >= since)
    // gh names bot accounts app/<name>; the config names them bare, in any case.
    .filter(pr => !bots.includes(pr.author?.replace(/^app\//, '').toLowerCase() ?? ''))
    .sort(freshest)
  const byRepo = new Map<string, PullRequest[]>()
  for (const pr of fresh) byRepo.set(pr.repo, [...(byRepo.get(pr.repo) ?? []), pr])
  return { groups: [...byRepo], shown: fresh.length }
}

// A pull request's CI: the icon's tone and the word the terminal writes.
export const CI = { passing: ['success', 'ci ok'], failing: ['danger', 'ci failing'], running: ['warning', 'ci running'] } as const

export type PrsProps = {
  r: Result | null
  span: string
  state: string
  noBots: boolean
  /** Bot logins, lower case, hidden while `noBots`. */
  bots: string[]
  grouped: boolean
  page: number
  pictures: Record<string, string>
  pausedAt?: string | null
  busy: 'watch' | 'pull_requests' | 'all' | null
  since: string | null
  columns?: number
  on: {
    open: (url: string) => unknown
    span: (v: string) => unknown
    state: (v: string) => unknown
    grouping: () => unknown
    bots: () => unknown
    page: (n: number) => unknown
    refresh: () => unknown
  }
}

export function PrsView(k: Kit, p: PrsProps) {
  const { Box, Text } = k
  const { r } = p
  const chosen = p.span
  const { state, grouped, noBots, pictures } = p
  const prs = r?.pullRequests ?? []
  const prGroups = repos(prs, chosen, noBots ? p.bots : [], state)
  const narrow = k.breakpoint === 'narrow'
  // The desktop app stops redrawing a pane whose tree grows past what it takes, so the list draws a page at a time, freshest first.
  const pages = Math.max(1, Math.ceil(prGroups.shown / PAGE))
  const page = Math.min(p.page, pages)
  const drawn = new Set(prGroups.groups.flatMap(([, list]) => list).sort(freshest).slice((page - 1) * PAGE, page * PAGE))
  const cards = (grouped ? prGroups.groups : [['', prGroups.groups.flatMap(([, list]) => list).sort(freshest)] as const])
    .map(([repo, list]) => [repo, list.filter(pr => drawn.has(pr))] as const)
  const me = r?.viewer ?? null
  const { color } = k.tokens
  // A pull request as two lines: its code, title and state, and who it waits on; then its author, size, how long
  // it has been idle and its open threads, with CI and reviewers at the right edge.
  const row = (pr: PullRequest) => {
  const open = (pr.state ?? 'OPEN') === 'OPEN'
  const fresh = isNew(pr) && open
  const who = (pr.author ?? '').replace(/^app\//, '')
    // The author's profile on the same GitHub the PR is on; a bot's is under /apps.
  const host = pr.url.split('/').slice(0, 3).join('/')
  const profile = `${host}/${pr.bot || pr.author?.startsWith('app/') ? 'apps/' : ''}${who}`
  const key = `pr:${pr.repo}#${pr.number}`
  const status = open ? waitingOn(pr, me) : null
  const reviewers = pr.reviewers ?? []
  const idleDays = (Date.now() - new Date(pr.updatedAt).getTime()) / 86_400_000
  const chip = status && <Box key={`status:${key}`} flexShrink={0}>{k.Tag({ id: `status:${key}`, text: status[0], tone: status[1], emphasis: 'plain' })}</Box>
  const checks = [
      pr.ci && <Box key={`ci:${key}`} flexShrink={0}>{k.Icon({ id: `ci:${key}`, name: 'dot', role: ROLE_OF[CI[pr.ci][0]], alt: `CI ${pr.ci}`, glyph: CI[pr.ci][1] })}</Box>,
      reviewers.length > 0 && (
        <Box key={`reviewers:${key}`} flexDirection="row" flexWrap="wrap" columnGap={k.can.draw ? 0 : 1}>
          {reviewers.map(rv => k.Avatar({ id: `rev:${key}:${rv.login}`, login: rv.login, review: rv.review, picture: pictures[rv.login] }))}
        </Box>
      ),
    ]
    // The facts under the title in one flowing line; the chip of whose move it is, with CI and reviewers, ends the row.
    const facts = (
      <Box key={`facts:${key}`} flexDirection="row" flexWrap="wrap" columnGap={1} alignItems="center">
        {fresh && k.Tag({ id: `new:${key}`, text: pr.draft ? 'new draft' : 'new', tone: pr.draft ? 'muted' : 'info', emphasis: 'plain' })}
        {!grouped && <Text {...k.tokens.type.caption} dimColor>{pr.repo.split('/').pop()}</Text>}
        {who && (k.can.draw ? <k.Link href={profile} label={who} /> : <Text>{who}</Text>)}
        {pr.files != null && <Text {...k.tokens.type.caption} dimColor>{plural(pr.files, 'file')}</Text>}
        {pr.files != null && <Text {...k.tokens.type.caption} color={color.success}>{`+${pr.additions ?? 0}`}</Text>}
        {pr.files != null && <Text {...k.tokens.type.caption} color={color.danger}>{`−${pr.deletions ?? 0}`}</Text>}
        {open
          // Idle a week or more: the review has stalled.
          ? <Text {...k.tokens.type.caption} color={idleDays >= STALE_DAYS ? color.warning : undefined} dimColor={idleDays < STALE_DAYS}>{`idle ${age(pr.updatedAt)}`}</Text>
          : <Text {...k.tokens.type.caption} dimColor>{`${pr.state === 'MERGED' ? 'merged' : 'closed'} ${age(moved(pr))} ago`}</Text>}
        {(pr.threads ?? 0) > 0 && <>{k.Icon({ id: `threads:${key}`, name: 'comment', alt: 'open threads', glyph: '' })}<Text {...k.tokens.type.caption} dimColor>{k.can.draw ? String(pr.threads) : plural(pr.threads!, 'open thread')}</Text></>}
        {chip}
      </Box>
    )
    return k.TreeRow({
      id: key, name: pr.title, depth: 0, selected: false, compact: true, reserve: { chevron: false, meta: false },
      ref: { text: `#${pr.number}`, role: 'info', href: pr.url, onOpen: p.on.open }, refWidth: 4,
      detail: facts, detailPlacement: 'below', detailAlign: 'start',
      reveal: { pinned: true, slots: 2, children: <Box key={`checks:${key}`} flexDirection="row" flexWrap="wrap" columnGap={1} alignItems="center">{checks}</Box> },
    })
  }
  // A name with how many it holds.
  const band = (key: string, name: string, count: number) => (
    <Box key={key} flexDirection="row" columnGap={1} alignItems="center">
      <Text {...k.tokens.type.caption} bold wrap="truncate-end">{name}</Text>
      {k.Tag({ id: `${key}:count`, text: String(count), tone: 'muted', emphasis: 'count' })}
    </Box>
  )
  const cardsOf = (list: PullRequest[]) => (grouped
    ? [...new Set(list.map(pr => pr.repo))].map(repo => [repo, list.filter(pr => pr.repo === repo)] as const)
    : [['', list] as const])
    .filter(([, l]) => l.length > 0)
    .map(([repo, l]) => (
      <Box key={`group:${repo || 'all'}`} flexDirection="column">
        {grouped && (
          <Box key={`band:${repo}`} flexDirection="column" backgroundColor={color.panel}>
            <Box key={`band-top:${repo}`} height={0.25} flexShrink={0} />
            <Box key={`band-pad:${repo}`} paddingX={1} flexDirection="row" columnGap={1} alignItems="center">
              <Text {...k.tokens.type.caption} bold wrap="truncate-end">{repo.split('/').pop()}</Text>
              {k.Tag({ id: `repo:${repo}:count`, text: String(prGroups.groups.find(([x]) => x === repo)?.[1].length ?? l.length), tone: 'muted', emphasis: 'count' })}
            </Box>
            <Box key={`band-bottom:${repo}`} height={0.25} flexShrink={0} />
          </Box>
        )}
        <Box key={`rows:${repo}`} flexDirection="column" paddingX={1} rowGap={0.5}>{l.map(row)}</Box>
      </Box>
    ))
  const shown = cards.flatMap(([, list]) => list)
  // Open ones split by whether they need you; merged and closed ones need nobody.
  const sections = state === 'open'
    ? [['you', 'Needs you', shown.filter(pr => needsYou(pr, me))], ['rest', 'Everyone else', shown.filter(pr => !needsYou(pr, me))]] as const
    : [['all', '', shown]] as const

  return (
    <Box flexDirection="column" rowGap={1}>
      {r?.setup?.filter(s => s.tool === 'gh').map(s => k.Notice({ id: `setup:${s.tool}`, tone: 'warning', text: s.fix }))}
      {/* Line one: how many over which span, when, then Refresh; line two: what to show. */}
      <Box key="prs" flexDirection="row" flexWrap="wrap" justifyContent="space-between" alignItems="center" columnGap={2}>
        <Box flexDirection="row" flexShrink={1} minWidth={0} flexWrap="wrap" columnGap={1} alignItems="center">
          {r?.prsCheckedAt
            ? [
              <Text key="count" {...k.tokens.type.caption} bold>{`${prGroups.shown} ${state}`}</Text>,
              <Box key="span" flexShrink={0}>{k.Switcher({ id: 'span', options: SPANS, value: chosen, onChange: p.on.span })}</Box>,
              !narrow && <Text key="when" {...k.tokens.type.caption} dimColor>{refreshed(r.prsCheckedAt)}</Text>,
            ]
            : <Text {...k.tokens.type.caption} dimColor>not checked yet</Text>}
        </Box>
        <Box flexDirection="row" columnGap={2} alignItems="center" flexShrink={0} flexGrow={1} justifyContent="flex-end">
          {pausedNote(k, p.pausedAt)}
          {refreshLine(k, 'pull_requests', p.busy, p.since, p.on.refresh)}
        </Box>
      </Box>
      <Box key="filters" flexDirection="row" flexWrap="wrap" columnGap={2} rowGap={1} alignItems="center">
        {k.Switcher({ id: 'state', options: STATES, value: state, onChange: p.on.state })}
        {k.Chips({
          id: 'toggles',
          chips: [
            { id: 'grouping', label: narrow ? 'By repository' : 'Group by repository', active: grouped, onToggle: p.on.grouping, letter: 'grouping' },
            { id: 'bots', label: 'Hide bots', active: noBots, onToggle: p.on.bots, letter: 'bots' },
          ],
        })}
      </Box>
      {(r?.prErrors ?? []).map(err => <Text key={`error:${err}`} {...k.tokens.type.caption} dimColor wrap="truncate-end">{err}</Text>)}
      {sections.filter(([, , list]) => list.length > 0).map(([key, title, list]) => (
        <Box key={`section:${key}`} flexDirection="column" rowGap={0.5}>
          {title && band(`head:${key}`, title, list.length)}
          {cardsOf(list)}
        </Box>
      ))}
      {pager(k, 'prs-page', page, pages, p.on.page)}
    </Box>
  )
}
