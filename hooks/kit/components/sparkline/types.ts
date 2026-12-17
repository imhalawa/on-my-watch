import type { ColorRole } from '../../tokens'

export type SparklineProps = {
  id: string
  /** `null` is a gap. */
  values: (number | null)[]
  /** Dashed line on desktop; on the terminal it only sets the scale. */
  threshold?: number
  role?: ColorRole
  alt: string
  /** Desktop width in px. Default 80. */
  width?: number
  /** Desktop height in px. Default 24. */
  height?: number
}
