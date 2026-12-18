import { bySurface } from '../../split'
import { desktop } from './desktop'
import { terminal } from './terminal'

export type { MetricRow, MetricRowsProps, MetricTrend } from './types'

export const MetricRows = bySurface(terminal, desktop)
