import { expect, mock, test as plain } from 'claude-code/testing'

// Veneer's invisible press targets leave spaces and a line break in a container's text, so every text query lets `.` cross them.
const dotAll = (query: any) => (query?.text instanceof RegExp && !query.text.flags.includes('s') ? { ...query, text: new RegExp(query.text.source, `${query.text.flags}s`) } : query)
const loose = (ui: any) => Object.create(ui, {
  find: { value: (query: any, ...rest: unknown[]) => ui.find(dotAll(query), ...rest) },
  findAll: { value: (query: any, ...rest: unknown[]) => ui.findAll(dotAll(query), ...rest) },
})
const test = (name: string, run: ($: any, on: any) => unknown) => plain(name, ($: any, on: any) => run(Object.create($, {
  ui: { value: Object.create($.ui, { mount: { value: async (...args: unknown[]) => loose(await $.ui.mount(...args)) } }) },
}), on))

// The clock time the row shows for an ISO stamp, in this machine's zone.
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })

// Today at 09:04, so a row's since reads as a time alone.
const SINCE = new Date(new Date().setHours(9, 4, 0, 0)).toISOString()
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
// An open PR, last updated and created the given hours ago.
const pr = (repo: string, number: number, title: string, author: string, updated: number, created: number, review: string | null) => ({
  name: repo.endsWith('checkout-api') ? 'API' : 'Worker', repo, number, title, author,
  bot: author.startsWith('app/'), draft: false, review, state: 'OPEN', ci: null as string | null,
  createdAt: hoursAgo(created), updatedAt: hoursAgo(updated), url: `https://github.com/${repo}/pull/${number}`,
})

const problem = (name: string, service: string, env: string, label: string, priority: number | null, source: string, value: string, alert: string, more = {}) => ({
  name, service, repo: 'acme/checkout-api', env, label, priority, source, value, alert,
  link: `https://app.datadoghq.com/${encodeURIComponent(label)}`, query: `service:x ${label}`, notify: true, ...more,
})

const RESULT = {
  checkedAt: '2026-10-16T13:34:00+00:00',
  window: '1h',
  status: 'ok',
  errors: [],
  problems: [
    problem('API', 'Checkout', 'Production', 'Error logs', 1, 'logs', '72', 'above 20',
      { raw: 72, threshold: 20, trend: { values: [null, 48, 60, 72], since: SINCE, previous: 60, isNew: false } }),
    problem('API', 'Checkout', 'Production', 'Slow requests', 3, 'traces', '3.70s', 'above 2.00s',
      { raw: 3.7, trend: { values: [null, null, 3.7], since: '2026-10-16T13:34:00+00:00', previous: null, isNew: true } }),
    problem('Worker', 'Queue', 'Staging', 'Queue depth', 2, 'metrics', '540', 'above 500', { notify: false }),
  ],
  span: { from: '2026-10-16T12:34:00+00:00', to: '2026-10-16T13:34:00+00:00' },
  prsCheckedAt: '2026-10-16T13:40:00+00:00',
  viewer: 'max',
  prErrors: [],
  setup: [],
  pullRequests: [
    { ...pr('acme/checkout-api', 12, 'Retry failed orders', 'sam', 2, 2, 'APPROVED'), ci: 'failing', files: 14, additions: 610, deletions: 288, threads: 2,
      reviewers: [{ login: 'lee', review: 'approved' }, { login: 'max', review: 'pending' }] },
    pr('acme/checkout-api', 15, 'Bump the HTTP client', 'app/dependabot', 50, 240, 'REVIEW_REQUIRED'),
    pr('acme/checkout-worker', 7, 'Drain the retry queue', 'lee', 120, 200, null),
    { ...pr('acme/checkout-api', 9, 'Shipped retries', 'kim', 5, 90, 'APPROVED'), state: 'MERGED' },
    { ...pr('acme/checkout-api', 8, 'Dropped idea', 'kim', 30, 90, null), state: 'CLOSED' },
  ],
}

const PANE = {
  plugin: 'on-my-watch',
  surface: 'desktop',
  component: 'Pane',
  requestId: 'on-my-watch',
  props: { title: 'Watch', isFocused: false, bodyColumns: 100, placement: 'dock' },
} as const
const PRS = { ...PANE, requestId: 'on-my-watch-prs', props: { ...PANE.props, title: 'Pull requests' } } as const
const CONFIG = { ...PANE, requestId: 'on-my-watch-config', props: { ...PANE.props, title: 'Config' } } as const

