## What changes for you
<!-- Plain English, a few short bullets: what I'll notice, not how it was built. Enough for me to know what to ask. -->
-

**Risk: low / medium / high** (the highest story below)

## Stories
<!-- One line per story, in build order: its spec, its commit, what to look at, its risk.
     Risk: low = words or docs only; medium = changes how an agent works or what a script does;
     high = CI, secrets, money, deleting anything, or main. The highest story sets the risk above.
     Mark scenarios with no test. -->
- `docs/requirements/features/<name>.feature`: commit `abc1234`. Look at: ... Risk: low. All scenarios tested / untested: ...

## Fixes
-

## Tests that actually ran
<!-- Commands and results. Never list a test that didn't run. The release gate won't merge while this is empty. -->
-

## Sensitive changes
<!-- Schema, auth, secrets, CI, hooks, deploy scripts, paid services, big new dependencies. "None" if none. -->
- None

## Risks and deploy notes
<!-- Migrations, new config or keys, anything to do before or after /deploy. -->
-

## Checklist
- [ ] `/ponytail-review` run, fixes pushed, `Ponytail review:` comment posted naming the latest commit
- [ ] CI green
- [ ] Feature specs approved (no `# Status: draft`)
- [ ] Phone check done (phone apps only)
