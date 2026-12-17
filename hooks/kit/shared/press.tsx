import type { Surface } from '../surface'

export const FILLER = Array(100).fill('\u00a0').join(' ')

// Back to the press target of v0.28.3, which the owner found near perfect: the Button sits directly in the clipped target. The box twice
// the target (v0.28.4) drew the hover background half a control too low in the app.
export const reach = (k: Surface, key: string, buttonProps: Record<string, unknown>) => (
  <k.Button key={key} plain fill {...buttonProps}><k.Text color="transparent" wrap="wrap">{FILLER}</k.Text></k.Button>
)

export function press(k: Surface, key: string, buttonProps: Record<string, unknown>, content: any, extra: Record<string, unknown> = {}) {
  return (
    <k.Box key={`press:${key}`} position="relative" flexDirection="column" {...extra}>
      {content}
      <k.Box key={`press-area:${key}`} position="absolute" top={0} bottom={0} left={0} right={0} overflow="hidden">
        {reach(k, key, buttonProps)}
      </k.Box>
    </k.Box>
  )
}