// The engine beneath the mod: the checker process answering `latest` and `run`, the prompt, a desktop surface.
function world(on: any, latest: unknown, config: unknown = {}, env: Record<string, string> = { HOME: '/home/me', PATH: '/usr/bin' }, store: Record<string, unknown> = {}, clock?: number) {
  const seen = { opened: [] as string[], up: [] as string[], toasts: [] as string[], runs: [] as string[][], envs: [] as any[], submitted: [] as string[], commands: [] as string[], refuse: [] as string[], muted: false, quiet: [] as string[], saved: [] as any[], clock: undefined as any,
    schedule: { paused: null as string | null, schedule: '0 9-18 * * 1-5', next: '2026-10-19T19:00:00', own: [{ entry: 'API|Checkout|Production|Error logs', schedule: '*/15 9-18 * * 1-5' }] } }
  mock.store(on, store)
  on('session.start', async (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.attach', async (_: any, e: any) => ({ clientId: e.clientId }))
  on('session.surfaces', async () => ({ value: [] }))
  on('session.cwd', async () => ({ value: '/work' }))
  on('command.register', async (_: any, e: any) => ({ value: { command: e.name } }))
  // A test that moves time hands over where its clock starts; the rest never tick.
  if (clock === undefined) on('clock.every', async () => ({ value: { cancel: () => {} } }))
  else seen.clock = mock.clock(on, { now: clock })
  on('env.get', async (_: any, e: any) => ({ value: env[e.name] }))
  // The file as last saved, so a pane that reads it again after Save sees what was written.
  on('fs.read', async () => ({ value: JSON.stringify(seen.saved.at(-1) ?? config) }))
  on('process.run', async (_: any, e: any) => {
    seen.runs.push([...e.argv])
    if (seen.refuse.includes(e.argv[0])) return { value: { exitCode: 1, stdout: '', stderr: 'refused' } }
    seen.envs.push(e.init?.env ?? e.env)
    const command = e.argv.find((a: string) => ['latest', 'history', 'show', 'run', 'notifications', 'schedule', 'validate', 'config'].includes(a))
    if (command === 'validate') return { value: { exitCode: 0, stdout: 'config.json holds to the schema', stderr: '' } }
    if (command === 'config') {
      // The whole config on stdin; a site of "bad" or "many" stands for what the schema refuses, as does a short cron line.
      const sent = JSON.parse(e.init?.stdin ?? e.stdin ?? '{}')
      const refuse = (stderr: string) => ({ value: { exitCode: 1, stdout: '', stderr } })
      if (sent.site === 'bad') return refuse('config.site: must be a known Datadog site')
      if (sent.site === 'many') return refuse(Array.from({ length: 10 }, (_, i) => `config.repos[${i}]: wrong`).join('\n'))
      if (sent.schedule && sent.schedule.split(' ').length !== 5) return refuse(`config.schedule: '${sent.schedule}' is not a schedule: cron needs 5 fields, got ${sent.schedule.split(' ').length}`)
      seen.saved.push(sent)
      return { value: { exitCode: 0, stdout: JSON.stringify(sent), stderr: '' } }
    }
    if (command === 'schedule') {
      const [what, cron, entry] = e.argv.slice(e.argv.indexOf('schedule') + 1)
      if (what === 'pause') seen.schedule.paused = '2026-10-19T16:24:00+00:00'
      if (what === 'resume') seen.schedule.paused = null
      if (what === 'set') {
        if (cron.split(' ').length !== 5) return { value: { exitCode: 1, stdout: '', stderr: `'${cron}' is not a schedule: cron needs 5 fields, got ${cron.split(' ').length}` } }
        if (!entry) seen.schedule.schedule = cron
        else seen.schedule.own = seen.schedule.own.map(o => (o.entry === entry ? { ...o, schedule: cron } : o))
      }
      return { value: { exitCode: 0, stdout: JSON.stringify(seen.schedule), stderr: '' } }
    }
    if (command === 'notifications') {
      const [what, entry] = e.argv.slice(e.argv.indexOf('notifications') + 1)
      if (what === 'on' || what === 'off') seen.muted = what === 'off'
      if (what === 'quiet') seen.quiet = [...new Set([...seen.quiet, entry])]
      if (what === 'loud') seen.quiet = seen.quiet.filter((q: string) => q !== entry)
      return { value: { exitCode: 0, stdout: JSON.stringify({ muted: seen.muted, quiet: seen.quiet }), stderr: '' } }
    }
    const answer = command === 'latest' ? latest
      : command === 'history' ? [{ id: 8, checkedAt: '2026-10-16T12:30:00+00:00', status: 'failed', reason: 'Sign in to Datadog: pup auth login (Error: 401 Unauthorized)', problems: 0, labels: [] }, { id: 7, checkedAt: '2026-10-16T12:34:00+00:00', status: 'ok', problems: 3, labels: [{ label: 'Errors', count: 2, priority: 1, priorityName: 'P1' }, { label: 'Warnings', count: 1, priority: 2, priorityName: 'P2' }], span: { from: '2026-10-16T11:34:00+00:00', to: '2026-10-16T12:34:00+00:00' } }]
        : command === 'show' ? { ...(latest as any), checkedAt: '2026-10-16T12:34:00+00:00', problems: [(latest as any).problems[0]] }
          : {}
    return { value: { exitCode: 0, stdout: JSON.stringify(answer), stderr: '' } }
  })
  on('command.run', async (_: any, e: any) => {
    seen.commands.push(`/${e.command} ${e.args}`)
    return { text: '' }
  })
  on('prompt.submit', async (_: any, e: any) => {
    seen.submitted.push(e.text)
    return { text: e.text }
  })
  on('ui.open', async (_: any, e: any) => {
    seen.opened.push(e.id)
    if (!seen.up.includes(e.id)) seen.up.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.panes', async () => ({ value: seen.up.map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })) }))
  on('ui.close', async (_: any, e: any) => {
    seen.up = seen.up.filter(id => id !== e.id)
    return { value: undefined }
  })
  on('ui.toast', async (_: any, e: any) => {
    seen.toasts.push(e.text)
    return { value: undefined }
  })
  return seen
}

async function mounted($: any, on: any, latest: unknown = RESULT, pane: any = PANE, config: unknown = {}) {
  const seen = world(on, latest, config)
  await $.session.attach({ surface: 'desktop', clientId: 'desktop:default' })
  return { seen, ui: await $.ui.mount(pane) }
}

const WATCH_ID = 'on-my-watch', PRS_ID = 'on-my-watch-prs', CONFIG_ID = 'on-my-watch-config'

test('a session starting or a surface attaching opens no pane while none was left open', async ($, on) => {
  const { seen } = await mounted($, on)
  expect(seen.opened).toEqual([])
})

for (const [command, id] of [['on-my-watch:watch', WATCH_ID], ['watch', WATCH_ID], ['on-my-watch:prs', PRS_ID], ['on-my-watch:config', CONFIG_ID]] as const) {
  test(`/${command} opens its own pane, in front, and no other`, async ($, on) => {
    const seen = world(on, RESULT)
    await $.command.run({ command } as any)
    expect(seen.opened).toEqual([id])
  })
}

test('a pane turned off in the config does not open, and says so', async ($, on) => {
  const seen = world(on, RESULT, { panes: { pull_requests: false } })
  await $.command.run({ command: 'on-my-watch:prs' } as any)
  expect(seen.opened).toEqual([])
  expect(seen.toasts.join('\n')).toMatch(/turned off in the config/)
  await $.command.run({ command: 'on-my-watch:config' } as any)
  expect(seen.opened).toEqual([CONFIG_ID])
})

test('a new session opens the panes left open last time, and only those', async ($, on) => {
  const seen = world(on, RESULT, {}, undefined, { openPanes: [PRS_ID, CONFIG_ID] })
  await $.session.attach({ surface: 'desktop', clientId: 'desktop:default' })
  expect(seen.opened.sort()).toEqual([CONFIG_ID, PRS_ID])
  // Already up, a pane is not opened twice when another app attaches.
  await $.session.attach({ surface: 'desktop', clientId: 'desktop:second' })
  expect(seen.opened.sort()).toEqual([CONFIG_ID, PRS_ID])
})

test('the commands remember the panes they opened, so the next session opens them again', async ($, on) => {
  const seen = world(on, RESULT)
  await $.command.run({ command: 'on-my-watch:watch' } as any)
  await $.command.run({ command: 'on-my-watch:prs' } as any)
  // The next session, with nothing up yet.
  seen.up = []
  seen.opened = []
  await $.session.attach({ surface: 'desktop', clientId: 'desktop:next' })
  expect(seen.opened.sort()).toEqual([WATCH_ID, PRS_ID])
})

test('a remembered pane the config turned off stays closed', async ($, on) => {
  const seen = world(on, RESULT, { panes: { pull_requests: false } }, undefined, { openPanes: [WATCH_ID, PRS_ID] })
  await $.session.attach({ surface: 'desktop', clientId: 'desktop:default' })
  expect(seen.opened).toEqual([WATCH_ID])
})

test('one name in two environments is one card, with the environment on each row', async ($, on) => {
  const two = { ...RESULT, problems: [
    problem('Giftcard', 'Activation', 'Legacy production', 'Errors', 1, 'logs', '1682', 'above 19', { raw: 1682 }),
    problem('Giftcard', 'Activation', 'Production', 'Errors', 1, 'logs', '1682', 'above 19', { raw: 1682 }),
  ] }
  const { ui } = await mounted($, on, two)
  const cards = (await ui.findAll({ type: 'Box' })).map((b: any) => String(b.key)).filter(k => /^card:[^:]+$/.test(k))
  expect(cards).toEqual(['card:Giftcard'])
  expect(await ui.find({ key: ROW('Errors', 'Giftcard', 'Activation', 'Legacy production'), text: /Legacy production/ })).toBeDefined()
  expect(await ui.find({ key: ROW('Errors', 'Giftcard', 'Activation', 'Production'), text: /Production/ })).toBeDefined()
})

test('every priority level is named on its row; the header counts only the urgent ones', async ($, on) => {
  const all = { ...RESULT, problems: [1, 2, 3, 4, 5].map(n => problem(`Svc${n}`, 'Api', 'Production', `Label ${n}`, n, 'logs', String(n), 'above 1', { raw: n })) }
  const { ui } = await mounted($, on, all)
  // Low and below stay in the rows: the header says what needs attention.
  const counted = JSON.stringify((await ui.findAll({ key: 'counts' }))[0])
  expect(counted.match(/\d+ (High|Medium|Low|P4|P5) services?/g)).toEqual(['1 High service', '1 Medium service'])
  // Every priority is named on its row, so none is told apart by colour alone.
  const alts: string[] = []
  const shapes = new Set<string>()
  const walk = (n: any) => {
    if (n?.props?.alt && / priority$/.test(String(n.props.alt))) { alts.push(String(n.props.alt)); shapes.add(String(n.props.source).replace(/(stroke|fill)="#[0-9A-Fa-f]{6}"/g, '')) }
    ;(n?.children ?? []).forEach(walk)
  }
  for (const row of await ui.findAll({ type: 'Box' })) if (/^q:/.test(String((row as any).key))) walk(row)
  // Five levels, five different icons: no priority is told apart by colour alone.
  expect(shapes.size).toBe(5)
  expect(alts.map(a => a.replace(/^\w+, /, '')).sort()).toEqual(['High priority', 'Low priority', 'Medium priority', 'P4 priority', 'P5 priority'])
})

test('a row\'s chart draws its threshold line', async ($, on) => {
  const { ui } = await mounted($, on)
  const chart = JSON.stringify(await ui.findAll({ type: 'Svg' }))
  expect(chart).toContain('stroke-dasharray')
})

test('one card per name and environment, the most urgent first, a row per query over its line', async ($, on) => {
  const { ui } = await mounted($, on)
  // One icon and count per urgent priority, High first: 1 High, 1 Medium.
  const counted = (await ui.findAll({ key: 'counts' }))[0]
  // The count is of services, so its icon is a service in the priority's colour.
  expect(JSON.stringify(counted).match(/\d+ (High|Medium|Low) services?/g)).toEqual(['1 High service', '1 Medium service'])
  const cards = (await ui.findAll({ type: 'Box' })).map((b: any) => String(b.key)).filter(k => /^card:[^:]+$/.test(k))
  expect(cards).toEqual(['card:API', 'card:Worker'])
  // Watch cards carry no outline.
  expect((await ui.findAll({ key: 'card:API' }))[0].props.borderStyle).toBeUndefined()
  expect(await ui.find({ key: 'card:API', text: /API.*Error logs.*Production.*Slow requests.*Production/ })).toBeDefined()
  expect(await ui.find({ key: ROW('Error logs'), text: /72.*Error logs.*above 20/ })).toBeDefined()
})
test('priority, name and environment pickers narrow Watch; their choices come from the config', async ($, on) => {
  const config = { repos: [
    { repo: 'acme/api', name: 'API', queries: [{ service: 'Checkout', env: 'Production', priority: 1 }, { service: 'Checkout', env: 'Production', priority: 3 }] },
    { repo: 'acme/worker', name: 'Worker', queries: [{ service: 'Queue', env: 'Staging', priority: 2 }] },
    { repo: 'acme/search', name: 'Search', queries: [] }] }
  const { ui } = await mounted($, on, RESULT, PANE, config)
  expect(await optionsOf(ui, 'priorities')).toEqual(['All priorities', 'High', 'Medium', 'Low'])
  expect(await optionsOf(ui, 'names')).toEqual(['All repositories', 'API', 'Worker', 'Search'])
  expect(await optionsOf(ui, 'envs')).toEqual(['All environments', 'Production', 'Staging'])
  await choose(ui, 'priorities', 'Medium')
  expect(await ui.find({ key: 'card:API' })).toBeUndefined()
  expect(await ui.find({ key: 'card:Worker' })).toBeDefined()
  await choose(ui, 'priorities', '')
  await choose(ui, 'envs', 'Production')
  expect(await ui.find({ key: 'card:Worker' })).toBeUndefined()
  await choose(ui, 'envs', '')
  await choose(ui, 'names', 'Worker')
  expect(await ui.find({ key: 'card:API' })).toBeUndefined()
})
test('in a narrow pane a row keeps its controls and puts its last runs beneath', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, { ...PANE, props: { ...PANE.props, bodyColumns: 40 } })
  const row = (await ui.findAll({ key: ROW('Error logs') }))[0]
  expect(svgAlts(row)).toEqual(expect.arrayContaining(['notifications on', 'Investigate', 'Error logs over the last 4 runs']))
  expect(textOf(row)).toContain(`since ${clock(SINCE)}`)
})
test('every service gets its heading, even alone in its card with one query', async ($, on) => {
  const { ui } = await mounted($, on)
  expect(await ui.find({ key: 'svc:card:Worker:Queue' })).toBeDefined()
  expect(await ui.find({ key: ROW('Queue depth', 'Worker', 'Queue', 'Staging'), text: /540.*Queue depth.*above/ })).toBeDefined()
  expect(await ui.find({ key: 'svc:card:API:Checkout' })).toBeDefined()
})
test('in a card with more than one service, every service gets a heading, one query or many', async ($, on) => {
  const mixed = { ...RESULT, problems: [...RESULT.problems, problem('API', 'Payments', 'Production', 'Warnings', 2, 'logs', '9', 'above 5')] }
  const { ui } = await mounted($, on, mixed)
  expect(await ui.find({ key: 'svc:card:API:Checkout' })).toBeDefined()
  expect(await ui.find({ key: 'svc:card:API:Payments' })).toBeDefined()
  expect(await ui.find({ key: ROW('Warnings', 'API', 'Payments'), text: /Warnings/ })).toBeDefined()
})
test('each row turns its own notifications off and on; the config can keep one off', async ($, on) => {
  const { ui, seen } = await mounted($, on)
  const alts = async () => svgAlts((await ui.findAll({ key: ROW('Error logs') }))[0])
  await ui.press({ key: 'bell:API|Checkout|Production|Error logs' })
  expect(seen.quiet).toEqual(['API|Checkout|Production|Error logs'])
  expect(await alts()).toContain('notifications off')
  await ui.press({ key: 'bell:API|Checkout|Production|Error logs' })
  expect(seen.quiet).toEqual([])
  // notify: false in the config: a mark, no toggle.
  expect(await ui.find({ key: 'bell:Worker|Queue|Staging|Queue depth' })).toBeUndefined()
  expect(svgAlts((await ui.findAll({ key: ROW('Queue depth', 'Worker', 'Queue', 'Staging') }))[0])).toContain('notifications off in the config')
})
test('a run stored before entries had names shows under its service', async ($, on) => {
  const old = { ...RESULT, problems: [{ service: 'checkout-api', alias: 'API', env: 'production', label: 'Error logs', source: 'logs', value: '72', link: 'x', query: 'q' }] }
  const { ui } = await mounted($, on, old)
  expect(await ui.find({ key: 'card:API' })).toBeDefined()
})

test('history lists past runs with the window each checked, and opens one with its pinned links', async ($, on) => {
  const { ui, seen } = await mounted($, on)
  await ui.press({ key: 'history' })
  expect(await ui.find({ key: 'run:7', text: /^\d\d:34 \d\d:34–\d\d:3421$/ })).toBeDefined()
  await ui.press({ key: 'select:run:7' })
  expect(seen.runs.some(argv => argv.includes('show') && argv.at(-1) === '7')).toBe(true)
  expect(await ui.find({ key: 'archived', text: /^Run \d\d:34\d\d:34–\d\d:34← Latest/ })).toBeDefined()
  expect(await ui.find({ key: 'refresh:watch' })).toBeUndefined()
  await ui.press({ key: 'back' })
  expect(await ui.find({ key: 'refresh:watch' })).toBeDefined()
})
test('pull requests show the chosen span, grouped by repo, freshest first, new ones marked', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, PRS)
  const prKeys = async () => (await ui.findAll({ type: 'Box' })).map((b: any) => String(b.key)).filter(k => /^pr:[^:]*$/.test(k))
  expect(await ui.find({ key: 'prs', text: /^2 open.*Last refresh (.* )?\d\d:40/ })).toBeDefined()
  expect(await prKeys()).toEqual(['pr:acme/checkout-api#12', 'pr:acme/checkout-api#15'])
  expect(await ui.find({ key: 'pr:acme/checkout-api#12', text: /#12.*Retry failed orders.*Waiting on you.*sam14 files\+610−288idle 2h2/ })).toBeDefined()
  expect(await ui.find({ key: 'pr:acme/checkout-api#15', text: /#15.*Bump the HTTP client.*Waiting on review.*dependabotidle 2d/ })).toBeDefined()
  // Icons are Veneer's own Svgs on the desktop, each named for a screen reader.
  const alts = (await ui.findAll({ type: 'Svg' })).map((i: any) => i.props.alt)
  expect(alts).toEqual(expect.arrayContaining(['new', 'CI failing']))
  expect(alts.some((a: string) => a.startsWith('lee'))).toBe(true)
  expect(alts.some((a: string) => a.startsWith('max'))).toBe(true)

  await ui.press({ key: 'span:month' })
  expect(await prKeys()).toEqual(['pr:acme/checkout-api#12', 'pr:acme/checkout-api#15', 'pr:acme/checkout-worker#7'])
})
test('a row shows its last runs, since when it is over its line, and which way it moved; a new one says new', async ($, on) => {
  const { ui } = await mounted($, on)
  expect(await ui.find({ key: ROW('Error logs'), text: new RegExp(`since ${clock(SINCE)}`) })).toBeDefined()
  expect(await ui.find({ key: ROW('Error logs'), text: /↑/ })).toBeDefined()
  expect(svgAlts((await ui.findAll({ key: ROW('Error logs') }))[0])).toContain('Error logs over the last 4 runs')
  expect(await ui.find({ key: ROW('Slow requests'), text: /new/ })).toBeDefined()
})
const at = (bodyColumns: number) => ({ ...PANE, props: { ...PANE.props, bodyColumns } }) as any
const svgAlts = (node: any): string[] => node.type === 'Svg' ? [node.props.alt] : (node.children ?? []).flatMap((c: any) => (typeof c === 'string' ? [] : svgAlts(c)))
const textOf = (node: any): string => (typeof node === 'string' ? node : (node.children ?? []).map(textOf).join(''))

const ROW = (label: string, card = 'API', service = 'Checkout', env = 'Production') => `q:card:${card}:${service}:${label}@${env}`
// Pick a dropdown's option: open it, press the option.
const choose = async (ui: any, id: string, value: string) => { await ui.press({ key: id }); await ui.press({ key: `pick:${id}:${value}` }) }
// A dropdown's option labels: open it, read them, close it.
const optionsOf = async (ui: any, id: string) => {
  await ui.press({ key: id })
  const labels = (await ui.findAll({ type: 'Button' })).filter((b: any) => String(b.props.key).startsWith(`pick:${id}:`)).map((b: any) => b.props.label)
  await ui.press({ key: id })
  return labels
}
const labelOf = async (ui: any, key: string) => (await ui.findAll({ key }))[0].props.label
// Whether a chip, switcher option or action is drawn in the accent: the chosen one.
// A control draws its outline on the Box around its invisible press Button: the chip, the switcher option or the action.
// Off is the strong border; the chosen one takes the accent.
const OFF_BORDER = '#8F8C84'
const lit = async (ui: any, key: string) => {
  for (const box of [key.replace(/^chip-button:/, 'chip:'), `option:${key}`, `action:${key}`]) {
    const node = (await ui.findAll({ key: box }))[0]
    if (node) return node.props.borderColor !== OFF_BORDER
  }
  throw new Error(`no control drawn for ${key}`)
}

test('every width leads a row with its type icon, then the priority as bars', async ($, on) => {
  const { ui: first } = await mounted($, on, RESULT, at(120))
  const typeAlts = async (ui: any) => svgAlts((await ui.findAll({ key: ROW('Error logs') }))[0]).filter(a => a === 'logs')
  expect(await typeAlts(first)).toHaveLength(1)
  await first.unmount()
  for (const columns of [80, 40]) {
    const ui = await $.ui.mount(at(columns))
    expect(await typeAlts(ui)).toHaveLength(1)
    await ui.unmount()
  }
})

test('in a side pane of 28 columns a row keeps the threshold and since whole, on two lines under the label', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, at(28))
  const row = (await ui.findAll({ key: ROW('Error logs') }))[0]
  expect(textOf(row)).toContain(`since ${clock(SINCE)}`)
  expect(textOf(row)).toContain('above 20')
  expect(await ui.find({ key: `detail-a:${ROW('Error logs').slice(2)}` })).toBeDefined()
  expect(await ui.find({ key: `detail-c:${ROW('Error logs').slice(2)}` })).toBeDefined()
})
test('medium, a row keeps its chart and since under the label', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, at(80))
  const row = (await ui.findAll({ key: ROW('Error logs') }))[0]
  expect(textOf(row)).toContain('since')
  expect(svgAlts(row)).toContain('Error logs over the last 4 runs')
  expect(svgAlts(row)).toContain('logs')
  expect(svgAlts(row).some(a => / priority$/.test(a))).toBe(true)
})
test('the window is chosen in the header; three filters stay below, named short when narrow', async ($, on) => {
  const { ui: wide } = await mounted($, on, { ...RESULT, window: '15m' }, at(120), { window: '1h' })
  expect((await wide.findAll({ key: 'header' }))[0].children.flat(9).some((c: any) => JSON.stringify(c ?? '').includes('"window"'))).toBe(true)
  // Wide, the three filters sit in the header with the window; below that they take a row of their own.
  expect(await wide.findAll({ key: 'filters' })).toHaveLength(0)
  expect((await wide.findAll({ key: 'header' }))[0].children.flat(9).some((c: any) => JSON.stringify(c ?? '').includes('"envs"'))).toBe(true)
  // The config's own window, not the last run's: that run may have checked another window picked earlier.
  expect(await optionsOf(wide, 'window')).toContain('Config: last hour')
  await wide.unmount()
  const medium = await $.ui.mount(at(80))
  expect((await medium.findAll({ key: 'filters' }))[0].children.filter(Boolean)).toHaveLength(3)
  await medium.unmount()
  const narrow = await $.ui.mount(at(40))
  expect(await labelOf(narrow, 'priorities')).toBe('Priority')
  expect(await labelOf(narrow, 'names')).toBe('Repository')
  expect(await labelOf(narrow, 'envs')).toBe('Env')
})
test('Refresh stays on screen however narrow: the header wraps rather than clip it', async ($, on) => {
  const { ui: tiny } = await mounted($, on, RESULT, at(30))
  expect(await tiny.find({ key: 'refresh:watch' })).toBeDefined()
  expect((await tiny.findAll({ key: 'header' }))[0].props.flexWrap).toBe('wrap')
})
test('a row with fewer than three counts shows since when, without a chart that would read as a glitch', async ($, on) => {
  const sparse = { ...RESULT, problems: [problem('API', 'Checkout', 'Production', 'Error logs', 1, 'logs', '72', 'above 20',
    { raw: 72, trend: { values: [null, null, 60, 72], since: SINCE, previous: 60, isNew: false } })] }
  const { ui } = await mounted($, on, sparse)
  const row = (await ui.findAll({ key: ROW('Error logs') }))[0]
  expect(svgAlts(row).some(a => a.includes('over the last'))).toBe(false)
  expect(textOf(row)).toContain('since')
})
test('narrow, a row without enough runs for a chart still says since when', async ($, on) => {
  const sparse = { ...RESULT, problems: [problem('API', 'Checkout', 'Production', 'Error logs', 1, 'logs', '72', 'above 20',
    { raw: 72, trend: { values: [null, 60, 72], since: SINCE, previous: 60, isNew: false } })] }
  const { ui } = await mounted($, on, sparse, at(40))
  expect(textOf((await ui.findAll({ key: ROW('Error logs') }))[0])).toContain(`since ${clock(SINCE)}`)
})
test('since names the day when it is not today, so it never reads later than the last check', async ($, on) => {
  const yesterday = new Date(Date.now() - 86_400_000).toISOString()
  const old = { ...RESULT, problems: [problem('API', 'Checkout', 'Production', 'Error logs', 1, 'logs', '72', 'above 20',
    { raw: 72, trend: { values: [60, 66, 72], since: yesterday, previous: 66, isNew: false } })] }
  const { ui } = await mounted($, on, old, at(120))
  const weekday = new Date(yesterday).toLocaleDateString([], { weekday: 'short' })
  expect(await ui.find({ key: ROW('Error logs'), text: new RegExp(`since ${weekday} ${clock(yesterday)}`) })).toBeDefined()
})
test('narrow, History stays in the header as an icon rather than taking a line of its own', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, at(40))
  expect(svgAlts((await ui.findAll({ key: 'header' }))[0])).toContain('History')
})
test('in the terminal a value opens its Datadog query on press, so a terminal without links never prints the URL', async ($, on) => {
  const { seen } = await mounted($, on)
  const terminal = await $.ui.mount({ ...PANE, surface: 'terminal' } as any)
  expect(await terminal.find({ type: 'Link' })).toBeUndefined()
  const value = (await terminal.findAll({ key: `ref:q:${ROW('Error logs').slice(2)}` }))[0]
  expect([value.type, value.props.label]).toEqual(['Button', '72'])
  await terminal.press({ key: `ref:q:${ROW('Error logs').slice(2)}` })
  expect(seen.runs).toContainEqual(['open', 'https://app.datadoghq.com/Error%20logs'])
})
test('in the terminal a pull request\'s title opens it on press; its author is plain text', async ($, on) => {
  const { seen } = await mounted($, on)
  const terminal = await $.ui.mount({ ...PRS, surface: 'terminal' } as any)
  expect(await terminal.find({ type: 'Link' })).toBeUndefined()
  await terminal.press({ key: 'open:vendor:pr:acme/checkout-api#12' })
  expect(seen.runs).toContainEqual(['open', 'https://github.com/acme/checkout-api/pull/12'])
})

