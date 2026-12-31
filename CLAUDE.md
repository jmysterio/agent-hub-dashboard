# CLAUDE.md

## Process
Follow Agent Hub, the shared process for all my repos. `AGENT-HUB.md` names the version this repo uses and links to it.
On the laptop, Agent Hub is at `~/Documents/Repositories/agent-hub`. Branches, features, releases and deploys: its `devops/template/DEVOPS.md`. Stories and agents: its `AGILE-PROCESS.md`.

**Before you start**, the rules that matter most:
- Read `DEVOPS.md` before the first branch. ([The flow](https://github.com/jmysterio/agent-hub/blob/main/devops/template/DEVOPS.md#the-flow))
- One release branch at a time. If that day's branch already merged, the next one the same day gets a letter. ([Branches](https://github.com/jmysterio/agent-hub/blob/main/devops/template/DEVOPS.md#branches))
- Feature branches branch off it and merge into it. ([Branches](https://github.com/jmysterio/agent-hub/blob/main/devops/template/DEVOPS.md#branches))
- A draft release pull request opens after the first merge. ([Release and versioning](https://github.com/jmysterio/agent-hub/blob/main/AGILE-PROCESS.md#7-release-and-versioning))
- Four or more stories are one epic, on one branch. ([Writing stories](https://github.com/jmysterio/agent-hub/blob/main/AGILE-PROCESS.md#4-writing-stories-okufre))
- A story is approved once it's on `main`. ([Writing stories](https://github.com/jmysterio/agent-hub/blob/main/AGILE-PROCESS.md#4-writing-stories-okufre))
- Only I merge into `main`, then `/deploy`. ([Releases and deploys](https://github.com/jmysterio/agent-hub/blob/main/devops/template/DEVOPS.md#releases-and-deploys))
- Never stop a server you didn't start. ([Phone check](https://github.com/jmysterio/agent-hub/blob/main/devops/claude-global/skills/phone-check/SKILL.md#3-look-at-the-port-before-you-start-anything))
- Only I open a `.env` file. ([Secrets](https://github.com/jmysterio/agent-hub/blob/main/guides/security.md#4-secrets))

The links show the newest rules. This repo follows the version in `AGENT-HUB.md`, so read a file at that version, here `DEVOPS.md`. It doesn't change the laptop folder. If it can't find the version, run `git -C ~/Documents/Repositories/agent-hub fetch --tags` first. The commands and the push guard on the PC are always the newest copy.
```
git -C ~/Documents/Repositories/agent-hub show "$(sed -n 's/^Agent Hub version: \[\([^]]*\)\].*/\1/p' AGENT-HUB.md):devops/template/DEVOPS.md"
```

Small tweaks for this repo only go in this repo's own files, like this CLAUDE.md. Shared changes go into Agent Hub, not here.
Never edit the version line in `AGENT-HUB.md` by hand: Agent Hub opens a pull request for each new version.
