import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import { makeKit, type ColorRole, type Kit, type Tone } from './kit'
import type { Part, Problem, PullRequest, Result } from '../types'

// Two panes, so the app can place and size them apart; each can be turned off in the config.
const PANES = {
  watch: { id: 'on-my-watch', title: 'Watch' },
  pull_requests: { id: 'on-my-watch-prs', title: 'Pull requests' },
} as const
// Config and the schedule, for both parts: a pane of its own, opened by /on-my-watch:config.
const CONFIG_PANE = { id: 'on-my-watch-config', title: 'Config' } as const
// A desktop app can start with a short PATH; these are where pup and gh usually live on macOS and Linux.
const TOOL_DIRS = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin'

// The dropdown whose menu is open, by id; empty for none.
const openMenu = atom({ plugin: 'on-my-watch', key: 'openMenu' } as const, '')
const result = atom({ plugin: 'on-my-watch', key: 'result' } as const, null)
const running = atom({ plugin: 'on-my-watch', key: 'running' } as const, null)
const runningSince = atom({ plugin: 'on-my-watch', key: 'runningSince' } as const, null)
const span = atom({ plugin: 'on-my-watch', key: 'span' } as const, '3d')
const hideBots = atom({ plugin: 'on-my-watch', key: 'hideBots' } as const, false)
const prState = atom({ plugin: 'on-my-watch', key: 'prState' } as const, 'open')
// Long lists draw a page at a time: the pull requests' page, and the open repository's page of queries.
const prPage = atom({ plugin: 'on-my-watch', key: 'prPage' } as const, 1)
// Watch narrows to one priority, name or environment; empty is all. The choices come from the config's queries.
const priorityFilter = atom({ plugin: 'on-my-watch', key: 'priorityFilter' } as const, '')
const nameFilter = atom({ plugin: 'on-my-watch', key: 'nameFilter' } as const, '')
const envFilter = atom({ plugin: 'on-my-watch', key: 'envFilter' } as const, '')
const choices = atom({ plugin: 'on-my-watch', key: 'choices' } as const, { names: [], envs: [], envGroups: {}, priorities: [], bots: ['dependabot'] })
const quietEntries = atom({ plugin: 'on-my-watch', key: 'quietEntries' } as const, [])
const groupPrs = atom({ plugin: 'on-my-watch', key: 'groupPrs' } as const, true)
const watchView = atom({ plugin: 'on-my-watch', key: 'watchView' } as const, 'latest')
const runs = atom({ plugin: 'on-my-watch', key: 'runs' } as const, [])
const archived = atom({ plugin: 'on-my-watch', key: 'archived' } as const, null)
const watchWindow = atom({ plugin: 'on-my-watch', key: 'watchWindow' } as const, '')
const avatars = atom({ plugin: 'on-my-watch', key: 'avatars' } as const, {})
const muted = atom({ plugin: 'on-my-watch', key: 'muted' } as const, false)
const scheduleState = atom({ plugin: 'on-my-watch', key: 'scheduleState' } as const, null)
const customFor = atom({ plugin: 'on-my-watch', key: 'customFor' } as const, null)
const cronDraft = atom({ plugin: 'on-my-watch', key: 'cronDraft' } as const, '')
// The config as the Config pane edits it, when it was read and what the schema says of it.
const configDoc = atom({ plugin: 'on-my-watch', key: 'configDoc' } as const, null)
const configReadAt = atom({ plugin: 'on-my-watch', key: 'configReadAt' } as const, '')
const configProblems = atom({ plugin: 'on-my-watch', key: 'configProblems' } as const, [])
const configError = atom({ plugin: 'on-my-watch', key: 'configError' } as const, '')
// Every change the Config pane makes lands here first; Save changes writes it, Discard and Reload drop it.
const configDraft = atom({ plugin: 'on-my-watch', key: 'configDraft' } as const, null)
// The environment groups as typed, [name, members] row by row, and the row being added; null until one changes.
const envRows = atom({ plugin: 'on-my-watch', key: 'envRows' } as const, null)
const envDraft = atom({ plugin: 'on-my-watch', key: 'envDraft' } as const, { name: '', members: '' })

const settingsDraft = atom({ plugin: 'on-my-watch', key: 'settingsDraft' } as const, null)
// The schedule builder: how often, between which hours (or at which), on which days. It reads a cron line back
// into those parts, and makes one from them; a line it can't make is Custom.
type Build = { every: '15m' | '30m' | '1h' | 'once' | 'twice'; allDay: boolean; from: number; to: number; at: number[]; days: number[] }
const EVERY = [
  { value: '15m', label: 'Every 15 minutes' },
  { value: '30m', label: 'Every 30 minutes' },
  { value: '1h', label: 'Every hour' },
  { value: 'once', label: 'Once a day' },
  { value: 'twice', label: 'Twice a day' },
] as const
const STEP: Record<string, number> = { '15m': 15, '30m': 30, '1h': 60 }
// Work hours are 09:00–18:00, Monday to Friday, as the example config's schedule.
const WORK: Build = { every: '1h', allDay: false, from: 9, to: 18, at: [9, 13], days: [1, 2, 3, 4, 5] }
const WEEK = [[1, 'Mon', 'Monday'], [2, 'Tue', 'Tuesday'], [3, 'Wed', 'Wednesday'], [4, 'Thu', 'Thursday'], [5, 'Fri', 'Friday'],
  [6, 'Sat', 'Saturday'], [0, 'Sun', 'Sunday']] as const
const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, '0')}:00` }))
const hh = (h: number, m = 0) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`

function readDays(field: string): number[] | null {
  if (field === '*') return [0, 1, 2, 3, 4, 5, 6]
  const days = new Set<number>()
  for (const part of field.split(',')) {
    const m = /^([0-7])(?:-([0-7]))?$/.exec(part)
    if (!m) return null
    for (let d = Number(m[1]); d <= Number(m[2] ?? m[1]); d++) days.add(d % 7)
  }
  return [...days].sort((a, b) => a - b)
}
function daysField(days: number[]) {
  if (days.length === 7) return '*'
  const runs: number[][] = []
  for (const d of [...days].sort((a, b) => a - b)) {
    const last = runs.at(-1)
    if (last && d === last.at(-1)! + 1) last.push(d)
    else runs.push([d])
  }
  return runs.map(r => (r.length > 2 ? `${r[0]}-${r.at(-1)}` : r.join(','))).join(',')
}
function readBuild(cron: string): Build | null {
  const f = cron.trim().split(/\s+/)
  if (f.length !== 5 || f[2] !== '*' || f[3] !== '*') return null
  const [minute, hour] = f as [string, string]
  const days = readDays(f[4]!)
  const every = ({ '*/15': '15m', '*/30': '30m', 0: '1h' } as Record<string, Build['every']>)[minute]
  if (!days || !every) return null
  if (hour === '*') return { ...WORK, every, allDay: true, days }
  const range = /^(\d{1,2})-(\d{1,2})$/.exec(hour)
  if (range && Number(range[1]) <= Number(range[2]) && Number(range[2]) < 24) return { ...WORK, every, from: Number(range[1]), to: Number(range[2]), days }
  const at = hour.split(',')
  if (every === '1h' && at.length <= 2 && at.every(h => /^\d{1,2}$/.test(h) && Number(h) < 24))
    return { ...WORK, every: at.length === 1 ? 'once' : 'twice', at: at.map(Number), days }
  return null
}
function cronOfBuild(b: Build) {
  const daily = b.every === 'once' || b.every === 'twice'
  const minute = ({ '15m': '*/15', '30m': '*/30' } as Record<string, string>)[b.every] ?? '0'
  const hour = daily ? b.at.slice(0, b.every === 'once' ? 1 : 2).join(',') : b.allDay ? '*' : `${b.from}-${b.to}`
  return `${minute} ${hour} * * ${daysField(b.days)}`
}
// What a build runs, in words: `Every 30 minutes from 09:00 to 18:30, Monday to Friday`.
function describeBuild(b: Build) {
  const order = WEEK.filter(([d]) => b.days.includes(d))
  const at = WEEK.map(([d]) => d as number)
  const unbroken = order.length > 1 && order.every(([d], i) => i === 0 || at.indexOf(d) === at.indexOf(order[i - 1]![0]) + 1)
  const days = b.days.length === 7 ? 'every day'
    : b.days.length === 2 && b.days.includes(0) && b.days.includes(6) ? 'weekends'
      : unbroken && order.length > 2 ? `${order[0]![2]} to ${order.at(-1)![2]}`
        : order.map(([, , name]) => name).join(', ')
  const step = STEP[b.every]
  const when = b.every === 'once' ? `Once a day at ${hh(b.at[0]!)}`
    : b.every === 'twice' ? `Twice a day at ${hh(b.at[0]!)} and ${hh(b.at[1]!)}`
      : `${EVERY.find(e => e.value === b.every)!.label}${b.allDay ? ', all day' : ` from ${hh(b.from)} to ${hh(b.to, 60 - step!)}`}`
  return `${when}, ${days}`
}
// The width, in cells, of every label in the Config pane, so the fields after them line up.
const LABEL_WIDTH = 18
// Fields for short values, in cells: `15m`, `30`.
const SHORT_FIELDS: Record<string, number> = { window: 12, historyDays: 8 }

// A query's priority: 1, 2 or 3, the most urgent first.
const PRIORITY_NAMES = ['High', 'Medium', 'Low']
// The rows whose field the schema requires, by row key: their labels carry a red asterisk.
const REQUIRED = new Set(['site', 'window', 'field:repo', 'field:name',
  'field:service', 'field:label', 'field:env', 'field:priority', 'field:source', 'field:query', 'field:line'])
// The widths, in cells, of History's columns: when and the window, then each count.
const HISTORY_WHEN_WIDTH = 22
const HISTORY_COUNT_WIDTH = 7
// The width, in cells, of an environment group's name field, so the members after them line up.
const ENV_GROUP_WIDTH = 18
const CUSTOM = { value: 'custom', label: 'Custom…' }
// A pull request's state as GitHub gives it: Closed is closed without merging.
const STATES = [
  { value: 'open', label: 'Open' },
  { value: 'merged', label: 'Merged' },
  { value: 'closed', label: 'Closed' },
] as const