test('the terminal draws the last runs as block characters', async ($, on) => {
  await mounted($, on)
  const terminal = await $.ui.mount({ ...PANE, surface: 'terminal' } as any)
  expect(await terminal.find({ key: ROW('Error logs'), text: /[▁▂▃▄▅▆▇█]{3}/ })).toBeDefined()
})
test('investigate in the current session sends the problem to Claude', async ($, on) => {
  const { ui, seen } = await mounted($, on, RESULT, PANE, { investigate: { session: 'current' } })
  await ui.press({ key: 'inv:API|Checkout|Production|Error logs' })
  expect(seen.submitted[0]).toContain('Investigate API (acme/checkout-api) in Production')
  expect(seen.submitted[0]).toContain('- P1 Checkout: Error logs is 72 (above 20), logs query `service:x Error logs`')
  expect(seen.submitted[0]).toContain('https://app.datadoghq.com/Error%20logs')
  // One query each: the card's other rows have their own button.
  expect(seen.submitted[0]).not.toContain('Slow requests')
})

test('investigate on the desktop opens a new Code session in the same folder', async ($, on) => {
  const { ui, seen } = await mounted($, on)
  await ui.press({ key: 'inv:API|Checkout|Production|Error logs' })
  expect(seen.submitted).toEqual([])
  const [cmd, link] = seen.runs.find(r => r[0] === 'open')!
  const url = new URL(link!)
  expect([cmd, url.protocol, url.host, url.pathname]).toEqual(['open', 'claude:', 'code', '/new'])
  expect(url.searchParams.get('folder')).toBe('/work')
  expect(url.searchParams.get('q')).toContain('Investigate API (acme/checkout-api) in Production')
})

