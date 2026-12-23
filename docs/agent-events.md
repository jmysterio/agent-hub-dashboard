# Agent activity events, schema v1

Status: **proposed**. The table exists (`agent_events`, migration 2). No parser reads these events yet, and Agent Hub's agents do not write them. Until they do, NEON//OPS shows agent status as **Unknown** and says so. It never guesses from GitHub activity alone.

Spec reference: section 6.3. Goal: make agent work visible without polling Claude, and without new infrastructure.

## The choice: a marked GitHub comment

Two options were weighed.

| | Marked PR or issue comment | JSON Lines file in the repo |
|---|---|---|
| New infrastructure | None. Agents already post comments (`**Hyma (QA)**` with `QA result: pass`, `**Jesse (Developer)**` with `Retry cap reached`). | A file per repository, written by every agent. |
| Cost to read | Comments are already fetched with conditional requests. | One more file fetch per repo. |
| Side effects | None. | Every event is a commit. On a branch it makes noise in the pull request. On main it bypasses the PR process. |
| Merge conflicts | None. | Likely when two agents write in the same hour. |

**Recommendation: the marked comment.** A JSONL file stays a fallback for events that have no pull request or issue to hang a comment on. It would use the same fields.

## Format

One line anywhere in a comment, as an HTML comment so it does not show in the page:

```
<!-- neonops-agent-event {"v":1,"event_id":"jesse-2026-12-23T14:02:11Z-1","timestamp":"2026-12-23T14:02:11Z","repository":"demo/orbit-watch","agent":"jesse","event_type":"started","story_id":"orbit-decay-alerts","branch":"feature/orbit-decay-alerts","pull_request":21,"status":"working","message":"Started build","correlation_id":"orbit-decay-alerts"} -->
```

| Field | Required | Meaning |
|---|---|---|
| `v` | yes | Schema version. This document is `1`. |
| `event_id` | yes | Unique per event. Safe to repeat: the app keeps one copy. |
| `timestamp` | yes | When it happened. ISO 8601, UTC. |
| `repository` | yes | `owner/name`. |
| `agent` | yes | `okufre`, `marie`, `jesse`, `hyma` or `justin`. |
| `event_type` | yes | `started`, `completed`, `waiting-for-user`, `blocked`, `handed-off`, `branch-updated`, `pr-submitted`, `review-requested`. |
| `story_id` | no | Story file name without `.md`. |
| `branch` | no | Branch the event is about. |
| `pull_request` | no | Pull request number. |
| `status` | no | Free word such as `working`, `waiting`, `blocked`. |
| `message` | no | One plain sentence, up to 200 characters. **Never a secret.** |
| `correlation_id` | no | Ties several events to one piece of work. |

## Reading rules

- The JSON must parse. A line that does not is ignored.
- Unknown fields are ignored. A `v` higher than the app knows is skipped, and the app says it saw one.
- Events are **evidence for agent status only**. They never change a story's lifecycle state. Only the lifecycle engine does that, from branches and pull requests.
- Anyone who can comment can write a marker. The app treats events as unverified hints and shows them as such.

## Deriving agent status

Per agent, from the newest event only:

| Newest event | Status shown |
|---|---|
| `started`, `branch-updated`, `pr-submitted`, `review-requested` | Working |
| `waiting-for-user` | Waiting on you |
| `blocked` | Blocked |
| `completed`, `handed-off` | Idle |
| none, or older than 2 hours with no `completed` | **Unknown** |

## Storage

Each event becomes one `agent_events` row: `schema_version = v`, `kind = event_type`, `subject` = story id or `pr:<n>`, `source` = the comment URL, `occurred_at = timestamp`, everything else in `detail_json`. The `UNIQUE (repo_id, agent, kind, subject, occurred_at)` key makes re-reading harmless.

## What is not built

The comment parser, the agent status strip and the "Waiting on you" feed are next steps. Agent Hub would need to adopt the convention first. That is a change to Agent Hub, which this project does not make.