// One change to the draft: `set` a JSON value at a dotted path (`+` adds to a list) or `delete` it. Nothing is written.
function applyEdit(o: any, [action, path, json]: string[]) {
  const keys = path!.split('.')
  const last = keys.pop()!
  let node = o
  for (const k of keys) node = Array.isArray(node) ? node[Number(k)] : (node[k] ??= {})
  if (action === 'delete') {
    if (Array.isArray(node)) node.splice(Number(last), 1)
    else delete node[last]
  } else if (last === '+') node.push(JSON.parse(json!))
  else node[Array.isArray(node) ? Number(last) : last] = JSON.parse(json!)
}
async function saveConfig($: any, args: string[]) {
  const base = (await read($, configDraft)) ?? (await read($, configDoc))
  const next = JSON.parse(JSON.stringify(base ?? {}))
  applyEdit(next, args)
  await update($, configDraft, () => next)
}
// Save changes: what is still being typed joins the draft, then the checker checks the whole of it and writes it,
// keeping the file it replaces.
async function saveAll($: any) {
  await saveSettings($, (await read($, settingsDraft)) ?? {})
  const groups = await read($, envRows)
  if (groups) {
    const names = groups.map(([name]) => name.trim())
    if (names.some(n => !n) || new Set(names).size !== names.length) return update($, configError, () => 'Each environment group needs a name of its own.')
    const object = Object.fromEntries(groups.map(([name, members]) => [name.trim(), list(members)]))
    await saveConfig($, groups.length ? ['set', 'environments', JSON.stringify(object)] : ['delete', 'environments'])
  }
  const typed = await read($, customFor)
  if (typed !== null) await setSchedule($, await read($, cronDraft), typed)
  const draft = await read($, configDraft)
  if (!draft) return
  const done = await checker($, ['config', 'replace'], JSON.stringify(draft))
  const refused = done.exitCode === 0 ? '' : done.stderr.trim() || 'the config was not saved'
  await update($, configError, () => refused)
  if (refused) return
  await discard($)
  await readPanes($)
  await scheduleCommand($, ['status'])
}
async function discard($: any) {
  for (const clear of [() => update($, configDraft, () => null), () => update($, settingsDraft, () => null),
    () => update($, customFor, () => null), () => update($, envRows, () => null)]) await clear()
}

// The settings the Config pane edits: what a field shows of the config, and the JSON it saves (null takes it out).
const list = (v: string) => v.split(',').map(x => x.trim()).filter(Boolean)
const listJson = (v: string) => (list(v).length ? JSON.stringify(list(v)) : null)
const SETTINGS = [
  { path: 'site', section: 'watch', label: 'Datadog site', hint: 'datadoghq.com', of: (d: any) => d.site ?? '', json: (v: string) => JSON.stringify(v) },
  { path: 'window', section: 'watch', label: 'Window', hint: '1h', of: (d: any) => d.window ?? '', json: (v: string) => JSON.stringify(v) },
  { path: 'historyDays', section: 'watch', label: 'History rotation', unit: 'days', hint: '30', of: (d: any) => (d.historyDays == null ? '' : String(d.historyDays)), json: (v: string) => v || null },
  { path: 'bots', section: 'prs', label: 'Bots', hint: 'dependabot, renovate', of: (d: any) => (d.bots ?? ['dependabot']).join(', '), json: listJson },
] as const
// The settings as typed, each changed one put into the draft.
async function saveSettings($: any, typed: Record<string, string>) {
  for (const f of SETTINGS) {
    const doc = ((await read($, configDraft)) ?? (await read($, configDoc))) as any
    const v = typed[f.path]?.trim()
    if (v === undefined || v === f.of(doc ?? {})) continue
    const json = f.json(v)
    await saveConfig($, json === null ? ['delete', f.path] : ['set', f.path, json])
  }
  await update($, settingsDraft, () => null)
}