test('investigate in the terminal opens a new terminal window running claude in the same folder', async ($, on) => {
  const { seen } = await mounted($, on)
  const terminal = await $.ui.mount({ ...PANE, surface: 'terminal' } as any)
  // The terminal's controls are symbols, not emoji: Investigate and the row's bell.
  expect((await terminal.findAll({ key: 'inv:API|Checkout|Production|Error logs' }))[0].props.label).toBe('Investigate')
  expect((await terminal.findAll({ key: 'bell:API|Checkout|Production|Error logs' }))[0].props.label).toBeDefined()
  await terminal.press({ key: 'inv:API|Checkout|Production|Error logs' })
  expect(seen.submitted).toEqual([])
  const run = seen.runs.find(r => r[0] === 'osascript')!
  const command = run.at(-1)!
  expect(command.startsWith(`cd '/work' && claude $'Investigate API (acme/checkout-api) in Production`)).toBe(true)
  expect(command).toContain(`\\n- P1 Checkout: Error logs is 72`)
  expect(command).not.toContain('\n')
})

test('investigate runs the configured skill with the problem', async ($, on) => {
  const { ui, seen } = await mounted($, on, RESULT, PANE, { investigate: { session: 'current', skill: 'triage' } })
  await ui.press({ key: 'inv:API|Checkout|Production|Error logs' })
  expect(seen.commands[0]!.startsWith('/triage Investigate API (acme/checkout-api) in Production')).toBe(true)
  expect(seen.submitted).toEqual([])
})

test('investigate fills the configured prompt and problem templates', async ($, on) => {
  const { ui, seen } = await mounted($, on, RESULT, PANE, { investigate: { session: 'current',
    prompt: 'Look at {{name}} ({{repo}}) in {{env}}, {{window}} to {{checkedAt}}, {{from}}–{{to}}.\n{{problems}}\nNo tests. {{nope}}',
    problem: '* {{priority}} {{service}} {{label}}={{value}} [{{alert}}] {{source}} `{{query}}` {{link}}' } })
  await ui.press({ key: 'inv:API|Checkout|Production|Error logs' })
  expect(seen.submitted[0]).toBe([
    'Look at API (acme/checkout-api) in Production, 1h to 2026-10-16T13:34:00+00:00, 2026-10-16T12:34:00+00:00–2026-10-16T13:34:00+00:00.',
    '* P1 Checkout Error logs=72 [above 20] logs `service:x Error logs` https://app.datadoghq.com/Error%20logs',
    // A misspelled variable stays as written.
    'No tests. {{nope}}',
  ].join('\n'))
})

test("a query's own investigate templates override the general ones, each on its own", async ($, on) => {
  const { ui, seen } = await mounted($, on, RESULT, PANE, {
    investigate: { session: 'current', prompt: 'General {{problems}}', problem: '{{label}} is {{value}}' },
    repos: [{ repo: 'acme/checkout-api', name: 'API', queries: [
      { service: 'Checkout', env: 'Production', label: 'Error logs', investigate: { prompt: 'Own: {{problems}}' } },
    ] }],
  })
  await ui.press({ key: 'inv:API|Checkout|Production|Error logs' })
  expect(seen.submitted[0]).toBe('Own: Error logs is 72')
  await ui.press({ key: 'inv:API|Checkout|Production|Slow requests' })
  expect(seen.submitted[1]).toBe('General Slow requests is 3.70s')
})

test('a new session starts with the configured skill', async ($, on) => {
  const { ui, seen } = await mounted($, on, RESULT, PANE, { investigate: { skill: 'triage' } })
  await ui.press({ key: 'inv:API|Checkout|Production|Error logs' })
  const link = new URL(seen.runs.find(r => r[0] === 'open')!.at(-1)!)
  expect(link.searchParams.get('q')!.startsWith('/triage Investigate API')).toBe(true)
})

test('investigate falls back to the current session when a new one cannot open', async ($, on) => {
  const { ui, seen } = await mounted($, on)
  seen.refuse.push('open')
  await ui.press({ key: 'inv:API|Checkout|Production|Error logs' })
  expect(seen.submitted[0]).toContain('Investigate API (acme/checkout-api) in Production')
})

