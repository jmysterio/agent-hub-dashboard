# NEON//OPS design references

Five reference sheets and one live scene for the v1 build, made on 2026-12-19. They are original work in the spec's palette and type. The spec (`docs/spec.md`, section 11) wins wherever a sheet disagrees with it. They cover the classic look only; the second look is described in `docs/design/atmosphere.md`.

| Sheet | What it shows |
|---|---|
| `01-visual-system.png` | Palette by job, type roles, panel anatomy (corner ticks, header plate, count, lamp, age ruler, link), lamps, and the story card. |
| `02-dashboard-concept.png` | The v1 dashboard at 1440 by 900: the Horizon panel, Attention required, repository selector, Pull requests and the six-column story lifecycle. Two repositories selected, in fixture mode. |
| `03-states.png` | Sync states (synced, syncing, failed, stale, offline, rate limited), a collapsed panel, the empty Attention panel, agent status with its evidence, conflicting lifecycle evidence, Agent Hub version and fixture mode. |
| `04-horizon-calm.jpg` | The Horizon panel at calm night: nothing needs you. |
| `05-horizon-attention.jpg` | The Horizon panel at amber dusk: attention items are open. |

## Decisions in these sheets

- **Type:** IBM Plex Mono for headings, numbers, IDs, branches and status. IBM Plex Sans for sentences. The spec allows Plex Mono and "Inter or a similarly clean sans"; Plex Sans pairs with Plex Mono.
- **Capitals** only on panel header plates.
- **Lamps** differ by shape and fill, not only color: filled circle for passing, hollow circle for pending, glowing circle for failed (the only glow), filled diamond for agent signals, hollow square for Unknown.
- **Failed uses amber.** The spec's palette has no red. If a red is wanted for failures, that's a spec change for the owner to approve.
- **One bold element:** the Horizon panel, a sea at night that moves slowly. The owner asked for a living water scene like the moonlit sea in the mood images, with amber kept. Everything else stays quiet.
- **The skyline is parked.** The wireframe skyline from the first draft is gone from the dashboard. Don't build it in v1.
- **Dashed borders** mark missing or conflicting evidence. Amber borders mark items that need the owner.

## Horizon rules

- **It shows one fact.** Mood 0 (calm night) when Attention required is empty, mood 1 (amber dusk) when it has items. It eases between them in about a second. It never replaces a number.
- **Its own panel,** top left, above the repository selector. Never behind other panels: moving light under data makes the data harder to read.
- **Cheap to run.** 30 frames a second at most, rendered at 0.75 of the panel's pixels. Paused when the window is hidden or the panel is off screen.
- **Reduced motion:** one still frame, no animation, and it follows the setting if it changes while the app runs.
- **No WebGL:** a plain dark panel, with no error shown. The dashboard works the same without it.
- **Accessible:** the canvas has `role="img"` and a short label. The panel's header says the fact in words ("5 items need you").

## Sources

- `src/tokens.css` holds the colors, fonts, panel chrome and lamps as CSS. The app can start from it.
- `src/water-scene.js` is the Horizon scene: plain WebGL 1, no dependencies. `NeonWater.start(canvas, { mood })` returns `{ setMood, stop }`. Port it into the React app as is; tune it only if it fails the rules above.
- `src/04-horizon.html` takes `?mood=calm|attention`, and `&time=52` for a still frame.
- `src/*.html` are the pages the PNGs were rendered from, with Playwright at 2x.
- All data on the sheets is made up. Only `agent-hub` and `agent-hub-dashboard` are real repository names.

The mood images behind this look are other people's art, so they are not in this repo.