// The Config pane: the file and what it holds, settings, environments, panes and notifications, and the schedule.
async function configView($: any, k: Kit, narrow = false) {
  const { Box, Text } = k
  const canType = !!k.Input
  const open = await read($, openMenu)
  const dirtyDraft = await read($, configDraft)
  const doc = (dirtyDraft ?? (await read($, configDoc))) as any
  const readAt = await read($, configReadAt)
  const problems = await read($, configProblems)
  const saveError = await read($, configError)
  const state = await read($, scheduleState)
  const custom = await read($, customFor)
  const draft = await read($, cronDraft)
  const changes = await read($, settingsDraft)
  // The environments the config's queries already use, for the query form's dropdown.
  const environments = environmentList(doc)
  const picker = (id: string, letter: string | undefined, options: readonly { value: string; label: string }[], value: string, set: (v: string) => unknown) =>
    pick(k, $, open, id, options, value, set, letter)

  // A section: its icon and name, its actions at the right, then what it holds.
  const section = (key: string, icon: string, title: string, trailing: unknown, ...body: unknown[]) =>
    k.Section({ id: `card:${key}`, title, icon, trailing, children: <Box key={`body:${key}`} flexDirection="column" rowGap={1}>{body}</Box> })
  // A group's name inside a form, dim, above the fields it heads.
  const group = (key: string, text: string) => <Box key={`group:${key}`} marginTop={1}><Text dimColor>{text}</Text></Box>
  // A labelled line: every label takes the same width, so the fields after them line up.
  const row = (key: string, label: string, hint: string | undefined, ...control: unknown[]) =>
    k.Field({
      id: `row:${key}`, label, required: REQUIRED.has(key), hint, labelWidth: LABEL_WIDTH,
      children: <Box key={`control:${key}`} flexDirection="row" flexGrow={1} minWidth={0} columnGap={2} alignItems="center" flexWrap="wrap">{control}</Box>,
    })
  const chip = (id: string, label: string, active: boolean, onToggle: () => unknown, letter?: string) => ({ id, label, active, onToggle, letter })
  const toggle = (path: string, label: string, on: boolean) => chip(`set:${path}`, label, on, () => saveConfig($, ['set', path, String(!on)]))

  // The schedule builder for one entry ('' is every query): each change saves the cron line it makes.
  const cronPicker = (entry: string, cron: string, extra: { value: string; label: string }[] = [], same = false) => {
    // `same`: it has no line of its own and follows Watch's, so only the dropdown shows, on Same as Watch.
    if (same) {
      const from = readBuild(cron) ?? WORK
      return (
        <Box key={`picker:${entry}`} flexDirection="row">
          {picker(`cron:${entry}`, undefined, [...extra, ...EVERY, CUSTOM], 'default', (v: string) => (v === CUSTOM.value
            ? Promise.all([update($, customFor, () => entry), update($, cronDraft, () => cron)])
            : v === 'default' ? null : setSchedule($, cronOfBuild({ ...from, every: v as Build['every'] }), entry)))}
        </Box>
      )
    }
    const built = custom === entry ? null : readBuild(cron)
    const save = (b: Build) => setSchedule($, cronOfBuild(b), entry)
    const base = built ?? WORK
    const pickEvery = (v: string) => {
      if (v === CUSTOM.value) return Promise.all([update($, customFor, () => entry), update($, cronDraft, () => cron)])
      if (v === 'default') return setSchedule($, v, entry)
      return save({ ...base, every: v as Build['every'] })
    }
    const daily = built && (built.every === 'once' || built.every === 'twice')
    return (
      <Box key={`picker:${entry}`} flexDirection="column" rowGap={1}>
        <Box flexDirection="row" columnGap={2} alignItems="center" flexWrap="wrap">
          {picker(`cron:${entry}`, entry ? undefined : 'cron', [...extra, ...EVERY, CUSTOM], built ? built.every : CUSTOM.value, pickEvery)}
          {built && !daily && !built.allDay && [
            <Text key="from-word" dimColor>from</Text>,
            picker(`from:${entry}`, undefined, HOURS, String(built.from), v => save({ ...built, from: Number(v), to: Math.max(built.to, Number(v)) })),
            <Text key="to-word" dimColor>to</Text>,
            picker(`to:${entry}`, undefined, HOURS, String(built.to), v => save({ ...built, to: Number(v), from: Math.min(built.from, Number(v)) })),
          ]}
          {built && !daily && k.Chips({ id: `allday:${entry}`, chips: [chip('allday', 'All day', built.allDay, () => save({ ...built, allDay: !built.allDay }))] })}
          {daily && [
            <Text key="at-word" dimColor>at</Text>,
            picker(`at1:${entry}`, undefined, HOURS, String(built.at[0]), v => save({ ...built, at: [Number(v), built.at[1] ?? 13] })),
            ...(built.every === 'twice' ? [<Text key="and-word" dimColor>and</Text>,
              picker(`at2:${entry}`, undefined, HOURS, String(built.at[1] ?? 13), v => save({ ...built, at: [built.at[0]!, Number(v)] }))] : []),
          ]}
        </Box>
        {built && (
          <Box key={`days:${entry}`} flexDirection="row" columnGap={1} alignItems="center" flexWrap="wrap">
            {k.Chips({
              id: `days:${entry}`,
              chips: WEEK.map(([d, short]) => chip(`day:${d}`, short, built.days.includes(d), () => {
                const days = built.days.includes(d) ? built.days.filter(x => x !== d) : [...built.days, d]
                return days.length ? save({ ...built, days }) : null // a schedule needs one day at least
              })),
            })}
            {k.Action({ id: `work:${entry}`, label: 'Use work hours', onPress: () => save({ ...WORK, every: daily ? '1h' : built.every }) })}
          </Box>
        )}
        {built && <Box key={`cron-line:${entry}`}><Text dimColor wrap="wrap">{describeBuild(built)}</Text></Box>}
        {!built && canType && k.TextField({
          id: `cron-input:${entry}`, value: custom === entry ? draft : cron, placeholder: '0 9-18 * * 1-5',
          onChange: (v: string) => update($, cronDraft, () => v), onSubmit: (v: string) => update($, cronDraft, () => v).then(() => saveAll($)),
        })}
        {!built && <Text dimColor>minute hour day month weekday</Text>}
      </Box>
    )
  }

  // A setting's field: typing keeps a draft; submitting it, or Save changes, saves what changed.
  const setting = (f: typeof SETTINGS[number], hint?: string) => row(f.path, f.label, hint, canType
    ? k.TextField({
      id: `set:${f.path}`, value: changes?.[f.path] ?? f.of(doc), placeholder: f.hint,
      // A short value gets a short field; the rest take the line.
      width: SHORT_FIELDS[f.path], unit: 'unit' in f ? f.unit : undefined,
      onChange: (v: string) => update($, settingsDraft, d => ({ ...(d ?? {}), [f.path]: v })),
      onSubmit: (v: string) => update($, settingsDraft, d => ({ ...(d ?? {}), [f.path]: v })).then(() => saveAll($)),
    })
    : <Text key={`value:${f.path}`}>{f.of(doc) || '—'}</Text>)

  const reload = k.Action({ id: 'reload', label: 'Reload', letter: 'reload', onPress: () => discard($).then(() => readPanes($)) })
  if (!doc) {
    return (
      <Box flexDirection="column" rowGap={1}>
        <Text dimColor>No config yet. Put it in ~/.on-my-watch/config.json, then press Reload.</Text>
        <Box flexDirection="row">{reload}</Box>
      </Box>
    )
  }
  const repos = (Array.isArray(doc.repos) ? doc.repos : []) as any[]
  const queries = repos.flatMap(r => r?.queries ?? [])
  const envs = environments.length
  // Unsaved: the draft, settings typed, environment groups, or a cron line typed.
  const groupRows = await read($, envRows)
  const dirty = !!dirtyDraft || !!groupRows || custom !== null || SETTINGS.some(f => changes?.[f.path] !== undefined && changes[f.path]!.trim() !== f.of(doc))
  const saveBar = (
    <Box key="save-bar" flexDirection="row" columnGap={1} alignItems="center" flexWrap="wrap">
      {dirty && [
        k.Tag({ id: 'unsaved', text: 'Unsaved changes', tone: 'warning', emphasis: 'plain' }),
        k.Action({ id: 'discard-config', label: 'Discard', onPress: () => discard($) }),
        k.Action({ id: 'save-config', label: 'Save changes', primary: true, onPress: () => saveAll($) }),
      ]}
      {reload}
      {/* Repositories and queries are edited in the file: its $schema gives the editor checks and completion. */}
      {k.Action({ id: 'open-config', label: 'Open in editor', icon: 'open-in-editor', onPress: () => openConfig($) })}
    </Box>
  )
  const newGroup = await read($, envDraft)
  const stateLine = state && (
    <Box flexDirection="row" columnGap={2} alignItems="center">
      {state.paused
        ? <Box key="schedule-state" flexDirection="row" columnGap={1} alignItems="center">
          {k.Icon({ id: 'schedule-paused', name: 'pause', alt: 'paused', role: 'warning' })}
          {k.Tag({ id: 'paused-since', text: `Paused since ${when(state.paused)}`, tone: 'warning', emphasis: 'plain' })}
        </Box>
        : <Box key="schedule-state" flexDirection="row" columnGap={1} alignItems="center">
          {k.Icon({ id: 'schedule-running', name: 'dot', alt: 'running', role: 'success', glyph: '' })}
          {k.Tag({ id: 'running', text: 'Running', tone: 'success', emphasis: 'plain' })}
          {state.next && <Text key="next" dimColor>{`next ${when(state.next)}`}</Text>}
        </Box>}
      {state.paused
        ? k.Action({ id: 'resume', label: 'Resume', icon: 'play', onPress: () => scheduleCommand($, ['resume']) })
        : k.Action({ id: 'pause', label: 'Pause', icon: 'pause', onPress: () => scheduleCommand($, ['pause']) })}
    </Box>
  )
  // A refusal can name every query it breaks: the first three say enough.
  const errorLines = saveError ? saveError.split('\n') : []
  return (
    <Box flexDirection="column" rowGap={1}>
      {section('file', 'log', 'Config file', saveBar,
        <Box key="config-file"><Text dimColor>~/.on-my-watch/config.json</Text></Box>,
        <Box key="config-counts" flexDirection="row" flexWrap="wrap" columnGap={2}>
          {[plural(repos.length, 'repository', 'repositories'), plural(queries.length, 'query', 'queries'), plural(envs, 'environment')].map(t => <Text key={t} dimColor>{t}</Text>)}
        </Box>,
        <Box key="config-state" flexDirection="row" columnGap={2} alignItems="center">
          {k.Tag({ id: 'valid', text: problems.length ? 'not valid' : 'valid', tone: problems.length ? 'danger' : 'success', emphasis: 'plain' })}
          {readAt && <Text key="read" dimColor>{`read ${time(readAt)}`}</Text>}
        </Box>,
        ...problems.slice(0, 3).map((p: string) => <Text key={`problem:${p}`} color={k.tokens.color.danger} wrap="truncate-end">{p}</Text>),
        errorLines.length > 0 && k.Notice({
          id: 'config-error', tone: 'danger', title: 'Not saved:',
          text: [...errorLines.slice(0, 3), ...(errorLines.length > 3 ? [`and ${errorLines.length - 3} more`] : [])].join('\n'),
        }))}

      {section('watch', 'settings', 'General', null,
        ...SETTINGS.filter(f => f.section === 'watch').map(f => setting(f, f.path === 'window' ? 'A number and m, h or d: 15m, 4h, 7d' : undefined)))}

      {(() => {
        // Environment groups: each a name and the envs it covers, comma-separated; the panes show it as one.
        const rows = (groupRows ?? Object.entries((doc.environments ?? {}) as Record<string, string[]>).map(([n, m]) => [n, m.join(', ')])) as [string, string][]
        const setRows = (next: [string, string][]) => update($, envRows, () => next)
        const field = (key: string, value: string, hint: string, onChange: (v: string) => unknown, width?: number) =>
          k.TextField({ id: key, value, placeholder: hint, width, onChange, onSubmit: () => saveAll($) })
        // On the desktop each group is its name and chips, each taking effect at once; the terminal, which draws no
        // dropdown to pick from, types members as a comma-separated list.
        const chips = k.can.draw
        const known = [...new Set([...environments.flatMap(([, m]) => m), ...rows.flatMap(([, m]) => list(m))])]
        const change = (next: [string, string][]) => setRows(next).then(() => saveAll($))
        const removeButton = (i: number) => k.Action({ id: `env-remove:${i}`, label: 'Remove', onPress: () => (chips ? change : setRows)(rows.filter((_, j) => j !== i)) })
        const members = (i: number, text: string) => k.Chips({
          id: `env-chips:${i}`,
          chips: list(text).map(m => ({
            id: m, label: m, active: true, icon: k.Icon({ id: `env-chip-close:${i}:${m}`, name: 'close', alt: `Remove ${m}` }),
            onToggle: () => change(rows.map((r, j) => (j === i ? [r[0], list(r[1]).filter(x => x !== m).join(', ')] : r))),
          })),
        })
        return section('envs', 'breakdown', 'Environments', <Text dimColor>Shown as one in Watch</Text>,
          ...(rows.length ? [] : [<Box key="envs-none"><Text dimColor>No groups: each environment shows on its own.</Text></Box>]),
          ...rows.map(([name, text], i) => chips
            ? (
              <Box key={`env-row:${i}`} flexDirection="column" rowGap={1}>
                <Box flexDirection="row" columnGap={1} alignItems="center" justifyContent="space-between">
                  {field(`env-group:${i}`, name, 'Name', v => setRows(rows.map((r, j) => (j === i ? [v, r[1]] : r))), ENV_GROUP_WIDTH)}
                  {removeButton(i)}
                </Box>
                <Box flexDirection="row" flexWrap="wrap" columnGap={1} rowGap={1} alignItems="center">
                  {members(i, text)}
                  {picker(`env-add:${i}`, undefined, [{ value: '', label: '+ add' }, ...known.filter(x => !list(text).includes(x)).map(x => ({ value: x, label: x }))], '',
                    (v: string) => v && change(rows.map((r, j) => (j === i ? [r[0], [...list(r[1]), v].join(', ')] : r))))}
                </Box>
              </Box>
            )
            : canType && narrow
              // Narrow: the name and Remove, then the members on a line of their own.
              ? (
                <Box key={`env-row:${i}`} flexDirection="column">
                  <Box flexDirection="row" columnGap={1} alignItems="center" justifyContent="space-between">
                    {field(`env-group:${i}`, name, 'Name', v => setRows(rows.map((r, j) => (j === i ? [v, r[1]] : r))), ENV_GROUP_WIDTH)}
                    {removeButton(i)}
                  </Box>
                  {field(`env-members:${i}`, text, 'Production, Canary', v => setRows(rows.map((r, j) => (j === i ? [r[0], v] : r))))}
                </Box>
              )
              : (
                <Box key={`env-row:${i}`} flexDirection="row" columnGap={1} alignItems="center">
                  {canType ? [
                    field(`env-group:${i}`, name, 'Name', v => setRows(rows.map((r, j) => (j === i ? [v, r[1]] : r))), ENV_GROUP_WIDTH),
                    field(`env-members:${i}`, text, 'Production, Canary', v => setRows(rows.map((r, j) => (j === i ? [r[0], v] : r)))),
                  ] : <Text>{`${name}: ${text}`}</Text>}
                  {removeButton(i)}
                </Box>
              )),
          canType && (
            <Box key="env-row:new" flexDirection="row" flexWrap="wrap" columnGap={1} rowGap={1} alignItems="center">
              {field('env-group-new', newGroup.name, 'Name, such as Production', v => update($, envDraft, x => ({ ...x, name: v })), ENV_GROUP_WIDTH)}
              {chips
                ? picker('env-new-first', undefined, [{ value: '', label: 'Pick an environment' }, ...known.map(x => ({ value: x, label: x }))], list(newGroup.members)[0] ?? '',
                  (v: string) => update($, envDraft, x => ({ ...x, members: v })))
                : field('env-members-new', newGroup.members, 'Production, Canary', v => update($, envDraft, x => ({ ...x, members: v })))}
              {k.Action({
                id: 'env-add', label: 'Add', primary: true, onPress: async () => {
                  if (!newGroup.name.trim() || !list(newGroup.members).length) return update($, configError, () => 'A group needs a name and at least one environment.')
                  await (chips ? change : setRows)([...rows, [newGroup.name.trim(), newGroup.members]])
                  await update($, envDraft, () => ({ name: '', members: '' }))
                },
              })}
            </Box>
          ))
      })()}

      {section('prs', 'merged', 'Pull requests', null,
        ...(!k.can.draw
          ? SETTINGS.filter(f => f.section === 'prs').map(f => setting(f, 'Separate usernames with commas: dependabot, renovate'))
          // On the desktop, a chip per bot; typing a name and Enter adds one.
          : [row('bots', 'Bots', undefined,
            k.Chips({
              id: 'bot-chips',
              chips: ((doc.bots ?? ['dependabot']) as string[]).map(b => ({
                id: b, label: b, active: true, icon: k.Icon({ id: `bot-chip-close:${b}`, name: 'close', alt: `Remove ${b}` }),
                onToggle: () => saveConfig($, ['set', 'bots', JSON.stringify(((doc.bots ?? ['dependabot']) as string[]).filter(x => x !== b))]).then(() => saveAll($)),
              })),
            }),
            canType && k.TextField({
              id: 'bot-add', value: '', placeholder: '+ add a bot', width: 16, onChange: () => undefined,
              onSubmit: (v: string) => v.trim() && saveConfig($, ['set', 'bots', JSON.stringify([...new Set([...((doc.bots ?? ['dependabot']) as string[]), v.trim()])])]).then(() => saveAll($)),
            }))]))}

      {section('notify', 'bell', 'Panes and notifications', muteControl(k, $, await read($, muted)),
        row('panes', 'Show', undefined, k.Chips({ id: 'show', chips: [toggle('panes.watch', 'Watch', doc.panes?.watch !== false), toggle('panes.pull_requests', 'Pull requests', doc.panes?.pull_requests !== false)] })),
        row('notify', 'Notify', undefined, k.Chips({ id: 'notify', chips: [toggle('notify.watch', 'Watch', doc.notify?.watch === true), toggle('notify.pull_requests', 'Pull requests', doc.notify?.pull_requests === true)] })))}

      {section('schedule', 'schedule', 'Schedule', stateLine,
        ...(!doc.schedule ? [<Text key="no-schedule" dimColor>No schedule yet.</Text>] : [
          group('watch-schedule', 'Watch'),
          cronPicker('', doc.schedule),
          group('prs-schedule', 'Pull requests'),
          cronPicker('prs', doc.pullRequestsSchedule ?? doc.schedule, [{ value: 'default', label: 'Same as Watch' }], !doc.pullRequestsSchedule && custom !== 'prs'),
          ...(ownSchedules(doc).length ? [
            group('own', 'Own schedules'),
            ...ownSchedules(doc).map(o => k.Section({
              id: `own:${o.entry}`, title: o.entry.split('|').filter(Boolean).join(' › '),
              children: cronPicker(o.entry, o.schedule, [{ value: 'default', label: 'Same as every query' }]),
            })),
          ] : []),
        ]))}
    </Box>
  )
}