test('Reload config shows environments added to the config since the pane opened', async ($, on) => {
  const config = { repos: [{ repo: 'acme/api', name: 'API', queries: [{ service: 'Checkout', env: 'Production', priority: 1 }] }] }
  const { ui } = await mounted($, on, RESULT, PANE, config)
  expect(await optionsOf(ui, 'envs')).toEqual(['All environments', 'Production'])
  config.repos[0]!.queries.push({ service: 'Checkout', env: 'Testing', priority: 1 })
  await ui.press({ key: 'refresh:watch' })
  expect(await optionsOf(ui, 'envs')).toEqual(['All environments', 'Production'])
  await (await $.ui.mount(CONFIG)).press({ key: 'reload' })
  expect(await optionsOf(ui, 'envs')).toEqual(['All environments', 'Production', 'Testing'])
})
test('each pane refreshes only its own part, with no AI', async ($, on) => {
  const { ui, seen } = await mounted($, on)
  await ui.press({ key: 'refresh:watch' })
  await (await $.ui.mount(PRS)).press({ key: 'refresh:pull_requests' })
  const runs = seen.runs.filter(argv => argv.includes('run') && argv.some(a => a.endsWith('/bin/on_my_watch.py')))
  expect(runs.map(argv => argv.at(-1))).toEqual(['watch', 'pull_requests'])
})
test('picking a window checks Watch over it right away; the config window passes none', async ($, on) => {
  const { ui, seen } = await mounted($, on)
  await choose(ui, 'window', '4h')
  await ui.press({ key: 'refresh:watch' })
  await choose(ui, 'window', '')
  const runs = seen.runs.filter(argv => argv.includes('run')).map(argv => argv.slice(argv.indexOf('run')))
  expect(runs).toEqual([['run', 'watch', '--window', '4h'], ['run', 'watch', '--window', '4h'], ['run', 'watch']])
})
test('before the first run the pane says where the config goes', async ($, on) => {
  const { ui } = await mounted($, on, {})
  expect(await ui.find({ type: 'Text', text: /~\/\.on-my-watch\/config\.json/ })).toBeDefined()
  expect(await ui.find({ key: 'refresh' })).toBeDefined()
})
test('open pull requests that need you come first, under Needs you; the rest under Everyone else', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, PRS)
  // max is asked to review #12.
  expect(await ui.find({ key: 'section:you', text: /Needs you1.*Retry failed orders/ })).toBeDefined()
  expect(await ui.find({ key: 'section:rest', text: /Everyone else1.*Bump the HTTP client/ })).toBeDefined()
})

test('a pull request says who it waits on, how big it is, how long it has been idle and its open threads', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, PRS)
  expect(await ui.find({ key: 'pr:acme/checkout-api#12', text: /Waiting on you/ })).toBeDefined()
  expect(await ui.find({ key: 'pr:acme/checkout-api#12', text: /14 files\+610−288/ })).toBeDefined()
  expect(await ui.find({ key: 'pr:acme/checkout-api#12', text: /idle 2h/ })).toBeDefined()
  expect(await ui.find({ key: 'pr:acme/checkout-api#12', text: /2 open threads|2$/ })).toBeDefined()
  expect(await ui.find({ key: 'pr:acme/checkout-api#15', text: /Waiting on review/ })).toBeDefined()
})

test("a pull request's number opens it as a GitHub link button; its title is plain", async ($, on) => {
  const { ui } = await mounted($, on, RESULT, PRS)
  expect(await ui.find({ key: 'open:vendor:pr:acme/checkout-api#12' })).toBeDefined()
  expect(await ui.find({ type: 'Link', text: /Retry failed orders/ })).toBeUndefined()
})

test('pull requests keep the span in the header and the state and toggles below', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, PRS)
  expect(JSON.stringify((await ui.findAll({ key: 'prs' }))[0])).toContain('"span:month"')
  expect((await ui.findAll({ key: 'filters' }))[0].children.filter(Boolean)).toHaveLength(2)
})
test('narrow, a pull request gives its title the whole first line; who it waits on, CI and reviewers get the third', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, { ...PRS, props: { ...PRS.props, bodyColumns: 40 } })
  const row = (await ui.findAll({ key: 'pr:acme/checkout-api#12' }))[0]
  expect(row.children).toHaveLength(3)
  expect(textOf(row.children[0])).not.toContain('Waiting')
  expect(textOf(row.children[2])).toContain('Waiting on you')
})

test('a pull request idle a week or more says so in amber', async ($, on) => {
  const stale = { ...RESULT, pullRequests: [{ ...pr('acme/checkout-api', 21, 'Old idea', 'kim', 24 * 8, 24 * 9, null) }] }
  const { ui } = await mounted($, on, stale, PRS)
  await ui.press({ key: 'span:month' })
  const idle = (await ui.findAll({ type: 'Text' })).find((t: any) => textOf(t) === 'idle 8d')
  expect(idle.props.color).toBe('warning')
})
test('pull requests show even before observability has run', async ($, on) => {
  const { ui } = await mounted($, on, { ...RESULT, checkedAt: null, problems: [] })
  expect(await ui.find({ key: 'watch', text: /not checked yet/ })).toBeDefined()
  expect(await (await $.ui.mount(PRS)).find({ key: 'repo:acme/checkout-api' })).toBeDefined()
})

test('a missing or signed-out tool shows the fix first', async ($, on) => {
  const { ui } = await mounted($, on, { ...RESULT, setup: [{ tool: 'gh', fix: 'Sign in to GitHub: gh auth login' }] }, PRS)
  expect(await ui.find({ key: 'setup:gh', text: 'Sign in to GitHub: gh auth login' })).toBeDefined()
})

test('a signed-out pup gets a Sign in button that runs pup auth login, then checks Watch again', async ($, on) => {
  const { ui, seen } = await mounted($, on, { ...RESULT, setup: [{ tool: 'pup', need: 'login', fix: 'Sign in to Datadog: pup auth login' }] })
  await ui.press({ key: 'signin:pup' })
  const login = seen.runs.findIndex(argv => argv.join(' ') === 'pup auth login')
  expect(login).toBeGreaterThan(-1)
  expect(seen.runs.slice(login).some(argv => argv.at(-1) === 'watch')).toBe(true)
})

test('a missing pup gets no Sign in button', async ($, on) => {
  const { ui } = await mounted($, on, { ...RESULT, setup: [{ tool: 'pup', need: 'install', fix: 'Install pup' }] })
  expect(await ui.find({ key: 'signin:pup' })).toBeUndefined()
})

test('Config shows the schedule: whether runs are on, when the next is, and what Watch runs in words', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, CONFIG, { ...EDITABLE, schedule: '0 9-18 * * 1-5' })
  expect(await ui.find({ key: 'schedule-state', text: /^Runningnext (.* )?19:00$/ })).toBeDefined()
  expect(await labelOf(ui, 'cron:')).toBe('Every hour')
  // The plain sentence alone: the cron line it stands for is the config's business.
  expect(await ui.find({ key: 'cron-line:', text: 'Every hour from 09:00 to 18:00, Monday to Friday' })).toBeDefined()
  expect(await ui.find({ key: 'work:', type: 'Button' })).toBeDefined()
  expect(await ui.find({ key: 'reload' })).toBeDefined()
})
test('Config lives in its own pane: Watch and Pull requests carry no Config of their own', async ($, on) => {
  const { ui } = await mounted($, on)
  expect(await ui.find({ key: 'config' })).toBeUndefined()
  expect(await (await $.ui.mount(PRS)).find({ key: 'config' })).toBeUndefined()
})

test('Pause stops scheduled runs until Resume, and the header says so', async ($, on) => {
  const { ui, seen } = await mounted($, on, RESULT, CONFIG)
  await ui.press({ key: 'pause' })
  expect(seen.runs.some(argv => argv.slice(-2).join(' ') === 'schedule pause')).toBe(true)
  expect(await ui.find({ key: 'schedule-state', text: /^Paused since/ })).toBeDefined()
  const watch = await $.ui.mount(PANE)
  expect(await watch.find({ key: 'paused', text: 'Schedule paused' })).toBeDefined()
  expect(await (await $.ui.mount(PRS)).find({ key: 'paused', text: 'Schedule paused' })).toBeDefined()
  await ui.press({ key: 'resume' })
  expect(await ui.find({ key: 'schedule-state', text: /^Running/ })).toBeDefined()
  expect(await watch.find({ key: 'paused' })).toBeUndefined()
})

