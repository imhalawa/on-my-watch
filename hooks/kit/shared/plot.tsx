import { Shape } from '../primitives/shape'
import type { Surface } from '../surface'
import type { ColorRole } from '../tokens'
import { spacer } from './spacer'

export const PITCH = 4
export const LABEL_COLS = 4
export const PLOT_H = 37
const BLOCKS = '▁▂▃▄▅▆▇█'

export type Bar = { value: number; role: ColorRole }
export type Tick = { at: number; text: string; role?: ColorRole }
export type XLabel = { at?: number; text: string; role?: ColorRole; end?: 'left' | 'right' }

export type Plot = {
  id: string
  title: string
  readout?: string
  readoutRole?: ColorRole
  buckets: number
  bars: (Bar | null)[]
  max: number
  hline?: number
  vline?: { at: number; role: ColorRole; dash: string }
  scale?: boolean
  ticks: Tick[]
  xlabels: XLabel[]
  alt: string
}

export const slots = <T,>(items: T[], buckets: number): (T | null)[] => [...Array(Math.max(0, buckets - items.length)).fill(null), ...items.slice(-buckets)]

export const evenBuckets = (n: number | undefined, fallback: number) => Math.max(2, Math.ceil((n ?? fallback) / 2) * 2)

export const niceMax = (v: number) => {
  const unit = 10 ** Math.floor(Math.log10(v))
  return ([1, 2, 5, 10].find(m => m * unit >= v) ?? 10) * unit
}

export const headerCols = (p: Plot, glyph: number) => Math.ceil(((p.title.length + (p.readout?.length ?? 0) + 2) * glyph) / 8)

const yOf = (v: number, max: number) => 36.5 - Math.min(1, Math.max(0, v / max)) * 36

export function desktopPlot(k: Surface, p: Plot) {
  const { ink, color, type } = k.tokens
  const width = p.buckets * PITCH
  const cols = Math.max(LABEL_COLS + 1 + p.buckets / 2, headerCols(p, 7))
  const line = (y: number, stroke: string, dash?: string) => `<path d="M0 ${Math.round(y - 0.5) + 0.5}H${width}" stroke="${stroke}" stroke-width="1"${dash ? ` stroke-dasharray="${dash}"` : ''} shape-rendering="crispEdges"/>`
  let markup = p.scale ? line(0.5, ink.borderStrong, '1 3') : ''
  if (p.hline !== undefined) markup += line(yOf(p.hline, p.max), ink.danger, '6 3')
  if (p.vline) markup += `<path d="M${p.vline.at * PITCH + 0.5} 0V36" stroke="${ink[p.vline.role]}" stroke-width="1" stroke-dasharray="${p.vline.dash}" shape-rendering="crispEdges"/>`
  p.bars.forEach((b, i) => {
    if (b) markup += `<path d="M${2 + PITCH * i + 0.5} 36V${yOf(b.value, p.max).toFixed(1)}" stroke="${ink[b.role]}" stroke-width="1" shape-rendering="crispEdges"/>`
  })
  markup += line(36.5, ink.borderStrong)
  const ticks = p.ticks.flatMap((t, i) => {
    const before = i === 0 ? t.at : t.at - (p.ticks[i - 1]!.at + 18)
    return [spacer(k, `${p.id}:tick-gap:${i}`, 1, Math.max(1, before)), (
      <k.Box key={`tick:${p.id}:${i}`} width={LABEL_COLS} justifyContent="flex-end"><k.Text {...type.caption} color={color[t.role ?? 'muted']}>{t.text}</k.Text></k.Box>
    )]
  })
  const left = p.xlabels.filter(x => x.end === 'left')
  const right = p.xlabels.filter(x => x.end === 'right')
  const mid = p.xlabels.filter(x => x.at !== undefined)
  const labelsAt = (items: XLabel[], anchor: Record<string, unknown>) => items.map(x => (
    <k.Box key={`x:${p.id}:${x.text}`} position="absolute" {...anchor}><k.Text {...type.caption} color={color[x.role ?? 'muted']}>{x.text}</k.Text></k.Box>
  ))
  return (
    <k.Box key={`plot:${p.id}`} flexDirection="column" width={cols} flexShrink={0}>
      <k.Box flexDirection="row" justifyContent="space-between">
        <k.Text {...type.caption} color={color.text}>{p.title}</k.Text>
        {p.readout && <k.Text {...type.caption} color={color[p.readoutRole ?? 'muted']}>{p.readout}</k.Text>}
      </k.Box>
      <k.Box flexDirection="row" columnGap={1}>
        <k.Box flexDirection="column" width={LABEL_COLS} flexShrink={0}>{spacer(k, `${p.id}:tick-top`, 1, 9)}{ticks}</k.Box>
        <k.Box flexDirection="column" flexShrink={0}>{spacer(k, `${p.id}:plot-top`, 1, 9)}{Shape(k, { id: `plot:${p.id}`, width, height: PLOT_H, alt: p.alt, markup })}</k.Box>
      </k.Box>
      <k.Box position="relative" height={1}>
        {labelsAt(left, { left: LABEL_COLS + 1 })}
        {labelsAt(right, { right: 0 })}
        {mid.map(x => (
          <k.Box key={`x:${p.id}:${x.text}`} position="absolute" left={LABEL_COLS + 1 + (x.at! * PITCH) / 8 - 3} width={6} justifyContent="center">
            <k.Text {...type.caption} color={color[x.role ?? 'muted']}>{x.text}</k.Text>
          </k.Box>
        ))}
      </k.Box>
    </k.Box>
  )
}