// The engine caps a process at 10 minutes; a scheduled run has no cap.
async function checker($: any, args: string[], stdin?: string) {
  const script = `${$.plugin.root}/bin/on_my_watch.py`
  const timeoutMs = args[0] === 'run' ? 600_000 : 30_000
  // Windows has no /usr/bin/env and names it python; its own PATH already finds the tools.
  if ((await $.env.get('OS')) === 'Windows_NT') return $.process.run(['python', script, ...args], { timeoutMs, stdin })
  const path = [await $.env.get('PATH'), TOOL_DIRS].filter(Boolean).join(':')
  return $.process.run(['/usr/bin/env', 'python3', script, ...args], { env: { PATH: path }, timeoutMs, stdin })
}

async function load($: any) {
  const done = await checker($, ['latest'])
  if (done.exitCode !== 0) return
  const latest = JSON.parse(done.stdout || '{}')
  await update($, result, () => (latest.checkedAt || latest.prsCheckedAt ? latest : null))
  const quiet = await checker($, ['notifications', 'status'])
  if (quiet.exitCode === 0) {
    const state = JSON.parse(quiet.stdout || '{}')
    await update($, muted, () => state.muted === true)
    await update($, quietEntries, () => state.quiet ?? [])
  }
  const scheduled = await checker($, ['schedule', 'status'])
  if (scheduled.exitCode === 0) await update($, scheduleState, () => JSON.parse(scheduled.stdout || 'null'))
  // Pictures change only when pull requests are fetched: read them again only then, not every minute.
  if (latest.prsCheckedAt && latest.prsCheckedAt !== picturesFor) {
    const pictures = await checker($, ['avatars'])
    if (pictures.exitCode === 0) {
      await update($, avatars, () => JSON.parse(pictures.stdout || '{}'))
      picturesFor = latest.prsCheckedAt
    }
  }
}
// The pull request fetch the pictures in `avatars` were read after.
let picturesFor: string | undefined

// The config's `ranges` as last applied to the panes.
let rangesFor: string | undefined

// Whether one cron field, such as `*/15`, `9-17` or `1,3,5`, takes this value.
function cronField(field: string, value: number, low: number, high: number) {
  return field.split(',').some(part => {
    const [range, by] = part.split('/')
    const [from, to] = range === '*' ? [low, high] : range.includes('-') ? range.split('-').map(Number) : [Number(range), by ? high : Number(range)]
    return value >= from && value <= to && (value - from) % Number(by ?? 1) === 0
  })
}
// Whether a five-field cron line takes this minute. Sunday is 0 or 7; day of month and weekday, both set, take either.
function cronMatches(cron: string, at: Date) {
  const [minute, hour, date, month, weekday] = cron.trim().split(/\s+/)
  const onDate = cronField(date, at.getDate(), 1, 31)
  const onWeekday = cronField(weekday, at.getDay(), 0, 7) || (at.getDay() === 0 && cronField(weekday, 7, 0, 7))
  const onDay = date === '*' || weekday === '*' ? onDate && onWeekday : onDate || onWeekday
  return cronField(minute, at.getMinutes(), 0, 59) && cronField(hour, at.getHours(), 0, 23) && cronField(month, at.getMonth() + 1, 1, 12) && onDay
}

// Each minute: the config always, the newest runs only within `panesSchedule` when the config sets one.
async function tick($: any) {
  await readPanes($)
  const every = ((await read($, configDoc)) as any)?.panesSchedule
  if (typeof every !== 'string' || cronMatches(every, new Date(await $.clock.now()))) await load($)
}

// `panes` in ~/.on-my-watch/config.json; a pane left out is on.
// Every environment the config knows, as [group, members]: the Environments section's groups in its order, then each
// env the queries use that no group names, on its own. The Watch filter, the query form and the counts all read this.
function environmentList(doc: any): [string, string[]][] {
  const groups = Object.entries((doc?.environments ?? {}) as Record<string, string[]>).filter(([, m]) => Array.isArray(m))
  const named = new Set(groups.flatMap(([, m]) => m))
  const loose = [...new Set(((doc?.repos ?? []) as any[]).flatMap(r => r?.queries ?? []).map((q: any) => q.env).filter(Boolean))] as string[]
  return [...groups, ...loose.filter(e => !named.has(e)).map(e => [e, [e]] as [string, string[]])]
}

async function readPanes($: any) {
  let panes: Partial<Record<Part, boolean>> = {}
  try {
    const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
    const config = JSON.parse(await $.fs.read(`${home}/.on-my-watch/config.json`))
    panes = config.panes ?? {}
    await update($, configDoc, () => config)
    // The ranges the panes start on, set again only when the config changes them, so a pick in a pane holds till then.
    const ranges = JSON.stringify(config.ranges ?? {})
    if (ranges !== rangesFor) {
      rangesFor = ranges
      if (config.ranges?.pull_requests) await Promise.all([update($, span, () => config.ranges.pull_requests), update($, prPage, () => 1)])
      if (typeof config.ranges?.watch === 'string') await update($, watchWindow, () => config.ranges.watch)
    }
    // A refusal belongs to the file it was made against: a fresh read leaves it behind.
    await update($, configError, () => '')
    await update($, configReadAt, () => new Date().toISOString())
    const checked = await checker($, ['validate'])
    const verdict = checked.stdout.trim()
    await update($, configProblems, () => (checked.exitCode === 0 && verdict === 'config.json holds to the schema' ? [] : (verdict || checked.stderr.trim()).split('\n')))
    const repos = (Array.isArray(config.repos) ? config.repos : []) as any[]
    const queries = repos.flatMap(repo => repo?.queries ?? [])
    const distinct = (values: unknown[]) => [...new Set(values.filter(v => v !== undefined && v !== null && v !== ''))]
    await update($, choices, () => ({
      names: repos.map(repo => repo?.name).filter(Boolean),
      // A grouped env shows as its group, once; the rest as themselves.
      envs: environmentList(config).map(([group]) => group),
      envGroups: (config.environments && typeof config.environments === 'object' ? config.environments : {}) as Record<string, string[]>,
      // The priorities the queries use, most urgent first, by name: High, Medium, Low.
      priorities: (distinct(queries.map((q: any) => q.priority)) as number[]).sort((a, b) => a - b).map(n => PRIORITY_NAMES[n - 1] ?? `P${n}`),
      bots: Array.isArray(config.bots) ? config.bots : ['dependabot'],
    }))
  } catch {} // no config yet: both panes, the Watch one saying where it goes
  return { watch: panes.watch !== false, pull_requests: panes.pull_requests !== false }
}

// The newest run and the config, so a pane draws them however it comes to open.
async function ready($: any) {
  await load($)
  return readPanes($)
}

// The ids of the panes left open, kept between sessions: a command adds its pane, closing one takes it out, and a new
// session or an attaching app opens those again. An unload is not the person closing it, so it keeps its place.
const OPEN_KEY = 'openPanes'
const ALL_PANES = [PANES.watch, PANES.pull_requests, CONFIG_PANE]
// Watch and Pull requests only while the config keeps them on; Config always.
const shown = (id: string, on: Record<Part, boolean>) => (id === PANES.watch.id ? on.watch : id === PANES.pull_requests.id ? on.pull_requests : true)

