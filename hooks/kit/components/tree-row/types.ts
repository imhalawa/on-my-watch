import type { ColorRole } from '../../tokens'

export type TreeRowProps = {
  id: string
  name: string
  ref?: { text: string; role?: ColorRole; href: string; /** Terminal only: a button that calls this with `href`; absent, a Link, which prints the URL. */onOpen?: (href: string) => unknown }
  count?: string
  counts?: { icon: string; role: ColorRole; text: string; alt?: string; glyph?: string }[]
  depth: number
  last?: boolean[]
  selected: boolean
  onSelect?: () => unknown
  chevron?: { open: boolean; onToggle: () => unknown }
  leading?: any
  detail?: any
  /** Cells; unset, as wide as the title. */
  nameWidth?: number
  detailInline?: boolean
  base?: boolean
  meta?: string
  reserve?: { meta?: boolean; slot?: boolean }
  /** px; `meta` defaults to 48. */
  spacing?: { meta?: number }
  reveal?: { pinned: boolean; children: any; /** Count of 24px controls in `children`; default 1. */slots?: number }
}