test('the builder makes the cron line from how often, the hours and the days, says it in words, and Save writes it', async ($, on) => {
  const { ui, seen } = await mounted($, on, RESULT, CONFIG, { ...EDITABLE, schedule: '0 9-18 * * 1-5' })
  // The line says the schedule in words; Save writes the cron line it stands for.
  const line = async (text: RegExp) => expect(await ui.find({ key: 'cron-line:', text })).toBeDefined()
  expect(await labelOf(ui, 'from:')).toBe('09:00')
  expect(await labelOf(ui, 'to:')).toBe('18:00')
  expect(await lit(ui, 'chip-button:days::day:1')).toBe(true)
  expect(await lit(ui, 'chip-button:days::day:6')).toBe(false)
  await choose(ui, 'cron:', '30m')
  await line(/^Every 30 minutes from 09:00 to 18:30, Monday to Friday$/)
  await ui.press({ key: 'chip-button:days::day:6' })
  await line(/^Every 30 minutes from 09:00 to 18:30, Monday to Saturday$/)
  await choose(ui, 'to:', '20')
  await line(/^Every 30 minutes from 09:00 to 20:30, Monday to Saturday$/)
  await ui.press({ key: 'chip-button:allday::allday' })
  await line(/^Every 30 minutes, all day, Monday to Saturday$/)
  expect(await ui.find({ key: 'from:' })).toBeUndefined()
  await choose(ui, 'cron:', 'twice')
  await line(/^Twice a day at 09:00 and 13:00, Monday to Saturday/)
  await ui.press({ key: 'work:' })
  await line(/^Every hour from 09:00 to 18:00, Monday to Friday$/)
  await choose(ui, 'cron:', '30m')
  expect(seen.saved).toEqual([])
  await ui.press({ key: 'save-config' })
  expect(saved(seen).schedule).toBe('*/30 9-18 * * 1-5')
})
test('pull requests follow Watch until given a schedule of their own', async ($, on) => {
  const { ui, seen } = await mounted($, on, RESULT, CONFIG, { ...EDITABLE, schedule: '0 9-18 * * 1-5' })
  expect(await labelOf(ui, 'cron:prs')).toBe('Same as Watch')
  expect(await ui.find({ key: 'from:prs' })).toBeUndefined()
  await choose(ui, 'cron:prs', '15m')
  expect(await ui.find({ key: 'cron-line:prs', text: /^Every 15 minutes from 09:00 to 18:45, Monday to Friday$/ })).toBeDefined()
  await ui.press({ key: 'save-config' })
  expect([saved(seen).schedule, saved(seen).pullRequestsSchedule]).toEqual(['0 9-18 * * 1-5', '*/15 9-18 * * 1-5'])
})
test('a line the builder cannot make shows as Custom with an input, whose wrong line is refused with the reason', async ($, on) => {
  const { ui, seen } = await mounted($, on, RESULT, CONFIG, { ...EDITABLE, schedule: '0 9-18 * * 1-5' })
  expect(await ui.find({ key: 'cron-input:' })).toBeUndefined()
  await choose(ui, 'cron:', 'custom')
  await ui.input({ key: 'cron-input:', text: '0 9-18 * *' })
  expect(await ui.find({ key: 'config-error', text: /needs 5 fields/ })).toBeDefined()
  expect(seen.saved).toEqual([])
  await choose(ui, 'cron:', 'custom')
  await ui.input({ key: 'cron-input:', text: '0 8-20/2 * * 1-5' })
  expect(saved(seen).schedule).toBe('0 8-20/2 * * 1-5')
  expect(await ui.find({ key: 'config-error' })).toBeUndefined()
  expect(await labelOf(ui, 'cron:')).toBe('Custom…')
})
test('a query with its own schedule gets its own picker, saved with the rest', async ($, on) => {
  const config = { ...EDITABLE, schedule: '0 9-18 * * 1-5', repos: [{ ...EDITABLE.repos[0]!, queries: [{ ...EDITABLE.repos[0]!.queries[0]!, schedule: '*/15 9-18 * * 1-5' }] }] }
  const { ui, seen } = await mounted($, on, RESULT, CONFIG, config)
  const key = 'cron:API|Checkout|Production|Errors'
  expect(await labelOf(ui, key)).toBe('Every 15 minutes')
  await choose(ui, key, '1h')
  await ui.press({ key: 'save-config' })
  expect(saved(seen).repos[0].queries[0].schedule).toBe('0 9-18 * * 1-5')
})
test('the Hide bots chip hides dependabot by default, and shows it again', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, PRS)
  expect(await lit(ui, 'chip-button:toggles:bots')).toBe(false)
  await ui.press({ key: 'chip-button:toggles:bots' })
  expect(await lit(ui, 'chip-button:toggles:bots')).toBe(true)
  expect(await ui.find({ key: 'pr:acme/checkout-api#15' })).toBeUndefined()
  expect(await ui.find({ key: 'pr:acme/checkout-api#12' })).toBeDefined()
  expect(await ui.find({ key: 'prs', text: /^1 open/ })).toBeDefined()
  await ui.press({ key: 'chip-button:toggles:bots' })
  expect(await ui.find({ key: 'pr:acme/checkout-api#15' })).toBeDefined()
})
test('the bots to hide are the usernames the config lists', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, PRS, { bots: ['Sam'] })
  await ui.press({ key: 'chip-button:toggles:bots' })
  expect(await ui.find({ key: 'pr:acme/checkout-api#12' })).toBeUndefined()
  expect(await ui.find({ key: 'pr:acme/checkout-api#15' })).toBeDefined()
})
test('a long list draws in pages of 30 with page numbers; the count stays the whole', async ($, on) => {
  // The desktop app stops drawing a pane whose tree grows past what it takes, so long lists draw a page at a time.
  const many = { ...RESULT, pullRequests: Array.from({ length: 75 }, (_, i) => pr('acme/checkout-api', 100 + i, `Change ${i}`, 'sam', 1 + i / 2, 1 + i / 2, null)) }
  const { ui } = await mounted($, on, many, PRS)
  const rows = async () => (await ui.findAll({ type: 'Box' })).filter((b: any) => /^pr:[^:]*$/.test(String(b.key))).length
  expect(await ui.find({ key: 'prs', text: /^75 open/ })).toBeDefined()
  expect(await ui.find({ key: 'repo:acme/checkout-api', text: /^checkout-api75/ })).toBeDefined() // the card counts them all
  expect(await rows()).toBe(30)
  expect(await lit(ui, 'prs-page:1')).toBe(true)
  await ui.press({ key: 'prs-page:3' })
  expect(await rows()).toBe(15)
  await ui.press({ key: 'prs-page-prev' })
  expect(await rows()).toBe(30)
  expect(await lit(ui, 'prs-page:2')).toBe(true)
  await ui.press({ key: 'span:month' })
  expect(await lit(ui, 'prs-page:1')).toBe(true) // a new span starts at page 1
})
test('spans stop at Last month: closed pull requests are fetched for 30 days', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, PRS)
  const labels = (await ui.findAll({ type: 'Button' })).filter((b: any) => String(b.props.key).startsWith('span:')).map((b: any) => b.props.label)
  expect(labels).toEqual(['Today', 'Last 3 days', 'Last week', 'Last month'])
})
test('the state switcher offers Open, Merged and Closed; Closed is closed without merging', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, PRS)
  const labels = (await ui.findAll({ type: 'Button' })).filter((b: any) => String(b.props.key).startsWith('state:')).map((b: any) => b.props.label)
  expect(labels).toEqual(['Open', 'Merged', 'Closed'])
  expect(await ui.find({ key: 'pr:acme/checkout-api#9' })).toBeUndefined()
  await ui.press({ key: 'state:merged' })
  expect(await ui.find({ key: 'prs', text: /^1 merged/ })).toBeDefined()
  expect(await ui.find({ key: 'pr:acme/checkout-api#9', text: /#9.*merged.*Shipped retries.*kim5h$/ })).toBeDefined()
  expect(await ui.find({ key: 'pr:acme/checkout-api#8' })).toBeUndefined()
  await ui.press({ key: 'state:closed' })
  expect(await ui.find({ key: 'prs', text: /^1 closed/ })).toBeDefined()
  expect(await ui.find({ key: 'pr:acme/checkout-api#8', text: /#8.*closed.*Dropped idea.*kim1d$/ })).toBeDefined()
  expect(await ui.find({ key: 'pr:acme/checkout-api#9' })).toBeUndefined()
  expect(await ui.find({ key: 'pr:acme/checkout-api#12' })).toBeUndefined()
})
const TERMINAL = (columns: number) => ({ ...PRS, surface: 'terminal', props: { ...PRS.props, bodyColumns: columns } }) as any

test('in the terminal, options are buttons, the chosen one a primary button, and marks are words', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, TERMINAL(120))
  expect(await ui.find({ type: 'Select' })).toBeUndefined()
  expect(await ui.find({ type: 'Svg' })).toBeUndefined()
  expect((await ui.findAll({ key: 'span:3d' }))[0].props.variant).toBe('primary')
  await ui.press({ key: 'span:week' })
  expect((await ui.findAll({ key: 'span:week' }))[0].props.variant).toBe('primary')
  const row = (await ui.findAll({ key: 'pr:acme/checkout-api#12' }))[0]
  expect(row.props.flexDirection).toBe('column')
  const text = textOf(row)
  for (const word of ['#12', 'Retry failed orders', 'Waiting on you', 'sam', '14 files', '2 open threads', 'ci failing', 'L✓', 'M']) expect(text).toContain(word)
})
test('in a narrow terminal, a pull request splits onto two lines', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, TERMINAL(30))
  expect((await ui.findAll({ key: 'pr:acme/checkout-api#12' }))[0].props.flexDirection).toBe('column')
})

test('the checker starts with python on Windows and python3 elsewhere, keeping the user PATH', async ($, on) => {
  const seen = world(on, RESULT, {}, { USERPROFILE: 'C:\\Users\\me', OS: 'Windows_NT', PATH: 'C:\\tools' })
  await $.session.attach({ surface: 'desktop', clientId: 'desktop:default' })
  expect(seen.runs[0]!.slice(0, 1)).toEqual(['python'])
  expect(seen.envs[0]).toBeUndefined()
})

test('on macOS and Linux the user PATH comes first, then the usual tool folders', async ($, on) => {
  const { seen } = await mounted($, on)
  expect(seen.runs[0]!.slice(0, 2)).toEqual(['/usr/bin/env', 'python3'])
  expect(seen.envs[0].PATH.startsWith('/usr/bin:')).toBe(true)
})