async function remembered($: any): Promise<string[]> {
  const ids = await $.store.get(OPEN_KEY)
  return Array.isArray(ids) ? ids : []
}

async function forget($: any, id: string) {
  await $.store.set(OPEN_KEY, (await remembered($)).filter(open => open !== id))
}

// One command, one pane: it opens in front, is remembered, and leaves the others as they are.
async function openPane($: any, pane: (typeof ALL_PANES)[number]) {
  try {
    const on = await ready($)
    if (!shown(pane.id, on)) return $.ui.toast(`on-my-watch: the ${pane.title} pane is turned off in the config`)
    await $.ui.open({ ...pane, focus: true })
    await $.store.set(OPEN_KEY, [...new Set([...(await remembered($)), pane.id])])
  } catch (error) {
    $.ui.toast(`on-my-watch: ${String(error)}`)
  }
}

// The panes left open last time, those the config still shows; none on a first run or once closed. Watch goes last,
// the last pane opened being the one shown, so a reload that reopens them keeps Watch in front.
async function reopen($: any) {
  const on = await ready($)
  const ids = await remembered($)
  const up = new Set((await $.ui.panes()).map((p: any) => p.id))
  for (const pane of [...ALL_PANES].reverse()) if (ids.includes(pane.id) && !up.has(pane.id) && shown(pane.id, on)) await $.ui.open(pane)
}

// Set only by a run this load of the module started. State outlives a reload but the run doesn't, so a `running`
// flag with this unset is left over from before the reload and must not hold Refresh back.
let runHere = false

async function checkNow($: any, part: Part | 'all') {
  if (runHere) return // one run at a time
  runHere = true
  await update($, running, () => part)
  await update($, runningSince, () => new Date().toISOString())
  try {
    const chosen = part === 'pull_requests' ? '' : await read($, watchWindow)
    const done = await checker($, [...(part === 'all' ? ['run'] : ['run', part]), ...(chosen ? ['--window', chosen] : [])])
    if (done.exitCode !== 0) $.ui.toast(`on-my-watch: check failed: ${done.stderr.trim().split('\n').pop()}`)
    await load($)
  } finally {
    runHere = false
    await update($, running, () => null)
  }
}

// pup signs in through the browser and waits for it, up to the engine's 10-minute cap; then Watch checks again.
async function signIn($: any) {
  const path = [await $.env.get('PATH'), TOOL_DIRS].filter(Boolean).join(':')
  const done = await $.process.run(['pup', 'auth', 'login'], { env: { PATH: path }, timeoutMs: 600_000 })
  if (done.exitCode !== 0) return $.ui.toast(`on-my-watch: sign-in failed: ${done.stderr.trim().split('\n').pop()}`)
  await checkNow($, 'watch')
}

// Opt-in AI: nothing reaches Claude until Investigate is pressed. `investigate` in the config picks the
// session (a new one by default, or this one), a skill the problem is handed to, and the `prompt` and
// `problem` templates; a query's own `investigate` overrides each template for its problem.
async function investigate($: any, r: Result, problems: Problem[], surface: string) {
  const first = problems[0]!
  const config = (await read($, configDoc)) as any
  const options = config?.investigate ?? {}
  const own = (config?.repos ?? []).find((c: any) => c.name === first.name)?.queries
    ?.find((q: any) => q.service === first.service && q.env === first.env && q.label === first.label)?.investigate ?? {}
  const prompt = own.prompt ?? options.prompt
  const problem = own.problem ?? options.problem
  const fill = (template: string, values: Record<string, unknown>) =>
    template.replace(/\{\{(\w+)\}\}/g, (all, name) => (name in values ? String(values[name] ?? '') : all))
  const lines = problems.map(p => problem
    ? fill(problem, { name: p.name, repo: p.repo, env: p.env, priority: p.priority != null ? `P${p.priority}` : '', service: p.service,
      label: p.label, value: p.value, alert: p.alert, source: p.source, query: p.query, link: p.link })
    : `- ${p.priority != null ? `P${p.priority} ` : ''}${p.service ? `${p.service}: ` : ''}${p.label} is ${p.value}${p.alert ? ` (${p.alert})` : ''}, ${p.source} query \`${p.query}\`. Datadog: ${p.link}`)
  const body = prompt
    ? fill(prompt, { name: first.name, repo: first.repo, env: first.env, window: r.window, checkedAt: r.checkedAt,
      from: r.span?.from, to: r.span?.to, problems: lines.join('\n') })
    : [`Investigate ${first.name} (${first.repo}) in ${first.env}, in the ${r.window} before ${r.checkedAt ?? 'the last check'}.`, ...lines].join('\n')
  if (options.session !== 'current' && (await openSession($, options.skill ? `/${options.skill} ${body}` : body, surface))) return
  if (options.skill) await $.command.run({ command: options.skill, args: body })
  else await $.prompt.submit({ text: body })
}

// A new interactive session in this session's folder: the desktop app's own link, or a Terminal window.
// shortcut: macOS only (`open`, Terminal.app); elsewhere the command fails and Investigate stays in this session.
async function openSession($: any, text: string, surface: string) {
  const cwd = await $.session.cwd()
  const quote = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`
  const argv = surface === 'terminal'
    ? ['osascript', '-e', 'on run argv', '-e', 'tell application "Terminal" to activate', '-e', 'tell application "Terminal" to do script (item 1 of argv)', '-e', 'end run',
      // $'…' keeps the prompt's lines on one command line, so Terminal runs it as typed.
      `cd ${quote(cwd)} && claude $'${text.replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll('\n', '\\n')}'`]
    : ['open', `claude://code/new?${new URLSearchParams({ q: text, folder: cwd })}`]
  try {
    if ((await $.process.run(argv)).exitCode === 0) return true
  } catch {}
  await $.ui.toast('on-my-watch: could not open a new session, investigating here')
  return false
}

// Opens a file or an address with the system's opener, on the machine Claude runs on. The terminal presses these in
// place of links: one without link support prints a link's whole URL beside its text.
async function openWith($: any, target: string) {
  const windows = (await $.env.get('OS')) === 'Windows_NT'
  for (const argv of windows ? [['cmd', '/c', 'start', '', target]] : [['open', target], ['xdg-open', target]]) {
    try {
      if ((await $.process.run(argv)).exitCode === 0) return
    } catch {}
  }
  $.ui.toast(`on-my-watch: could not open ${target}`)
}
async function openConfig($: any) {
  const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
  await openWith($, `${home}/.on-my-watch/config.json`)
}

// Mutes every notification, Watch and Pull requests alike, scheduled runs included, until unmuted.
async function toggleMute($: any) {
  const done = await checker($, ['notifications', (await read($, muted)) ? 'on' : 'off'])
  if (done.exitCode === 0) await update($, muted, () => JSON.parse(done.stdout || '{}').muted === true)
}

// One entry's notifications on or off; the general Mute still silences everything.
const entryKey = (p: Problem) => `${p.name}|${p.service}|${p.env}|${p.label}`
async function toggleEntry($: any, p: Problem) {
  const off = (await read($, quietEntries)).includes(entryKey(p))
  const done = await checker($, ['notifications', off ? 'loud' : 'quiet', entryKey(p)])
  if (done.exitCode === 0) await update($, quietEntries, () => JSON.parse(done.stdout || '{}').quiet ?? [])
}

async function openHistory($: any) {
  const done = await checker($, ['history'])
  if (done.exitCode === 0) await update($, runs, () => JSON.parse(done.stdout || '[]'))
  await update($, watchView, () => 'history')
}

// Pause and resume write a flag file the scheduled run reads: the schedule itself stays installed.
async function scheduleCommand($: any, args: string[]) {
  const done = await checker($, ['schedule', ...args])
  if (done.exitCode !== 0) return done.stderr.trim().split('\n').pop() || 'the schedule could not be changed'
  await update($, scheduleState, () => JSON.parse(done.stdout))
  return ''
}

// A cron line for every query (entry '') or one query's own; 'default' drops a query's own.
// A cron line into the draft: '' is Watch's, 'prs' the pull requests', else a query's own by its entry; 'default' drops it.
async function setSchedule($: any, cron: string, entry: string) {
  const doc = ((await read($, configDraft)) ?? (await read($, configDoc))) as any
  const path = entry === '' ? 'schedule' : entry === 'prs' ? 'pullRequestsSchedule'
    : ownSchedules(doc).find(o => o.entry === entry)?.path
  if (path) await saveConfig($, cron === 'default' ? ['delete', path] : ['set', path, JSON.stringify(cron.trim())])
  await update($, customFor, () => null)
}
// The queries with a schedule of their own: where each sits in the config, its entry, and its cron line.
function ownSchedules(doc: any) {
  return ((doc?.repos ?? []) as any[]).flatMap((r, i) => ((r?.queries ?? []) as any[]).map((q, j) => ({ q, j }))
    .filter(({ q }) => q?.schedule)
    .map(({ q, j }) => ({ path: `repos.${i}.queries.${j}.schedule`, entry: [r.name, q.service, q.env, q.label].join('|'), schedule: q.schedule as string })))
}

async function openRun($: any, id: number) {
  const done = await checker($, ['show', String(id)])
  if (done.exitCode !== 0) return $.ui.toast(`on-my-watch: run ${id} could not be read`)
  await update($, archived, () => JSON.parse(done.stdout))
  await update($, watchView, () => 'archived')
}