export function terminalPlot(k: Surface, p: Plot, pairing: 'max' | 'sum') {
  const { color } = k.tokens
  const cells = p.buckets / 2
  const pairs = Array.from({ length: cells }, (_, c) => {
    const two = [p.bars[2 * c], p.bars[2 * c + 1]].filter(Boolean) as Bar[]
    if (!two.length) return null
    const value = pairing === 'sum' ? two.reduce((s, b) => s + b.value, 0) : Math.max(...two.map(b => b.value))
    return { value, role: two.find(b => b.role === 'danger')?.role ?? two[0]!.role }
  })
  const top = pairing === 'sum' ? p.max * 2 : p.max
  const marker = p.vline && p.vline.dash.startsWith('1') ? Math.floor(p.vline.at / 2) : -1
  const level = (v: number) => Math.round(Math.min(1, v / top) * 16)
  const row = (r: 0 | 1) => pairs.map((b, c) => {
    const l = b ? (r === 1 ? Math.min(8, level(b.value)) : Math.max(0, Math.min(8, level(b.value) - 8))) : 0
    return l ? <k.Text key={`b:${r}:${c}`} color={color[b!.role]}>{BLOCKS[l - 1]}</k.Text> : <k.Text key={`b:${r}:${c}`} dimColor>{c === marker ? '┆' : ' '}</k.Text>
  })
  const gutter = Math.max(...p.ticks.map(t => t.text.length), 1)
  const ends = p.xlabels.filter(x => x.end).reduce((n, x) => n + x.text.length + 1, -1)
  const span = Math.max(cells, ends)
  const topTick = p.ticks[0]
  const zeroTick = p.ticks[p.ticks.length - 1]
  const lead = (text: string, role: ColorRole | undefined, glyph: string) => (
    <k.Text key={`g:${glyph}`} color={role ? color[role] : undefined} dimColor={!role}>{text.padStart(gutter)}{glyph}</k.Text>
  )
  const placed = p.xlabels.map(x => ({
    ...x,
    start: Math.max(0, x.end === 'left' ? 0 : x.end === 'right' ? span - x.text.length : Math.floor(x.at! / 2) - Math.floor(x.text.length / 2)),
  })).sort((a, b) => a.start - b.start)
  const xline: any[] = []
  let used = 0
  for (const l of placed) {
    if (l.start < used) continue
    xline.push(<k.Text key={`xg:${l.text}`}>{' '.repeat(l.start - used)}</k.Text>, <k.Text key={`xl:${l.text}`} color={l.role ? color[l.role] : undefined} dimColor={!l.role}>{l.text}</k.Text>)
    used = l.start + l.text.length
  }
  return (
    <k.Box key={`plot:${p.id}`} flexDirection="column" flexShrink={0} width={Math.max(gutter + 1 + span, headerCols(p, 8))}>
      <k.Box flexDirection="row" justifyContent="space-between">
        <k.Text color={color.text}>{p.title}</k.Text>
        {p.readout && <k.Text color={color[p.readoutRole ?? 'muted']}>{p.readout}</k.Text>}
      </k.Box>
      <k.Text key={`r0:${p.id}`}>{lead(topTick?.text ?? '', topTick?.role, '┤')}{row(0)}</k.Text>
      <k.Text key={`r1:${p.id}`}>{lead('', undefined, '│')}{row(1)}</k.Text>
      <k.Text key={`ax:${p.id}`} dimColor>{(zeroTick?.text ?? '0').padStart(gutter)}└{'─'.repeat(span)}</k.Text>
      <k.Text key={`xl:${p.id}`}>{' '.repeat(gutter + 1)}{xline}</k.Text>
    </k.Box>
  )
}