test('pull requests can be listed without grouping, each row naming its repo', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, PRS)
  expect(await lit(ui, 'chip-button:toggles:grouping')).toBe(true)
  await ui.press({ key: 'chip-button:toggles:grouping' })
  expect(await lit(ui, 'chip-button:toggles:grouping')).toBe(false)
  expect(await ui.find({ key: 'repo:acme/checkout-api' })).toBeUndefined()
  expect(await ui.find({ key: 'pr:acme/checkout-api#12', text: /#12.*Retry failed orders.*checkout-api/ })).toBeDefined()
})
test('while a part refreshes, its button gives way to a plain line saying since when', async ($, on) => {
  let finish = () => {}
  on('session.start', async (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.attach', async (_: any, e: any) => ({ clientId: e.clientId }))
  on('session.surfaces', async () => ({ value: [] }))
  on('command.register', async (_: any, e: any) => ({ value: { command: e.name } }))
  on('clock.every', async () => ({ value: { cancel: () => {} } }))
  on('env.get', async () => ({ value: undefined }))
  on('fs.read', async () => ({ value: '{}' }))
  on('ui.open', async () => ({ value: { isPlaced: true } }))
  on('process.run', async (_: any, e: any) => {
    if (e.argv.includes('run')) await new Promise<void>(done => { finish = done })
    return { value: { exitCode: 0, stdout: JSON.stringify(RESULT), stderr: '' } }
  })
  await $.session.attach({ surface: 'desktop', clientId: 'desktop:default' })
  const ui = await $.ui.mount(PRS)
  const pressing = ui.press({ key: 'refresh:pull_requests' })
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(await ui.find({ key: 'refresh:pull_requests' })).toBeUndefined()
  expect(await ui.find({ key: 'refreshing:pull_requests', text: /^Refreshingsince \d\d:\d\d$/ })).toBeDefined()
  finish()
  await pressing
  expect(await ui.find({ key: 'refresh:pull_requests' })).toBeDefined()
})

test('a reload during a refresh brings the Refresh button back', async ($, on) => {
  on('session.start', async (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.attach', async (_: any, e: any) => ({ clientId: e.clientId }))
  on('session.surfaces', async () => ({ value: [] }))
  on('command.register', async (_: any, e: any) => ({ value: { command: e.name } }))
  on('clock.every', async () => ({ value: { cancel: () => {} } }))
  on('env.get', async () => ({ value: undefined }))
  on('fs.read', async () => ({ value: '{}' }))
  on('ui.open', async () => ({ value: { isPlaced: true } }))
  on('process.run', async (_: any, e: any) => {
    if (e.argv.includes('run')) await new Promise<void>(() => {}) // the reload cuts it off; it never finishes
    return { value: { exitCode: 0, stdout: JSON.stringify(RESULT), stderr: '' } }
  })
  await $.session.attach({ surface: 'desktop', clientId: 'desktop:default' })
  const ui = await $.ui.mount(PRS)
  void ui.press({ key: 'refresh:pull_requests' })
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(await ui.find({ key: 'refresh:pull_requests' })).toBeUndefined()
  await $.session.start({ cwd: '/tmp' } as any)
  expect(await ui.find({ key: 'refresh:pull_requests' })).toBeDefined()
})

test('history rows count the services of each priority, and no services column', async ($, on) => {
  const { ui } = await mounted($, on)
  await ui.press({ key: 'history' })
  expect(textOf((await ui.findAll({ key: 'run:7' }))[0])).toMatch(/21$/)
})
test('a failed run in History says why, from what the tool itself said', async ($, on) => {
  const { ui } = await mounted($, on)
  await ui.press({ key: 'history' })
  expect(await ui.find({ key: 'run:8', text: /check failed/ })).toBeDefined()
  expect(await ui.find({ key: 'run:8', text: /Sign in to Datadog: pup auth login \(Error: 401 Unauthorized\)/ })).toBeDefined()
})
test('Latest leaves the history list', async ($, on) => {
  const { ui } = await mounted($, on)
  await ui.press({ key: 'history' })
  expect(await ui.find({ key: 'run:7' })).toBeDefined()
  await ui.press({ key: 'back' })
  expect(await ui.find({ key: 'run:7' })).toBeUndefined()
  expect(await ui.find({ key: 'refresh:watch' })).toBeDefined()
})
test('with nothing over its line, All clear says so where the cards would be', async ($, on) => {
  const { ui } = await mounted($, on, { ...RESULT, problems: [] })
  expect(await ui.find({ key: 'watch', text: /^Checked/ })).toBeDefined()
  expect(await ui.find({ key: 'clear', text: /All clear.*No query crossed its alert line/ })).toBeDefined()
})
test('Mute in Config stops every notification until unmuted; the other panes carry no Mute', async ($, on) => {
  const { ui, seen } = await mounted($, on, RESULT, CONFIG)
  await ui.press({ key: 'mute' })
  expect(seen.muted).toBe(true)
  expect(await labelOf(ui, 'mute')).toBe('Unmute all')
  await ui.press({ key: 'mute' })
  expect(seen.muted).toBe(false)
  expect(await (await $.ui.mount(PANE)).find({ key: 'mute' })).toBeUndefined()
  expect(await (await $.ui.mount(PRS)).find({ key: 'mute' })).toBeUndefined()
})

const EDITABLE = {
  site: 'datadoghq.com', window: '1h', notify: { watch: true },
  repos: [{ repo: 'acme/api', name: 'API', queries: [
    { service: 'Checkout', label: 'Errors', env: 'Production', priority: 1, source: 'logs', query: 'service:api status:error', alert: { above: 19 } }] }],
}
// What Save changes wrote: every config sent to the checker's config replace, the last one last.
const saved = (seen: any) => seen.saved.at(-1)

test('Config names the file, what it holds and that it holds to the schema', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, CONFIG, EDITABLE)
  expect(await ui.find({ key: 'config-file', text: /~\/\.on-my-watch\/config\.json/ })).toBeDefined()
  expect(await ui.find({ key: 'config-counts', text: /^1 repository1 query1 environment$/ })).toBeDefined()
  expect(await ui.find({ key: 'config-state', text: /^validread \d\d:\d\d$/ })).toBeDefined()
})
test('Open in editor opens the config file with the system\'s opener', async ($, on) => {
  const { ui, seen } = await mounted($, on, RESULT, CONFIG, EDITABLE)
  await ui.press({ key: 'open-config' })
  expect(seen.runs).toContainEqual(['open', '/home/me/.on-my-watch/config.json'])
})

test('on the desktop an environment group is a name and chips: × takes one out, + add picks one the queries use', async ($, on) => {
  const doc = { ...EDITABLE, environments: { Production: ['Production', 'Canary'] },
    repos: [{ ...EDITABLE.repos[0], queries: [...EDITABLE.repos[0]!.queries, { ...EDITABLE.repos[0]!.queries[0], env: 'Shadow' }] }] }
  const { ui, seen } = await mounted($, on, RESULT, CONFIG, doc)
  expect(await ui.find({ key: 'chip:env-chips:0:Canary', text: /Canary/ })).toBeDefined()
  await ui.press({ key: 'chip-button:env-chips:0:Canary' })
  expect(saved(seen).environments).toEqual({ Production: ['Production'] })
  // Canary is in no group and no query any more, so only the queries' Shadow is left to add.
  expect(await optionsOf(ui, 'env-add:0')).toEqual(['+ add', 'Shadow'])
  await choose(ui, 'env-add:0', 'Shadow')
  expect(saved(seen).environments).toEqual({ Production: ['Production', 'Shadow'] })
})
test('on the desktop the bots are chips: × takes one out, typing a name adds one', async ($, on) => {
  const { ui, seen } = await mounted($, on, RESULT, CONFIG, { ...EDITABLE, bots: ['dependabot', 'renovate'] })
  await ui.press({ key: 'chip-button:bot-chips:renovate' })
  expect(saved(seen).bots).toEqual(['dependabot'])
  await ui.input({ key: 'bot-add', text: 'snyk-bot' })
  expect(saved(seen).bots).toEqual(['dependabot', 'snyk-bot'])
})
test('no icon the Config pane draws repeats an attribute, which would make its SVG invalid', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, CONFIG, EDITABLE)
  for (const icon of await ui.findAll({ type: 'Svg' })) {
    for (const tag of String(icon.props.source).match(/<[a-z]+[^>]*>/g) ?? []) {
      const names = [...tag.matchAll(/\s([a-z-]+)=/g)].map(m => m[1])
      expect(new Set(names).size).toBe(names.length)
    }
  }
})

test('Enter in a field saves the whole config; in the terminal an emptied list is taken out', async ($, on) => {
  const { ui, seen } = await mounted($, on, RESULT, CONFIG, EDITABLE)
  const terminal = await $.ui.mount({ ...CONFIG, surface: 'terminal' } as any)
  expect(await ui.find({ key: 'save-config' })).toBeUndefined()
  expect(await terminal.find({ type: 'Text', text: 'Separate usernames with commas: dependabot, renovate' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'A number and m, h or d: 15m, 4h, 7d' })).toBeDefined()
  await ui.input({ key: 'set:site', text: 'datadoghq.eu' })
  expect(saved(seen).site).toBe('datadoghq.eu')
  await terminal.input({ key: 'set:bots', text: '' })
  expect('bots' in saved(seen)).toBe(false)
})
test('every change waits for the one Save changes; Discard drops them', async ($, on) => {
  const { ui, seen } = await mounted($, on, RESULT, CONFIG, EDITABLE)
  await ui.input({ key: 'set:window', text: '4h', kind: 'change' })
  await ui.input({ key: 'set:historyDays', text: '14', kind: 'change' })
  await ui.press({ key: 'chip-button:notify:set:notify.watch' })
  expect(await ui.find({ key: 'save-bar', text: /Unsaved changes/ })).toBeDefined()
  expect(seen.saved).toEqual([])
  await ui.press({ key: 'save-config' })
  expect([saved(seen).window, saved(seen).historyDays, saved(seen).notify.watch]).toEqual(['4h', 14, false])
  expect(await ui.find({ key: 'save-config' })).toBeUndefined()
  await ui.input({ key: 'set:window', text: '2h', kind: 'change' })
  await ui.press({ key: 'discard-config' })
  expect((await ui.findAll({ key: 'set:window' }))[0].props.value).toBe('4h') // back to what was saved
  expect(seen.saved.length).toBe(1)
})
test('fields the schema requires carry an asterisk; optional ones do not', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, CONFIG, EDITABLE)
  expect(await ui.find({ key: 'row:site', text: /Datadog site\s?\*/ })).toBeDefined()
  expect(await ui.find({ key: 'row:historyDays', text: /History rotation/ })).toBeDefined()
  expect(await ui.find({ key: 'row:historyDays', text: /\*/ })).toBeUndefined()
})
test('notification and pane switches save as booleans', async ($, on) => {
  const { ui, seen } = await mounted($, on, RESULT, CONFIG, EDITABLE)
  expect(await lit(ui, 'chip-button:notify:set:notify.watch')).toBe(true)
  await ui.press({ key: 'chip-button:notify:set:notify.watch' })
  expect(await lit(ui, 'chip-button:notify:set:notify.watch')).toBe(false)
  await ui.press({ key: 'chip-button:show:set:panes.pull_requests' })
  await ui.press({ key: 'save-config' })
  expect([saved(seen).notify.watch, saved(seen).panes.pull_requests]).toEqual([false, false])
})
test('a refusal with many problems shows the first three and how many more', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, CONFIG, EDITABLE)
  await ui.input({ key: 'set:site', text: 'many' })
  expect(textOf((await ui.findAll({ key: 'config-error' }))[0])).toMatch(/Not saved:[\s\S]*config\.repos\[0\]: wrong[\s\S]*config\.repos\[2\]: wrong[\s\S]*and 7 more$/)
})
test('Reload clears an old refusal, which no longer says anything about the file read', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, CONFIG, EDITABLE)
  await ui.input({ key: 'set:site', text: 'bad' })
  expect(await ui.find({ key: 'config-error' })).toBeDefined()
  await ui.press({ key: 'reload' })
  expect(await ui.find({ key: 'config-error' })).toBeUndefined()
})
test('a refused change says why and saves nothing', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, CONFIG, EDITABLE)
  await ui.input({ key: 'set:site', text: 'bad' })
  expect(await ui.find({ key: 'config-error', text: 'config.site: must be a known Datadog site' })).toBeDefined()
})

