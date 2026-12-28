# The Atmosphere look

NEON//OPS has two looks over the same data. **Classic** is the panel dashboard in `docs/spec.md` section 11. **Atmosphere** is a cutaway column of sky, garden, rock and sea. The switch in the top bar swaps them, and the choice is saved with the rest of the UI state.

Both stay fully usable, so they can be compared in daily use. Neither is the "real" one yet.

## What means what

| You see | It means |
|---|---|
| Where a ball floats | Its story's state: cloud is Planning, the haze under it Backlog, garden Ready to build, rock In progress, sea surface Review ready, sea floor Done |
| An orange ball | That story needs you |
| Weather | How many things need you: none is Clear, 1 to 3 Unsettled, 4 to 7 Rain, 8 or more Storm. Fog means the app does not know yet |
| A ball travelling | A sync found that the story moved |
| Rain, lightning, swell, a glowing sea floor | A story just became Ready to build, In progress, Review ready, Done |
| A monitor changing its picture | That repository finished a story |
| Static on a monitor | It has never synced. Agents stay on static because they write no events yet |
| A black sun over a release | The nearest release is held: its pull request is a draft or its checks fail |

A **thing** is one story, pull request or issue, with all its reasons together. Classic counts reasons. So Atmosphere can say 8 where Classic says 12.

## Rules

- **It never invents.** A story's state comes from `src/core/lifecycle/`. The sky only draws it.
- **Every picture has its fact in text** beside it: lists, a table for the terrain, a line for each change. The canvases are never the only source.
- **Changing which repositories are shown is not news.** A first sync is one event, not fifty.
- **A picture changes only when its repository finishes a story.** It still counts if that happened while the app was closed or in Classic. No two repositories share a picture until there are more than ten.
- **It waits for you.** While the window is minimised or fully covered, every animation holds, in both looks (`src/ui/viewing.ts`). Coming back plays what changed once, from how it looked when you left to how it is now. Lists and counts never wait.
- **Cheap to run.** 30 frames a second at most, paused when the window is hidden or the column is off screen. If the computer cannot keep up, the photo layers drop to fewer pixels.
- **Reduced motion:** one still frame and no static bursts. **No WebGL 2:** still photos behind the same wireframe, lists and links.
- **Loaded on demand.** Classic never downloads this look's code, fonts or art.
- **Red is allowed here.** The classic palette has none; this look follows its reference images.

## Where things are

`src/ui/atmosphere/`:

- `sky.ts`: the logic, no React and no canvas. Weather, what changed between two syncs, which picture a monitor shows, how many names fit in a list.
- `column.ts`: runs the column. `columnScene.ts` holds its geometry and wireframe, `columnShader.ts` the photo layers.
- `LowerDecks.tsx`, Releases: the drawing shows each repo's release; the list under it shows its Agent Hub version (`src/core/agenthub/versions.ts`), behind first.
- `charts.ts`: pull requests, terrain, releases, pipeline and connection drawings.
- `Atmosphere.tsx` and the components it uses: `ColumnView`, `Stations`, `LowerDecks`, `Crt`.
- `atmosphere.css`: everything is under `.atmo`, so it cannot reach the classic look.

Settings at the bottom are the classic Repositories, Connection and System check panels, recoloured.

## Not in this look

The classic filters and story search. Pick a repository's monitor to narrow things down, or switch to Classic.

## Art

The images in `art/` are composites made for this app from licensed Adobe Stock photos. The original photos and the owner's two reference images are not in this repo. **The licence covers using them inside the app, not handing them out as stock.** Replace them before the app is ever sold or offered as a template.

Type: Zen Dots for headings, Departure Mono for everything else. Both are open fonts (OFL 1.1) and ship inside the app.
