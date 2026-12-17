import type { Kit } from '../kit'

const NB = ' '
const FILLER = Array(100).fill(NB).join(' ')
const CELLS = 12

const target = (kit: Kit, id: string, label: string, press: any) => (
  <kit.Box key={id} flexDirection="column" alignItems="flex-start" rowGap={0.25}>
    <kit.Box position="relative" width={CELLS} height={24 / 18} borderStyle="round" borderColor={kit.tokens.color.borderStrong} alignItems="center" justifyContent="center">
      <kit.Text>{label}</kit.Text>
      <kit.Box position="absolute" top={0} bottom={0} left={0} right={0} overflow="hidden">{press}</kit.Box>
    </kit.Box>
  </kit.Box>
)

const button = (kit: Kit, id: string, text: any, extra: Record<string, unknown> = {}) => (
  <kit.Button key={`lab:${id}`} plain fill label={id} onPress={() => {}} {...extra}>{text}</kit.Button>
)

const filler = (kit: Kit, extra: Record<string, unknown> = {}) => <kit.Text color="transparent" wrap="wrap" {...extra}>{FILLER}</kit.Text>
const line = Array(CELLS).fill(NB).join('')

export const PressLab = (kit: Kit) => (
  <kit.Box flexDirection="row" flexWrap="wrap" columnGap={2} rowGap={1}>
    {target(kit, 'a', 'A: v0.28.3', button(kit, 'a', filler(kit)))}
    {target(kit, 'b', 'B: v0.28.6', <kit.Box position="absolute" top={0} left={0} width="200%" height="200%" overflow="hidden">{button(kit, 'b', filler(kit))}</kit.Box>)}
    {target(kit, 'c', 'C: own label', button(kit, 'c', <kit.Text color="transparent">{`${NB}${NB}C: own label${NB}${NB}`}</kit.Text>))}
    {target(kit, 'd', 'D: mono line', button(kit, 'd', <kit.Text mono color="transparent">{line}</kit.Text>))}
    {target(kit, 'e', 'E: mono 2 lines', button(kit, 'e', <kit.Text mono color="transparent">{`${line}\n${line}`}</kit.Text>))}
    {target(kit, 'f', 'F: nowrap', button(kit, 'f', <kit.Text color="transparent" wrap="wrap">{line}</kit.Text>))}
  </kit.Box>
)
