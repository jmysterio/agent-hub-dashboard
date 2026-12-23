# Feature specs

Each feature gets one `.feature` file here, written in Gherkin before any code. It's the agreement on what "done" means.

## Rules
- One file per feature: `features/<short-name>.feature` (lowercase, dashes).
- First line is the status:
  - `# Status: draft` while we're working it out.
  - `# Status: approved YYYY-MM-DD` after a clear yes. Code starts after that.
- Each `Then` must be something you can see or check. Not "works correctly" or "is fast".
- No made-up numbers. If a number matters, ask.
- Cover the happy path. Add empty, error and edge cases only when they really apply. Usually 2 to 5 scenarios.
- Approved specs don't change silently. Changes need a yes, then a new approved date.
- Tests are named after scenarios, so you can trace a scenario to its test.
- The PR that builds a feature links to its file.

## Words
| Word | Means |
|---|---|
| `Feature:` | The thing being built, plus who it's for and why |
| `Scenario:` | One situation |
| `Given` | What's already true |
| `When` | What the person does |
| `Then` | What they should see or what should happen |
| `And` / `But` | More of the line above |

See `features/_example.feature`. Delete it once real specs exist.

## Later
If a Gherkin test runner gets added (Cucumber, pytest-bdd, Playwright-bdd), these files become runnable tests. Until then they're the written acceptance criteria.
