# on-my-watch to Veneer: inventory

Source: `hooks/register.tsx` (1642 lines). It draws every pane through its own `surfaceLook()` and an inline `ICONS` set. Target: Veneer `v0.5.1` (`src/` vendored to `hooks/kit/`, as forge does).

## Atoms

| Custom today | Veneer part | Decision |
|---|---|---|
| `svg()` icons: check, cross, merged, closed, dot, investigate | `Icon` (`check`, `close`, `merged`, `closed`, `dot`, `investigate`) | use Veneer |
| `svg()` icons: ring, warning, error | `Icon` (`pending`, `warn`, `fail`) | use Veneer |
| `svg()` icons: bell, bellOff, comment, pause, play, history, schedule, metrics, traces, draft, spark | none | **request** |
| `svg()` icons: logs, group, list | `log`, `project`, `breakdown` | use Veneer |
| `priorityBadge` signal bars | `Tag` High/Medium/Low (`danger`, `warning`, `muted`) | use Veneer |
| `look.divider` hairline Svg | `Divider` | use Veneer |
| `TONES` hex table | `Tone` and `ColorRole` tokens | use Veneer |
| `checkbox()` (☑/☐ button) | `Chips` toggle | use Veneer |
| `look.control` (Svg over invisible Button) | `IconButton` | use Veneer |
| Refresh, Pause, Save, Discard, Add, Reload buttons | `Action` | use Veneer |
| `look.avatar` | `Avatar` | use Veneer, **request** `picture` |
| text `Input` fields | none (`SearchField` is search only) | **request** `TextField` |

## Molecules

| Custom today | Veneer part | Decision |
|---|---|---|
| `pickerFor` (Select or cycling button) | `Dropdown` (long lists), `Switcher` (3 to 4 options) | use Veneer |
| `refreshControl`, `pausedNote`, `muteControl` | `Action`, `Notice`, `Tag` | use Veneer |
| env and bot chips with × | `Chips` with a `close` icon | use Veneer |
| `pager` | `Action` row | compose locally |
| config `row()` (label, required mark, control, hint) | none | **request** `Field` |
| `look.sparkline` | none | **request** `Sparkline` |
| PR title and `#n` link | `Vendor` (`github`) | use Veneer |
| History row | `TreeRow` | use Veneer |

## Organisms

| Custom today | Veneer part | Decision |
|---|---|---|
| Watch card, PR repo card, Config section card (bordered box, header, children) | none (`Card` has no children slot) | **request** `Section` |
| Watch query row | `TreeRow` (`leading`, `meta`, `detail`, `reveal` pinned) | use Veneer |
| PR row | `Vendor` plus a `Tag` and `Text` detail line | compose locally |
| `StatusBar`-like headers | `StatusBar` | use Veneer where it fits |

## Gaps asked of Veneer

1. `Section`: bordered container with icon, title, trailing slot and children.
2. `Field` and `TextField`: labelled form row with required mark and hint; text input with placeholder, width and unit.
3. `Sparkline`: values, optional threshold line, role; block glyphs on the terminal.
4. `Avatar.picture`: an optional image URL.
5. Icons: `bell`, `bell-off`, `comment`, `pause`, `play`, `history`, `schedule`, `metrics`, `traces`, `draft`, `spark`.