const window = (span?: { from: string; to: string }) => (span ? `${time(span.from)}–${time(span.to)}` : '')
// A run's day as people say it: Today, Yesterday, else the weekday and date.
function day(iso: string) {
  const at = new Date(iso)
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const ago = Math.round((start(new Date()) - start(at)) / 86_400_000)
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : at.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })
}
// A row's runs from where its history begins.
const fromStart = (all: (number | null)[]) => all.slice(Math.max(0, all.findIndex(v => v != null)))
// Two counts draw a hook, not a trend: a row's chart waits for a third.
const charted = (p: Problem) => !!p.trend && !p.trend.isNew && p.trend.values.filter(v => v != null).length >= 3
const sinceText = (p: Problem) => (p.trend?.since && !p.trend.isNew ? `since ${short(p.trend.since)}` : '')
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`
function age(iso: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000))
  return minutes < 60 ? `${minutes}m` : minutes < 1440 ? `${Math.round(minutes / 60)}h` : `${Math.round(minutes / 1440)}d`
}

const DAY = 86_400_000
// Rows drawn per page. The desktop app stops drawing a pane whose tree grows past what it takes: 60 closed pull
// requests with their reviewers' pictures drew, 90 did not, nor one repository's 142 queries in Config.
const PAGE = 30
// When a refresh last ran, as the panes say it: `Last refresh 16:02`, or with the day when not today.
// A time today, else with its day: a time alone from yesterday would read as later than today's.
const when = (iso: string) => (day(iso) === 'Today' ? time(iso) : `${day(iso)} ${time(iso)}`)
// The same, short enough for a row: a weekday this week, else the date.
const short = (iso: string) => {
  const days = (Date.now() - new Date(iso).getTime()) / 86_400_000
  const on = day(iso) === 'Today' ? '' : days < 6 ? new Date(iso).toLocaleDateString([], { weekday: 'short' }) : new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' })
  return on ? `${on} ${time(iso)}` : time(iso)
}
const refreshed = (iso: string) => `Last refresh ${when(iso)}`
const SPANS = [
  { value: 'today', label: 'Today', since: () => new Date().setHours(0, 0, 0, 0) },
  { value: '3d', label: 'Last 3 days', since: () => Date.now() - 3 * DAY },
  { value: 'week', label: 'Last week', since: () => Date.now() - 7 * DAY },
  { value: 'month', label: 'Last month', since: () => Date.now() - 30 * DAY },
]
// What Refresh checks in Watch; empty is the config's window, which the schedule always uses.
const WINDOWS = [
  { value: '', label: 'Config window' },
  { value: '1m', label: 'Last minute' },
  { value: '5m', label: 'Last 5 minutes' },
  { value: '15m', label: 'Last 15 minutes' },
  { value: '30m', label: 'Last 30 minutes' },
  { value: '1h', label: 'Last hour' },
  { value: '4h', label: 'Last 4 hours' },
  { value: '12h', label: 'Last 12 hours' },
  { value: '1d', label: 'Last day' },
  { value: '7d', label: 'Last 7 days' },
]
// Below this many cells a Watch row's label and its facts don't fit on one line: priority, label, icon, value, an
// alert line such as `above 19` and the bell take about this much.
const NARROW = 64
const WIDE = 100
// A chart's column, in cells; the long one, on a narrow row's own line, is twice that.
const CHART_CELLS = 10
// A run's window in words, as the picker names it: `1h` is "last hour".
const windowLabel = (w: string) => (WINDOWS.find(o => o.value === w)?.label ?? `Last ${w}`).toLowerCase()
// A pull request idle this many days has stalled: its idle time turns amber.
const STALE_DAYS = 7
// Whose move it is on an open pull request, and in which tone.
function waitingOn(pr: PullRequest, me: string | null): readonly [string, Tone] | null {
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
const needsYou = (pr: PullRequest, me: string | null) => !!me && (pr.state ?? 'OPEN') === 'OPEN' && (
  (pr.reviewers ?? []).some(r => r.review === 'pending' && r.login === me)
  || (pr.author === me && (pr.review === 'CHANGES_REQUESTED' || pr.ci === 'failing')))
// A PR opened in the last day gets the "new" mark.
const isNew = (pr: PullRequest) => Date.now() - new Date(pr.createdAt).getTime() < DAY

// When a PR last moved: closed ones when they closed, open ones when last updated.
const moved = (pr: PullRequest) => pr.closedAt ?? pr.updatedAt ?? pr.createdAt
const freshest = (a: PullRequest, b: PullRequest) => moved(b).localeCompare(moved(a))

// PRs active in the span, grouped by repo; repos and PRs freshest first.
function repos(prs: PullRequest[], chosen: string, bots: string[], state: string) {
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

// A priority's tone, by rank: High is danger, Medium warning, Low and none muted.
const TONE_OF_RANK = ['danger', 'warning', 'muted'] as const
const toneOfRank = (rank?: number | null): Tone => (rank != null && rank >= 1 && rank <= 3 ? TONE_OF_RANK[rank - 1]! : 'muted')
// The color role a tone's icon takes.
const ROLE_OF: Record<Tone, ColorRole> = { danger: 'danger', warning: 'warning', success: 'success', info: 'accent', muted: 'muted' }
// A pull request's CI: the icon's tone and the word the terminal writes.
const CI = { passing: ['success', 'ci ok'], failing: ['danger', 'ci failing'], running: ['warning', 'ci running'] } as const

export const register: Register = on => {

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'watch', description: 'Show your services and pull requests' })
    // State outlives a reload but the run that set this flag doesn't: left set, Refresh would never come back.
    await update($, running, () => null)
    // Runs land in the database from launchd, and Claude edits the config: read both while the session runs.
    $.clock.every(60_000, () => tick($))
    await reopen($).catch(() => {})

    return next(e)
  })

  on('session.attach', async ($, e, next) => {
    const attached = await next(e)
    await reopen($).catch(() => {})

    return attached
  })

  // Closed by the person or by $.ui.close, a pane stays closed next time; an unload leaves it remembered.
  on('ui.close', async ($, e, next) => {
    const closed = await next(e)
    if (e.origin.kind !== 'unload' && ALL_PANES.some(p => p.id === e.id)) await forget($, e.id)

    return closed
  })

  // Each pane has a commands/<name>.md, which is what the app's menu lists, as on-my-watch:<name>; the hook answers it.
  // The registered /watch is the same as the first. Neither /prs nor /config is registered bare: /config is a built-in's.
  const COMMANDS: [string, (typeof ALL_PANES)[number]][] = [
    ['on-my-watch:watch', PANES.watch], ['watch', PANES.watch], ['on-my-watch:prs', PANES.pull_requests], ['on-my-watch:config', CONFIG_PANE],
  ]
  for (const [command, pane] of COMMANDS) {
    on('command.run', { command }, async $ => {
      await openPane($, pane)

      return { text: `${pane.title} opened.` }
    })
  }

  on('ui.render', { component: 'Pane', requestId: PANES.watch.id }, async ($, e) => {
    const k = kitOf($.ui.resolve(e), e)
    const { Box, Text } = k
    const open = await read($, openMenu)
    const picker = (id: string, letter: string | undefined, options: readonly { value: string; label: string }[], value: string, set: (v: string) => unknown) =>
      pick(k, $, open, id, options, value, set, letter)
    const latestRun = await read($, result)
    const busy = await read($, running)
    const view = await read($, watchView)
    const since = await read($, runningSince)
    const refresh = (part: Part | 'all') => refreshControl(k, $, part, busy, since)
    const back = k.Action({ id: 'back', label: '← Latest', letter: 'back', onPress: () => update($, watchView, () => 'latest') })
    const narrow = k.breakpoint === 'narrow'
    // Wide rows also say since when and what they read; below that the label keeps the room.
    const wide = k.breakpoint === 'wide'

    if (!latestRun) {
      return (
        <Box flexDirection="column" rowGap={1}>
          <Text dimColor>No runs yet. Put your config in ~/.on-my-watch/config.json, then check.</Text>
          <Box flexDirection="row">{refresh('all')}</Box>
        </Box>
      )
    }

    if (view === 'history') {
      const past = await read($, runs)
      return (
        <Box flexDirection="column">
          <Box flexDirection="row" justifyContent="space-between"><Text bold>History</Text>{back}</Box>
          {past.length === 0 && <Text dimColor>No runs yet.</Text>}
          {/* Grouped by day; each run: when, the window it checked, then what it found. */}
          {past.map((run, i) => (
            <Box key={`run:${run.id}`} flexDirection="column">
              {(i === 0 || day(run.checkedAt) !== day(past[i - 1]!.checkedAt)) && <Box key={`day:${day(run.checkedAt)}`} marginTop={1}><Text bold dimColor>{day(run.checkedAt)}</Text></Box>}
              {k.TreeRow({
                id: `run:${run.id}`, name: `${time(run.checkedAt)}${run.span ? ` ${window(run.span)}` : ''}`, depth: 0, selected: false,
                onSelect: () => openRun($, run.id),
                counts: run.status === 'failed'
                  ? [{ icon: 'fail', role: 'danger', text: 'check failed' }]
                  : !run.problems
                    ? [{ icon: 'check', role: 'success', text: 'all clear' }]
                    // How many services each priority had failing; the words go to screen readers.
                    : [1, 2, 3].flatMap(rank => {
                      const n = (run.labels ?? []).filter(l => l.priority === rank).reduce((sum, l) => sum + l.count, 0)
                      const name = PRIORITY_NAMES[rank - 1]!
                      return n > 0 ? [{ icon: 'project', role: ROLE_OF[toneOfRank(rank)], text: String(n), alt: plural(n, `${name} service`), glyph: name }] : []
                    }),
                // What went wrong, as the checker kept it: the fix it needs and what pup or gh said.
                detail: run.status === 'failed' && run.reason ? <Text dimColor wrap="truncate-end">{run.reason}</Text> : undefined,
              })}
            </Box>
          ))}
        </Box>
      )
    }

    const stored = view === 'archived' ? ((await read($, archived)) ?? latestRun) : latestRun
    const [chosenPriority, chosenName, chosenEnv] = [await read($, priorityFilter), await read($, nameFilter), await read($, envFilter)]
    const known = await read($, choices)
    // Runs stored before entries had names carry service instead; they show under it until refreshed.
    const named = stored.problems.map(p => ({ ...p, name: p.name ?? (p as any).alias ?? (p as any).service }))
    const r = {
      ...stored,
      problems: named
        .filter(p => !chosenPriority || nameOf(p) === chosenPriority)
        .filter(p => !chosenName || p.name === chosenName)
        .filter(p => !chosenEnv || p.env === chosenEnv || (known.envGroups?.[chosenEnv] ?? []).includes(p.env)),
    }
    const quietOnes = await read($, quietEntries)
    // The config's choices; before the config is read, those this run found.
    const listed = <T,>(fromConfig: T[], found: T[]) => (fromConfig.length ? fromConfig : [...new Set(found)])
    const priorityOptions = [{ value: '', label: narrow ? 'Priority' : 'All priorities' }, ...listed(known.priorities, named.map(nameOf)).map(p => ({ value: p, label: p }))]
    const nameOptions = [{ value: '', label: narrow ? 'Repository' : 'All repositories' }, ...listed(known.names, named.map(p => p.name)).map(n => ({ value: n, label: n }))]
    const envOptions = [{ value: '', label: narrow ? 'Env' : 'All environments' }, ...listed(known.envs, named.map(p => p.env)).map(n => ({ value: n, label: n }))]

    // One card per name and environment; the most urgent first, a query without priority after all that have one.
    const rank = (p: Problem) => (p.priority == null ? Number.MAX_SAFE_INTEGER : p.priority)
    const cards: Problem[][] = [...r.problems.reduce((all, p) => all.set(`${p.name}@${p.env}`, [...(all.get(`${p.name}@${p.env}`) ?? []), p]), new Map<string, Problem[]>()).values()]
      .map(list => [...list].sort((a, b) => rank(a) - rank(b)))
    cards.sort((a, b) => rank(a[0]!) - rank(b[0]!) || a[0]!.name.localeCompare(b[0]!.name))
    const pausedAt = (await read($, scheduleState))?.paused
    // The window is picked in the header, so the filters fit one line; picking one checks it right away.
    // The config's choice names the config's window; the last run's may be another, picked earlier.
    const configured = ((await read($, configDoc)) as any)?.window as string | undefined
    const windows = WINDOWS.map(o => (o.value === '' && configured ? { ...o, label: `Config: ${windowLabel(configured)}` } : o))
    const windowPicker = picker('window', 'window', windows, await read($, watchWindow), async v => { await update($, watchWindow, () => v); await checkNow($, 'watch') })

    return (
      <Box flexDirection="column">
        {r.setup?.filter(s => s.tool === 'pup').map(s => (
          <Box key={`setup:${s.tool}`} flexDirection="row" flexWrap="wrap" columnGap={2} alignItems="center">
            {k.Notice({ id: `setup:${s.tool}`, tone: 'warning', text: s.fix })}
            {s.need === 'login' && k.Action({ id: 'signin:pup', label: 'Sign in', onPress: () => signIn($) })}
          </Box>
        ))}
        {view === 'archived'
          ? (
            <Box key="archived" flexDirection="row" justifyContent="space-between" columnGap={1}>
              <Box flexDirection="row" columnGap={1}>
                <Text dimColor>{`Run ${r.checkedAt ? time(r.checkedAt) : ''}`}</Text>
                {r.span && <Text dimColor>{window(r.span)}</Text>}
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
                          {[1, 2, 3, null].map(rk => [rk, r.problems.filter(p => (p.priority ?? null) === rk).length] as const)
                            .filter(([, n]) => n > 0)
                            .map(([rk, n]) => (
                              <Box key={`count:${rk}`} flexDirection="row" columnGap={1} alignItems="center">
                                {serviceCount(k, rk, n)}<Text bold>{String(n)}</Text>
                              </Box>
                            ))}
                        </Box>
                        : <Text dimColor>Checked</Text>}
                  {windowPicker}
                  {r.checkedAt && <Text key="checked" dimColor>{wide ? refreshed(r.checkedAt) : when(r.checkedAt)}</Text>}
                </Box>
                <Box flexDirection="row" columnGap={2} alignItems="center" flexShrink={0} flexGrow={1} justifyContent="flex-end">
                  {pausedNote(k, pausedAt)}
                  {k.Action({ id: 'history', label: 'History', icon: 'history', letter: 'history', onPress: () => openHistory($) })}
                  {refresh('watch')}
                </Box>
              </Box>
              <Box key="filters" flexDirection="row" flexWrap="wrap" columnGap={1} alignItems="center">
                {picker('priorities', 'priorities', priorityOptions, chosenPriority, v => update($, priorityFilter, () => v))}
                {picker('names', 'names', nameOptions, chosenName, v => update($, nameFilter, () => v))}
                {picker('envs', 'envs', envOptions, chosenEnv, v => update($, envFilter, () => v))}
              </Box>
            </Box>
          )}

        {/* Nothing crossed a line: say so in the middle of where the cards would be. */}
        {r.checkedAt && r.status !== 'failed' && cards.length === 0 && k.Notice({ id: 'clear', tone: 'success', title: 'All clear', text: 'No query crossed its alert line' })}
        {cards.map(list => {
          const first = list[0]!
          const id = `card:${first.name}@${first.env}`
          // A card: name and environment under its most urgent priority, then one row per query over its line.
          return k.Section({
            id, title: first.name,
            trailing: (
              <Box key={`card-tags:${id}`} flexDirection="row" columnGap={2} alignItems="center">
                {/* Words, not boxed tags: the priority in its tone, the environment dim. */}
                <Text key={`${id}:priority`} color={k.tokens.color[ROLE_OF[toneOfRank(first.priority)]]}>{nameOf(first)}</Text>
                <Text key={`${id}:env`} dimColor>{first.env}</Text>
              </Box>
            ),
            // Every service gets its heading, one query or many, so every card reads the same way.
            children: [...new Set(list.map(p => p.service ?? ''))].map(service => (
              <Box key={`svc:${id}:${service}`} flexDirection="column">
                {service && <Text key={`svc-name:${id}:${service}`} bold dimColor wrap="truncate-end">{service}</Text>}
                {list.filter(p => (p.service ?? '') === service).map(p => queryRow(k, $, e.surface, `${id}:${service}`, p, r, { narrow, wide, off: quietOnes.includes(entryKey(p)) }))}
              </Box>
            )),
          })
        })}

        {r.errors.map(err => <Text key={`error:${err}`} dimColor wrap="truncate-end">{err}</Text>)}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: CONFIG_PANE.id }, async ($, e) => {
    const k = kitOf($.ui.resolve(e), e)
    return configView($, k, k.breakpoint === 'narrow')
  })

  on('ui.render', { component: 'Pane', requestId: PANES.pull_requests.id }, async ($, e) => {
    const k = kitOf($.ui.resolve(e), e)
    const { Box, Text } = k
    const r = await read($, result)
    const busy = await read($, running)
    // A span no longer offered, such as All time, reads as the longest one, Last month.
    const saved = await read($, span)
    const chosen = SPANS.some(x => x.value === saved) ? saved : 'month'
    const noBots = await read($, hideBots)
    const state = await read($, prState)
    const grouped = await read($, groupPrs)
    const prs = r?.pullRequests ?? []
    const prGroups = repos(prs, chosen, noBots ? (await read($, choices)).bots.map(b => b.toLowerCase()) : [], state)
    const narrow = k.breakpoint === 'narrow'
    const pictures = await read($, avatars)
    // The desktop app stops redrawing a pane whose tree grows past what it takes (a week of closed PRs did), so the
    // list draws a page at a time, freshest first.
    const pages = Math.max(1, Math.ceil(prGroups.shown / PAGE))
    const page = Math.min(await read($, prPage), pages)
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
      return (
        <Box key={key} flexDirection="column">
          <Box flexDirection="row" columnGap={1} alignItems="flex-start">
            {fresh && k.Icon({ id: `new:${key}`, name: 'spark', alt: pr.draft ? 'new draft' : 'new', role: pr.draft ? 'muted' : 'accent' })}
            <Box key={`title:${key}`} flexGrow={1} flexShrink={1} minWidth={0}>
              {k.Vendor({
                id: `vendor:${key}`, vendor: 'github', code: `#${pr.number}`, title: pr.title,
                // Open ones say who they wait on; merged and closed ones say that.
                state: open ? undefined : pr.state === 'MERGED' ? 'merged' : 'closed',
                onOpen: () => openWith($, pr.url),
              })}
            </Box>
            {!narrow && chip}
          </Box>
          <Box flexDirection="row" columnGap={1} alignItems="center" paddingLeft={3}>
            <Box flexDirection="row" flexWrap="wrap" columnGap={1} flexGrow={1} flexShrink={1} minWidth={0}>
              {!grouped && <Text dimColor>{pr.repo.split('/').pop()}</Text>}
              {who && (k.can.draw ? <k.Link href={profile} label={who} /> : <Text>{who}</Text>)}
              {pr.files != null && (
                <Box flexDirection="row" columnGap={1}>
                  <Text dimColor>{plural(pr.files, 'file')}</Text>
                  <Text color={color.success}>{`+${pr.additions ?? 0}`}</Text>
                  <Text color={color.danger}>{`−${pr.deletions ?? 0}`}</Text>
                </Box>
              )}
              {open
                // Idle a week or more: the review has stalled.
                ? <Text color={idleDays >= STALE_DAYS ? color.warning : undefined} dimColor={idleDays < STALE_DAYS}>{`idle ${age(pr.updatedAt)}`}</Text>
                : <Text dimColor>{age(moved(pr))}</Text>}
              {(pr.threads ?? 0) > 0 && (
                <Box flexDirection="row" columnGap={1}>
                  {k.Icon({ id: `threads:${key}`, name: 'comment', alt: 'open threads', glyph: '' })}
                  <Text dimColor>{k.can.draw ? String(pr.threads) : plural(pr.threads!, 'open thread')}</Text>
                </Box>
              )}
            </Box>
            {!narrow && checks}
          </Box>
          {/* Narrow: who it waits on, CI and reviewers get a line of their own, so the title keeps the width. */}
          {narrow && (
            <Box flexDirection="row" flexWrap="wrap" columnGap={1} alignItems="center" justifyContent="space-between" paddingLeft={3}>
              {chip}
              <Box flexDirection="row" flexWrap="wrap" columnGap={1} alignItems="center">{checks}</Box>
            </Box>
          )}
        </Box>
      )
    }
    // A name with how many it holds.
    const band = (key: string, name: string, count: number) => (
      <Box key={key} flexDirection="row" columnGap={1} alignItems="center">
        <Text bold wrap="truncate-end">{name}</Text>
        {k.Tag({ id: `${key}:count`, text: String(count), tone: 'muted', emphasis: 'count' })}
      </Box>
    )
    const cardsOf = (list: PullRequest[]) => (grouped
      ? [...new Set(list.map(pr => pr.repo))].map(repo => [repo, list.filter(pr => pr.repo === repo)] as const)
      : [['', list] as const])
      .filter(([, l]) => l.length > 0)
      .map(([repo, l]) => k.Section({
        id: grouped ? `repo:${repo}` : 'all', title: grouped ? repo.split('/').pop()! : 'Pull requests',
        trailing: grouped ? k.Tag({ id: `repo:${repo}:count`, text: String(prGroups.groups.find(([x]) => x === repo)?.[1].length ?? l.length), tone: 'muted', emphasis: 'count' }) : undefined,
        children: <Box key={`rows:${repo}`} flexDirection="column" rowGap={1}>{l.map(row)}</Box>,
      }))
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
                <Text key="count" bold>{`${prGroups.shown} ${state}`}</Text>,
                <Box key="span" flexShrink={0}>{k.Switcher({ id: 'span', options: SPANS, value: chosen, onChange: v => Promise.all([update($, span, () => v), update($, prPage, () => 1)]) })}</Box>,
                <Text key="when" dimColor>{narrow ? when(r.prsCheckedAt) : refreshed(r.prsCheckedAt)}</Text>,
              ]
              : <Text dimColor>not checked yet</Text>}
          </Box>
          <Box flexDirection="row" columnGap={2} alignItems="center" flexShrink={0} flexGrow={1} justifyContent="flex-end">
            {pausedNote(k, (await read($, scheduleState))?.paused)}
            {refreshControl(k, $, 'pull_requests', busy, await read($, runningSince))}
          </Box>
        </Box>
        <Box key="filters" flexDirection="row" flexWrap="wrap" columnGap={2} rowGap={1} alignItems="center">
          {k.Switcher({ id: 'state', options: STATES, value: state, onChange: v => Promise.all([update($, prState, () => (STATES.find(x => x.value === v)?.value ?? 'open')), update($, prPage, () => 1)]) })}
          {k.Chips({
            id: 'toggles',
            chips: [
              { id: 'grouping', label: narrow ? 'By repository' : 'Group by repository', active: grouped, onToggle: () => update($, groupPrs, g => !g), letter: 'grouping' },
              { id: 'bots', label: 'Hide bots', active: noBots, onToggle: () => update($, hideBots, b => !b), letter: 'bots' },
            ],
          })}
        </Box>
        {(r?.prErrors ?? []).map(err => <Text key={`error:${err}`} dimColor wrap="truncate-end">{err}</Text>)}
        {sections.filter(([, , list]) => list.length > 0).map(([key, title, list]) => (
          <Box key={`section:${key}`} flexDirection="column" rowGap={1}>
            {title && band(`head:${key}`, title, list.length)}
            {cardsOf(list)}
          </Box>
        ))}
        {pager(k, 'prs-page', page, pages, n => update($, prPage, () => n))}
      </Box>
    )
  })
}

