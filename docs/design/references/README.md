# NEON//OPS design references

Three reference sheets for the v1 build, made on 2026-12-19. They are original work in the spec's palette and type. The spec (`docs/spec.md`, section 11) wins wherever a sheet disagrees with it.

| Sheet | What it shows |
|---|---|
| `01-visual-system.png` | Palette by job, type roles, panel anatomy (corner ticks, header plate, count, lamp, age ruler, link), lamps, and the story card. |
| `02-dashboard-concept.png` | The v1 dashboard at 1440 by 900: repository selector with the wireframe skyline, Attention required, Pull requests and the six-column story lifecycle. Two repositories selected, in fixture mode. |
| `03-states.png` | Sync states (synced, syncing, failed, stale, offline, rate limited), a collapsed panel, the empty Attention panel, agent status with its evidence, conflicting lifecycle evidence, Agent Hub version and fixture mode. |

## Decisions in these sheets

- **Type:** IBM Plex Mono for headings, numbers, IDs, branches and status. IBM Plex Sans for sentences. The spec allows Plex Mono and "Inter or a similarly clean sans"; Plex Sans pairs with Plex Mono.
- **Capitals** only on panel header plates.
- **Lamps** differ by shape and fill, not only color: filled circle for passing, hollow circle for pending, glowing circle for failed (the only glow), filled diamond for agent signals, hollow square for Unknown.
- **Failed uses amber.** The spec's palette has no red. If a red is wanted for failures, that's a spec change for the owner to approve.
- **One bold element:** the wireframe skyline in the repository selector. One block per repository, one floor per active story, a lamp for health. Everything else stays quiet.
- **Dashed borders** mark missing or conflicting evidence. Amber borders mark items that need the owner.

## Sources

- `src/tokens.css` holds the colors, fonts, panel chrome and lamps as CSS. The app can start from it.
- `src/*.html` are the pages the PNGs were rendered from, with Playwright at 2x.
- All data on the sheets is made up. Only `agent-hub` and `agent-hub-dashboard` are real repository names.

The mood images behind this look are other people's art, so they are not in this repo.