test('each Config section is a card with its heading; repositories are edited in the file, not here', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, CONFIG, EDITABLE)
  for (const card of ['file', 'watch', 'envs', 'prs', 'notify', 'schedule'])
    expect((await ui.findAll({ key: `card:${card}` }))[0].props.borderStyle).toBe('round')
  expect(await ui.find({ key: 'card:repos' })).toBeUndefined()
})

test('environments grouped in the config are one choice in Watch, covering each env they name', async ($, on) => {
  const config = { environments: { Production: ['Production', 'Staging'] }, repos: [{ repo: 'acme/api', name: 'API', queries: [
    { service: 'Checkout', env: 'Production', priority: 1 }, { service: 'Queue', env: 'Staging', priority: 2 }, { service: 'Queue', env: 'Testing', priority: 2 }] }] }
  const { ui } = await mounted($, on, RESULT, PANE, config)
  expect(await optionsOf(ui, 'envs')).toEqual(['All environments', 'Production', 'Testing'])
  await choose(ui, 'envs', 'Production')
  expect(await ui.find({ key: 'card:API' })).toBeDefined()
  expect(await ui.find({ key: 'card:Worker' })).toBeDefined()
})
const GROUPED = { ...EDITABLE, environments: { Production: ['Production', 'Canary'], Testing: ['Testing'] }, repos: [{ repo: 'acme/api', name: 'API', queries: [
  EDITABLE.repos[0]!.queries[0]!, { ...EDITABLE.repos[0]!.queries[0]!, env: 'Canary' }] }] }

test('Config counts environments as the Environments section lists them', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, CONFIG, GROUPED)
  expect(await ui.find({ key: 'config-counts', text: /2 environments/ })).toBeDefined()
})
test('Watch filters by the Environments section: a group, then each env no group names', async ($, on) => {
  const config = { ...GROUPED, repos: [...GROUPED.repos, { repo: 'acme/worker', name: 'Worker', queries: [{ ...EDITABLE.repos[0]!.queries[0]!, env: 'Staging' }] }] }
  const { ui } = await mounted($, on, RESULT, PANE, config)
  expect(await optionsOf(ui, 'envs')).toEqual(['All environments', 'Production', 'Testing', 'Staging'])
})
test('in a narrow terminal an environment group puts its members on a line of their own', async ($, on) => {
  await mounted($, on, RESULT, CONFIG, { ...EDITABLE, environments: { Production: ['Production', 'Legacy production'] } })
  const ui = await $.ui.mount({ ...CONFIG, surface: 'terminal', props: { ...CONFIG.props, bodyColumns: 50 } } as any)
  expect((await ui.findAll({ key: 'env-row:0' }))[0].props.flexDirection).toBe('column')
})

test('a Config card\'s icon is not written out as a word in the terminal', async ($, on) => {
  await mounted($, on, RESULT, CONFIG, EDITABLE)
  const ui = await $.ui.mount({ ...CONFIG, surface: 'terminal' } as any)
  expect(await ui.find({ key: 'card:prs', text: /Pull requests/ })).toBeDefined()
  expect(await ui.find({ key: 'card:prs', text: /merged/ })).toBeUndefined()
})

test('in the terminal, the Environments card edits each group as a name and a comma-separated list', async ($, on) => {
  const { seen } = await mounted($, on, RESULT, CONFIG, { ...EDITABLE, environments: { Production: ['Production', 'Canary'] } })
  const ui = await $.ui.mount({ ...CONFIG, surface: 'terminal' } as any)
  const value = async (key: string) => (await ui.findAll({ key }))[0].props.value
  expect([await value('env-group:0'), await value('env-members:0')]).toEqual(['Production', 'Production, Canary'])
  await ui.input({ key: 'env-members:0', text: 'Production, Canary, Shadow', kind: 'change' })
  await ui.input({ key: 'env-group-new', text: 'Testing', kind: 'change' })
  await ui.input({ key: 'env-members-new', text: 'Testing, Preview', kind: 'change' })
  await ui.press({ key: 'env-add' })
  await ui.press({ key: 'save-config' })
  expect(saved(seen).environments).toEqual({ Production: ['Production', 'Canary', 'Shadow'], Testing: ['Testing', 'Preview'] })
  await ui.press({ key: 'env-remove:0' })
  await ui.press({ key: 'env-remove:0' })
  await ui.press({ key: 'save-config' })
  expect('environments' in saved(seen)).toBe(false)
})

test('each repository card is headed by the repository name and its count', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, PRS)
  expect(await ui.find({ key: 'repo:acme/checkout-api', text: /^checkout-api2/ })).toBeDefined()
})

test('priorities are High in danger, Medium in warning and Low muted, with no Priorities card to set them', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, PANE)
  // The priority icon is drawn in its tone; the word itself sits in the row's text.
  const ink = async (key: string) => JSON.stringify((await ui.findAll({ key }))[0])
  expect(await ink(ROW('Error logs'))).toContain('#C23A50')
  expect(await ink(ROW('Queue depth', 'Worker', 'Queue', 'Staging'))).toContain('#926600')
  expect(await (await $.ui.mount(CONFIG)).find({ key: 'card:priorities' })).toBeUndefined()
})
test('in a narrow desktop pane a pull request puts its title first, then who, when, CI and reviewers', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, { ...PRS, props: { ...PRS.props, bodyColumns: 40 } })
  const row = (await ui.findAll({ key: 'pr:acme/checkout-api#12' }))[0]
  expect(row.props.flexDirection).toBe('column')
  expect(await ui.find({ key: 'pr:acme/checkout-api#12', text: /^#12.*Retry failed orders.*sam.*Waiting on you$/ })).toBeDefined()
  const alts = svgAlts(row)
  expect(alts).toContain('CI failing')
  expect(alts.some(a => a.startsWith('lee'))).toBe(true)
})
test('an author links to their GitHub profile, a bot to its app page', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, PRS)
  const links = (await ui.findAll({ type: 'Link' })).map((l: any) => [l.props.label, l.props.href])
  expect(links).toContainEqual(['sam', 'https://github.com/sam'])
  expect(links).toContainEqual(['dependabot', 'https://github.com/apps/dependabot'])
})

test('reviewer pictures are read once per pull request fetch, not on every reload', async ($, on) => {
  const { seen } = await mounted($, on, RESULT, PRS)
  await $.ui.mount(PANE)
  await $.command.run({ name: 'watch' } as any).catch(() => {})
  expect(seen.runs.filter(argv => argv.includes('avatars')).length).toBe(1)
})

test('the config sets the range each pane starts on, and a pick holds until the config changes it', async ($, on) => {
  const config = { window: '1h', ranges: { watch: '15m', pull_requests: 'today' } }
  const { ui } = await mounted($, on, RESULT, PRS, config)
  expect(await lit(ui, 'span:today')).toBe(true)
  const watch = await $.ui.mount(PANE)
  expect(await labelOf(watch, 'window')).toBe('Last 15 minutes')
  await ui.press({ key: 'span:month' })
  await $.session.attach({ surface: 'desktop', clientId: 'desktop:again' })
  expect(await lit(ui, 'span:month')).toBe(true)
})
test('the panes read the newest runs each minute only within panesSchedule, and the config always', async ($, on) => {
  // Friday 30 October 2026, 17:58 here: two minutes inside the schedule's hours, then outside them.
  const seen = world(on, RESULT, { panesSchedule: '* 9-17 * * 1-5' }, undefined, undefined, new Date(2026, 9, 30, 17, 58).getTime())
  await $.session.start({ cwd: '/work' } as any)
  const latest = () => seen.runs.filter(r => r.includes('latest')).length
  const before = latest()
  await seen.clock.advance(60_000)
  expect(latest()).toBe(before + 1)
  await seen.clock.advance(60_000)
  await seen.clock.advance(60_000)
  expect(latest()).toBe(before + 1)
})

test('pressing anywhere outside an open dropdown closes it', async ($, on) => {
  const { ui } = await mounted($, on, RESULT, PANE)
  expect(await ui.find({ key: 'dismiss-button' })).toBeUndefined()
  await ui.press({ key: 'priorities' })
  expect(await ui.find({ key: 'pick:priorities:High' })).toBeDefined()
  await ui.press({ key: 'dismiss-button' })
  expect(await ui.find({ key: 'pick:priorities:High' })).toBeUndefined()
  expect(await ui.find({ key: 'dismiss-button' })).toBeUndefined()
})