// The kit for one render: its surface, the pane's width, and the terminal's hotkeys by part id.
const LETTERS = {
  refresh: 'r', history: 'h', back: 'l', window: 't', mute: 'm', reload: 'k', priorities: 'p', names: 'v', envs: 'e',
  state: 'o', grouping: 'g', bots: 'b', span: 's', cron: 'c',
}
const kitOf = (ui: any, e: any) => makeKit(ui, e.surface, { columns: (e.props as { bodyColumns?: number }).bodyColumns ?? 100, letters: LETTERS, tokens: { space: { inset: 0.75, insetX: 0.5 } } })

// A dropdown: its trigger, and under it the menu while it is the one open. The terminal steps to the next value.
function pick(k: Kit, $: any, open: string, id: string, options: readonly { value: string; label: string }[], value: string, set: (v: string) => unknown, letter?: string) {
  const d = k.Dropdown({
    id, value, options: [...options], open: open === id, letter,
    onToggle: () => update($, openMenu, o => (o === id ? '' : id)),
    onPick: (v: string) => Promise.all([update($, openMenu, () => ''), set(v)]),
  })
  return <k.Box key={`menu:${id}`} position="relative" flexShrink={0}>{d.trigger}{d.menu}</k.Box>
}

// A priority as people say it: High, Medium or Low, in its tone.
const priorityTag = (k: Kit, id: string, rank: number | null | undefined, name: string) => k.Tag({ id, text: name, tone: toneOfRank(rank), emphasis: 'plain' })

// A count of failing services: a service icon in the priority's tone; the words go to screen readers and the terminal.
function serviceCount(k: Kit, rank: number | null, n: number) {
  const name = rank ? PRIORITY_NAMES[rank - 1]! : 'none'
  return k.Icon({ id: `services:${rank}`, name: 'project', role: ROLE_OF[toneOfRank(rank)], alt: plural(n, `${name} service`), glyph: name })
}

// High, Medium or Low; a run stored before they had names keeps its own.
const nameOf = (p: Problem) => (p.priority != null && PRIORITY_NAMES[p.priority - 1]) || p.priorityName || (p.priority == null ? 'P–' : `P${p.priority}`)

// A paused schedule, said in a pane's header: resuming it is in Config.
function pausedNote(k: Kit, pausedAt: string | null | undefined) {
  if (!pausedAt) return null
  return (
    <k.Box key="paused" flexDirection="row" columnGap={1} alignItems="center">
      {k.Icon({ id: 'paused', name: 'pause', alt: 'Scheduled runs paused', role: 'warning', glyph: '' })}
      {k.Tag({ id: 'paused-text', text: 'Schedule paused', tone: 'warning', emphasis: 'plain' })}
    </k.Box>
  )
}

const muteControl = (k: Kit, $: any, quiet: boolean) => k.Action({ id: 'mute', label: quiet ? 'Unmute all' : 'Mute all', icon: quiet ? 'bell-off' : 'bell', letter: 'mute', onPress: () => toggleMute($) })

// The engine's Button has no disabled state: while its part runs, a plain line takes its place.
function refreshControl(k: Kit, $: any, part: Part | 'all', busy: Part | 'all' | null, since: string | null) {
  // Only the shared state: after a reload the press may run in the old module, whose `runHere` this one can't see.
  if (busy === part) {
    return (
      <k.Box key={part === 'all' ? 'refreshing' : `refreshing:${part}`} flexShrink={0} flexDirection="row" columnGap={1}>
        <k.Text dimColor>Refreshing</k.Text><k.Text dimColor>{`since ${since ? time(since) : 'now'}`}</k.Text>
      </k.Box>
    )
  }
  return k.Action({ id: part === 'all' ? 'refresh' : `refresh:${part}`, label: 'Refresh', icon: 'refresh', letter: 'refresh', onPress: () => checkNow($, part) })
}

// Page numbers under a long list: ‹ 1 2 3 … 10 ›, the page shown as the main button. Nothing for one page.
function pager(k: Kit, key: string, page: number, pages: number, go: (n: number) => unknown) {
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

// One query over its line: its priority, the value as a link to Datadog, its label and alert line; under it what it
// reads, the chart, since when and up or down; the bell and Investigate at the end.
function queryRow(k: Kit, $: any, surface: string, card: string, p: Problem, r: Result, look: { narrow: boolean; wide: boolean; off: boolean }) {
  const { color } = k.tokens
  const key = `${card}:${p.label}`
  const t = p.trend
  const tone = toneOfRank(p.priority)
  // Up or down against the last run: what an on-call glance needs, not the threshold it crossed.
  const moved = p.raw != null && t?.previous != null && p.raw !== t.previous
    ? (p.raw > t.previous ? ['↑', color.danger] as const : ['↓', color.success] as const) : null
  const since = sinceText(p)
  const detail = (charted(p) || since || t?.isNew || moved) && (
    <k.Box key={`detail:${key}`} flexDirection="row" columnGap={1} alignItems="center">
      {look.wide && k.Icon({ id: `source:${key}`, name: p.source === 'logs' ? 'log' : p.source, alt: p.source, glyph: '' })}
      {t?.isNew && k.Tag({ id: `new:${key}`, text: 'new', tone: 'info', emphasis: 'plain' })}
      {charted(p) && k.Sparkline({
        id: `spark:${key}`, values: fromStart(t!.values), threshold: p.threshold ?? undefined, role: ROLE_OF[tone],
        alt: `${p.label} over the last ${plural(t!.values.length, 'run')}`, width: look.narrow ? undefined : 120,
      })}
      {since && <k.Text key={`since:${key}`} dimColor wrap="truncate-end">{since}</k.Text>}
      {moved && <k.Text key={`moved:${key}`} color={moved[1]}>{moved[0]}</k.Text>}
    </k.Box>
  )
  const bell = p.notify === false
    ? k.Icon({ id: `quiet:${key}`, name: 'bell-off', alt: 'notifications off in the config', glyph: 'quiet' })
    : k.IconButton({ id: `bell:${entryKey(p)}`, icon: look.off ? 'bell-off' : 'bell', alt: look.off ? 'notifications off' : 'notifications on', onPress: () => toggleEntry($, p) })
  return k.TreeRow({
    id: `q:${key}`, name: p.label, depth: 0, selected: false,
    // `leading` is a 16px status icon in TreeRow: the priority word is in the dim count, so colour is never the only cue.
    leading: k.Icon({ id: `priority:${key}`, name: 'dot', role: ROLE_OF[tone], alt: `${nameOf(p)} priority`, glyph: '' }),
    ref: { text: p.value, href: p.link, onOpen: (href: string) => openWith($, href) },
    count: [nameOf(p), p.alert].filter(Boolean).join(', '),
    detail: detail || undefined,
    reveal: { pinned: true, children: <k.Box key={`actions:${key}`} flexDirection="row" columnGap={1} alignItems="center">{bell}{k.IconButton({ id: `inv:${entryKey(p)}`, icon: 'investigate', alt: 'Investigate', onPress: () => investigate($, r, [p], surface) })}</k.Box> },
  })
}
