<!-- Copied unchanged from jmysterio/agent-hub, branch DashboardPlan, commit 137a860 (prompts/dashboardPrompt.md). -->

# NEON//OPS — Product, Architecture, Design & Implementation Plan

**Project:** NEON//OPS  
**Status:** Discovery and planning baseline  
**Primary platform:** Windows desktop  
**Desktop framework:** Tauri 2  
**Frontend:** React + TypeScript  
**Local database:** SQLite  
**Development environment:** Claude Code + GitHub  
**Initial operating mode:** Read-only monitoring  
**Product direction:** Retro-futurist operations console

## Instructions for Claude Code

Use this document as the product and implementation specification. Implement the application in the current repository; do not respond with only a proposed plan.

### Execution protocol

1. Inspect the repository, its existing application structure, package scripts, tests, and current Git changes before editing. Treat existing work as authoritative and preserve unrelated changes.
2. Read the Agent Hub source files and workflows listed in Section 6 before implementing lifecycle or agent behavior. Verify the described process against those sources; do not invent conventions when evidence is unavailable.
3. Implement in small, working increments, following these phases:
   - **Phase 0 — Discovery:** Confirm the existing toolchain and complete the Tauri confirmation spike in Section 2.2.
   - **Phase 1 — Lifecycle:** Implement and test the lifecycle engine and its acceptance scenarios.
   - **Phase 2 — Vertical slice:** Deliver the first end-to-end vertical slice in Section 3.1 using fixture mode.
   - **Later phases — Expansion:** Add remaining in-scope panels incrementally, only after the slice works.
4. At each increment, run the narrowest relevant tests, type checks, and builds available in the repository. Fix regressions introduced by the change; do not silently skip failed checks.
5. Keep the application read-only, fixture-capable, and independent of Claude API access. Do not add credentials, request GitHub write permissions, or switch frameworks without approval.

### Decision and completion rules

- Treat explicitly confirmed requirements in this document as decisions. Where details are unspecified, inspect existing code and source documentation, then choose the simplest compatible implementation and record the assumption.
- If requirements conflict, source-of-truth evidence is unavailable, or a decision would change the approved stack, security model, or v1 scope, stop before making that decision and explain the blocker with a recommended option.
- Do not build deferred features or implement all listed panels before the first vertical slice works.
- Keep each change focused. Update directly related documentation and tests alongside behavior.
- When reporting completion, summarize what works, list important files or decisions, give the exact validation commands and their results, and identify any remaining limitations. Never claim an unrun check passed.

---

# 1. Product Vision

## 1.1 What is NEON//OPS?

NEON//OPS is a standalone Windows desktop application that provides a centralized operations console for monitoring my AI-assisted Agile development ecosystem and multiple GitHub repositories.

It should consolidate the most useful operational information from GitHub Projects, pull requests, issues, GitHub Actions, and my Agent Hub methodology into one focused interface.

The application should help me answer:

- What is happening across my repositories?
- What are my agents currently working on?
- Which stories are ready, in progress, awaiting review, or complete?
- Which pull requests need attention?
- Are any agents or stories blocked?
- Are there failed workflows or release-gate problems?
- What do I need to approve or investigate right now?
- Is each repository using the latest adopted version of Agent Hub?
- Is the development and release process healthy?

NEON//OPS should be an operational monitoring tool, not another project management system.

GitHub remains the source of truth for repository data, issues, pull requests, branches, and workflow results. Agent Hub remains the source of truth for agent definitions, development methodology, lifecycle rules, and release processes.

NEON//OPS reads and organizes this information. It must not create competing sources of truth.

## 1.2 Product principles

1. **Actionable over informational.** Prioritize what requires attention rather than simply displaying large amounts of data.
2. **One consolidated view.** Show multiple registered repositories in one application.
3. **Accurate over impressive.** Never invent agent activity, story status, release readiness, or usage statistics.
4. **Local-first.** Use SQLite for local persistence, caching, and history.
5. **Independent of Claude.** The application must operate without Claude API calls or a Claude subscription.
6. **Read-only initially.** Monitoring comes first. Any future write capability must be explicitly designed and approved.
7. **Low overhead.** Prefer simple, reliable integrations over complicated infrastructure.
8. **Expandable architecture.** Support future panels, repositories, and a possible mobile application without overengineering v1.

## 1.3 Primary user

The application is initially designed for one person using a Windows desktop or laptop.

It is not intended to be a multi-user SaaS product.

---

# 2. Confirmed Technology Stack

The technology stack is decided. Do not conduct a broad comparison of Electron, Tauri, and PWA.

## 2.1 Stack

| Layer | Technology | Responsibility |
|---|---|---|
| Desktop shell | Tauri 2 | Windows application and OS integration |
| Desktop backend | Rust | Native functionality and secure OS integrations |
| UI | React | Component-based interface |
| Language | TypeScript | UI, data services, parsing, application logic |
| Styling | CSS / selected UI tooling | Visual system and layout |
| Local database | SQLite | Persistent application data |
| GitHub integration | GitHub REST API initially | Repository, issue, PR, branch, and workflow data |
| Testing | TypeScript unit/integration tests | Business rules and synchronization |
| Desktop packaging | Tauri | Windows executable and installer, later phase |

Use current stable, compatible versions when implementation begins. Pin dependencies and document versions.

## 2.2 Tauri confirmation spike

Before committing to the complete application architecture, perform a small technical spike.

This is a confirmation exercise, not a framework evaluation.

The spike must demonstrate:

1. A Tauri application launches on Windows.
2. A React/TypeScript interface renders successfully.
3. The application can create and read a local SQLite database.
4. A Rust command can access a credential stored securely through Windows Credential Manager.
5. The application can display a locally stored GitHub API fixture.
6. The application can expand and collapse a basic dashboard panel.

Deliver a concise, one-page result documenting:

- What worked.
- Any compatibility issues.
- Dependencies and commands required.
- Whether secure credential access is viable.
- Any architectural adjustments needed.

**Fallback:** If the Rust/Tauri toolchain causes a material development blocker that cannot be resolved efficiently, stop and present the problem and a proposed Electron alternative for approval. Do not silently switch frameworks.

## 2.3 Architectural separation

Keep three responsibilities separate:

**Native desktop layer**
- Window lifecycle.
- Secure credential access.
- Windows startup integration.
- System tray integration when implemented.
- Native filesystem and database access where necessary.

**TypeScript core service**
- GitHub API communication.
- Data normalization.
- Agent Hub parsing.
- Story lifecycle derivation.
- Synchronization orchestration.
- SQLite repository operations.
- Event recording.
- Data validation.

**React UI**
- Dashboard.
- Repository selection.
- Panels.
- Filters.
- Search.
- Expand/collapse behavior.
- Refresh and synchronization indicators.

The core service must be testable without rendering React or launching the desktop application.

This separation is important for future mobile support. The TypeScript business logic should not depend on Tauri-specific APIs.

---

# 3. Initial V1 Scope — Thin Vertical Slice

Do not build the application in large horizontal layers.

The first useful version must work end to end.

## 3.1 First complete vertical slice

The first usable application must support:

1. Register one GitHub repository.
2. Authenticate using a read-only GitHub credential.
3. Retrieve repository information.
4. Retrieve its relevant stories and lifecycle information.
5. Retrieve pull requests and their review/check information.
6. Normalize and persist the data in SQLite.
7. Display an Attention Required panel.
8. Display a Kanban board.
9. Refresh data without requiring a Claude call.
10. Show the last successful synchronization and stale-data state.

The first release should be useful even if it contains only these two main panels.

## 3.2 V1 feature scope

| Include in V1 | Defer |
|---|---|
| Tauri desktop shell | Mobile application |
| Retro-futurist theme | Splash screen |
| Expandable bento dashboard | Manual panel resizing |
| Repository registry | Custom panel layouts |
| One or two selected repositories | Complex multi-repository administration |
| Attention Required | Morning briefing |
| Kanban board | Historical analytics |
| PR monitor | Agent handoff visualization |
| Agent Hub version comparison | Usage monitor if reliable data is unavailable |
| GitHub polling | Webhooks |
| SQLite persistence | Hosted database |
| Raw API response cache | Cloud synchronization |
| Read-only GitHub credential | GitHub write actions |
| Fixture mode | Production installer polish |
| Last-sync and stale indicators | Auto-update |
| Basic event history | Advanced agent execution monitoring |

## 3.3 Build the first slice before adding more panels

After the initial vertical slice works, add the remaining panels one at a time.

Each panel must reuse the existing data service and normalized data model.

Do not create a new API integration or separate database approach for each panel.

---

# 4. Repository Management

## 4.1 Repository registry

The landing view displays all registered repositories.

Support:

- Registering a repository manually.
- Discovering repositories from the authenticated GitHub account.
- Selecting one repository.
- Selecting two repositories.
- Removing a repository from the local registry without modifying the actual GitHub repository.

Repository registration should capture:

- GitHub owner.
- Repository name.
- Full repository identifier.
- Default branch.
- Repository URL.
- Visibility.
- Registration date.
- Last successful synchronization.
- Agent Hub adoption/version information when available.

## 4.2 Repository selector

The repository selector should be an expandable, scrollable bento cell.

It must support selecting one or two repositories.

When two repositories are selected, show a **combined dashboard**, not two independent side-by-side dashboards.

Every story, PR, issue, and event must clearly identify its originating repository.

Filters must allow the user to isolate one repository within the combined view.

The selector should remain visible and easy to access.

## 4.3 Repository status

Each registered repository should display:

- Health.
- Last synchronization.
- Number of open PRs.
- Number of active stories.
- Number of attention items.
- Agent Hub version.
- Version adoption status.

Version comparison must use authoritative adoption information.

Do not assume a repository is behind simply because a version string differs.

Inspect the Agent Hub release metadata, repository adoption manifest, pinned version, or other authoritative compatibility information. If the installed version cannot be determined, show **Unknown**.

---

# 5. Dashboard and Panel Design

## 5.1 Overall layout

The main dashboard uses an expandable bento grid.

Panels should have different sizes and priorities.

The user should be able to expand and collapse multiple panels simultaneously.

When a panel expands:

- The grid dynamically rearranges.
- Other panels reposition naturally.
- Existing expanded panels remain expanded.
- Repository selection remains unchanged.
- Refreshing data does not reset the layout.

Use a straightforward CSS Grid implementation initially. Add animation only where it improves usability.

Do not implement manual resizing or custom panel arrangements in v1.

## 5.2 Dashboard modes

Support three modes:

1. All registered repositories.
2. One selected repository.
3. Two selected repositories in a combined dashboard.

## 5.3 Initial panel priority

The first two panels are the core of v1:

1. Attention Required.
2. Kanban board.

The PR monitor is also part of the first vertical slice's data model and can be displayed as a compact panel or section as the initial interface develops.

Add remaining panels progressively.

## 5.4 Panel catalog

### A. Attention Required

This is the highest-priority panel.

It answers:

**What do I need to do right now?**

Show items such as:

- Pull requests requiring my approval.
- PRs carrying `needs-approval`.
- Visual or sensitive changes awaiting approval.
- Release PRs awaiting approval.
- Issues carrying `needs-decision`.
- Failed CI workflows.
- Failed QA checks.
- Blocked agents.
- Repeated build failures.
- Release-gate failures.
- Stories waiting for a human decision.

Each item should include:

- Short description.
- Repository.
- Related story or PR.
- Reason it requires attention.
- Current state.
- Age or last activity where available.
- Direct GitHub link.

Prioritize actionable items, not arbitrary severity scores.

Do not automatically approve, merge, or modify anything.

### B. Kanban board

The Kanban board must follow the exact Agent Hub lifecycle.

The columns are:

1. Planning
2. Backlog
3. Ready to build
4. In progress
5. Review ready
6. Done

Do not invent additional lifecycle states.

Lifecycle semantics:

- **Planning:** Story is awaiting approval.
- **Backlog:** Story is intentionally parked.
- **Ready to build:** An approved story has been merged into `main`.
- **In progress:** Work is represented by an active feature branch.
- **Review ready:** A pull request exists for the feature.
- **Done:** The feature PR has been merged into its release branch. This does not necessarily mean the release has been merged into `main` or deployed.

The exact implementation must be verified against `README.md`, `AGILE-PROCESS.md`, and the actual repository workflows.

Cards should show:

- Story title.
- Story ID.
- Repository.
- Lifecycle status.
- Assigned agent.
- Priority.
- Labels.
- Feature branch.
- Linked PR.
- Blocked state.
- Human approval requirement.

Provide filtering by:

- Repository.
- Agent.
- Priority.
- Status.

Provide search and expandable cards.

The application must derive lifecycle status from GitHub evidence, not manually assign a status based on an assumption.

### C. PR monitor

Show:

- PR number.
- Title.
- Repository.
- Author.
- Source branch.
- Target branch.
- Related story.
- Review state.
- CI state.
- QA state where available.
- Labels.
- Approval requirement.
- Age.
- Last update.

Support direct links to GitHub.

### D. GitHub issues

Display relevant issues, including:

- Bugs.
- Process issues.
- Design issues.
- Decisions.
- Release-gate failures.
- Repeated agent failures.

Show:

- Title.
- Issue number.
- Repository.
- Labels.
- Assignee.
- Age.
- Priority.
- Related story or PR.
- Direct link.

### E. Agent status

Display the six Agent Hub agents:

- Okufre — solution architect.
- Dan — project manager.
- Jesse — developer.
- Marie — designer.
- Hyma — QA.
- Justin — release manager.

These names and role descriptions are the current known mapping. At runtime, read the actual agent definitions and configuration files. Do not hardcode model assignments, instructions, or role details that may change.

Possible states:

- Active.
- Idle.
- Waiting.
- Blocked.
- Needs attention.
- Unknown.

Do not infer an agent is active simply because its story is marked In progress.

Until a reliable event source exists, use GitHub-derived signals such as:

- Last commit.
- PR creation or update.
- Issue activity.
- Recent workflow activity.

Label agent execution status as **Unknown** when there is no reliable evidence of actual execution.

### F. Pipeline health

Show:

- Current release branch.
- Release PR.
- CI status.
- Release-gate status.
- QA status.
- Failed workflows.
- Last successful workflow.
- Last failed workflow.
- Known blockers.
- Readiness evidence.

Never display a release as ready merely because the PR exists.

### G. Release monitor

Show:

- Current release branch.
- Release date.
- Release PR.
- Included stories.
- Merged feature PRs.
- Open feature PRs.
- Release-gate results.
- Required approvals.
- Readiness.
- Recent release history.

Respect the actual Agent Hub release process.

### H. Claude and GitHub usage monitor

This panel is optional and must not block v1.

Potential information:

- Claude usage and session limits.
- Remaining usage.
- Reset information.
- Historical usage.
- Model information where accessible.
- GitHub API rate limits.
- GitHub Actions minutes and quotas.

Only use supported, authorized interfaces.

Do not scrape unsupported interfaces, invent usage numbers, or expose credentials.

If a metric cannot be retrieved reliably, label it unavailable.

### I. Activity feed

Show a chronological feed of meaningful events:

- Agent activity.
- Story changes.
- Branch creation.
- PR creation and updates.
- Marie design reviews.
- Hyma QA results.
- Release-gate results.
- Merges.
- Issues.
- Approvals.
- Release events.

Each event should include:

- Timestamp.
- Repository.
- Agent or actor.
- Event type.
- Description.
- Related GitHub item.

Provide search and filters.

### J. Future panels

These remain future enhancements:

- Agent handoff visualization.
- Historical process metrics.
- Morning briefing.
- Natural-language `ASK NEON//OPS`.

Do not design or implement these during the initial phases.

However, the database must preserve useful event history from day one so these features can be added later without redesigning the entire data model.

---

# 6. Agent Hub Integration

## 6.1 Authoritative files

Inspect the Agent Hub repository and read the following files:

- `README.md`
- `AGILE-PROCESS.md`
- `DEVOPS.md`
- `priorities.md`
- `tools.md`
- `manual-setup-log.md`
- `agents/project-manager.md`
- `agents/solution-architect.md`
- `agents/design.md`
- `agents/developer.md`
- `agents/qa.md`
- `agents/release-manager.md`

Also inspect relevant:

- GitHub Actions workflows.
- Repository configuration.
- Release gates.
- Agent event or logging conventions.
- Version manifests.
- Adoption metadata.
- Other supporting documentation.

These files define the actual process. Do not replace their methodology with a generic Agile workflow.

## 6.2 Agent definitions

Read agent definitions dynamically.

Where possible, capture:

- Agent name.
- Role.
- Model.
- Model restrictions.
- Responsibilities.
- Handoff rules.
- Relevant workflow expectations.

Do not maintain duplicate agent configuration in NEON//OPS unless it is a normalized cache of authoritative source information.

## 6.3 Agent activity event log

Design a lightweight event schema during Phase 0.

The objective is to make agent execution observable without expensive polling or Claude API calls.

Potential events:

- Agent started work.
- Agent completed work.
- Agent waiting for user.
- Agent blocked.
- Agent handed work to another agent.
- Agent created or updated a branch.
- Agent submitted a PR.
- Agent requested review.

Possible event fields:

- `event_id`
- `timestamp`
- `repository`
- `agent`
- `event_type`
- `story_id`
- `branch`
- `pull_request`
- `status`
- `message`
- `correlation_id`

Evaluate a lightweight JSON Lines event file or a labeled GitHub comment/event convention.

Choose the least complicated approach compatible with the existing Agent Hub workflows.

The schema should be documented and versioned.

Do not require a large new agent infrastructure just to support status monitoring.

Until reliable events are available, use GitHub activity as supporting evidence and show agent status as Unknown when actual execution cannot be confirmed.

---

# 7. Story Lifecycle Engine

This is a foundational component and must be implemented independently of the dashboard.

Create one tested TypeScript function that derives a story's lifecycle status from its available evidence:

- Story state.
- Approval state.
- Backlog designation.
- Branch existence.
- Pull request state.
- Feature PR merge state.
- Release branch relationship.

The function must implement the exact six Agent Hub lifecycle states.

Do not scatter lifecycle rules throughout React components, API handlers, or individual panels.

Use a normalized input model and return:

- Derived lifecycle status.
- Evidence used.
- Missing evidence.
- Confidence or ambiguity indicator where appropriate.
- Explanation suitable for debugging.

If evidence conflicts or is incomplete, do not silently guess. Return an explicit unknown or ambiguous result for the relevant data condition, while preserving the six official lifecycle columns.

## 7.1 Gherkin acceptance scenarios

Before building visuals, write Gherkin scenarios for the lifecycle engine.

Cover at minimum:

- An unapproved story in Planning.
- An approved story merged into `main`.
- A story intentionally parked in Backlog.
- A story with an active feature branch.
- A story with an open PR.
- A feature PR merged into its release branch.
- A PR merged into the wrong branch.
- Missing branch or PR evidence.
- Conflicting evidence.
- A closed PR that was not merged.
- Multiple possible PRs for one story.

Use these scenarios as executable tests where practical.

The lifecycle engine is the authority for how Kanban cards are classified.

---

# 8. Data Architecture and Synchronization

## 8.1 Architecture

Use this flow:

GitHub and Agent Hub
→ TypeScript integration and parsing layer
→ Normalized application models
→ SQLite persistence
→ React dashboard

The Tauri/Rust layer provides native desktop capabilities and secure operating-system integrations.

The UI must not directly implement GitHub API calls or lifecycle rules.

## 8.2 SQLite

Use a local SQLite database.

At minimum, design tables for:

- Registered repositories.
- Stories.
- Pull requests.
- Issues.
- Branches.
- Workflow runs.
- Release information.
- Agent definitions.
- Agent events.
- Synchronization state.
- Raw API payload cache.

Use appropriate primary keys, unique constraints, indexes, and timestamps.

Repository identity must be included in records so multiple repositories can coexist without collisions.

## 8.3 Raw payload cache

Store raw GitHub API responses in a dedicated cache table.

This allows parsing and normalization bugs to be corrected without refetching all GitHub data.

The raw cache should preserve:

- Source.
- Endpoint or resource identifier.
- Repository.
- Retrieval time.
- ETag where available.
- Raw payload.
- Schema or parser version where useful.

Define a retention strategy that avoids unlimited database growth.

## 8.4 Synchronization

Use polling, not webhooks.

A desktop application does not have a reliable public endpoint for receiving GitHub webhooks. Polling is simpler and more appropriate for v1.

Use:

- GitHub REST API.
- ETags.
- Conditional requests.
- Incremental synchronization.
- Last-modified information where supported.
- Local caching.
- Configurable polling intervals.

Avoid refetching unchanged information.

Respect GitHub API rate limits and backoff behavior.

The application must show:

- Last successful sync.
- Current sync status.
- Failed sync status.
- Stale-data indicator.
- Any relevant API rate-limit issue.

A failed refresh must not destroy the last known good data.

## 8.5 Event persistence

Record useful events from the beginning.

Store events in a way that supports future historical metrics and activity timelines.

Do not implement advanced analytics yet.

## 8.6 Offline behavior

The application must display cached data when offline.

Clearly identify that the information may be stale.

Do not imply that cached information represents the current GitHub state.

---

# 9. Authentication and Security

## 9.1 GitHub authentication

For v1, use a fine-grained, read-only GitHub Personal Access Token.

Request only the repository permissions necessary to read the registered repositories and their relevant issues, PRs, branches, and workflow information.

Confirm the exact permission requirements during the technical discovery phase.

Do not request write permissions for v1.

A GitHub App may be considered later if the application needs capabilities or distribution models that justify the additional complexity.

## 9.2 Credential storage

Store the GitHub token in Windows Credential Manager.

The token must never be:

- Hardcoded.
- Committed to Git.
- Stored in frontend JavaScript.
- Exposed through React state.
- Printed in logs.
- Included in diagnostic output.

Use the Rust/native layer to manage secure credential access.

The frontend should request permitted operations without receiving the raw token.

## 9.3 Security principles

- Least-privilege authentication.
- Secure local credential handling.
- No secrets in configuration files.
- No secrets in logs.
- Validate all external data.
- Avoid unnecessary storage of sensitive information.
- Separate read-only operations from future modifying operations.
- Do not allow GitHub write actions in v1.

---

# 10. Fixture Mode and Testing

Implement fixture mode early.

Claude must be able to build and test the application without requiring a live GitHub connection.

Fixture mode should provide representative recorded GitHub responses for:

- Repositories.
- Issues.
- Stories.
- Branches.
- Pull requests.
- Reviews.
- Workflow runs.
- Release branches.
- Labels.
- Agent events.

Fixtures should include normal and exceptional situations.

Examples:

- Clean repository.
- Multiple active stories.
- PR awaiting approval.
- Failed CI.
- Blocked story.
- Feature PR merged into release.
- Missing data.
- Stale data.
- API failure.
- Conflicting lifecycle evidence.

Fixture mode must use the same parsing, normalization, lifecycle, and presentation paths as live mode.

Do not create a separate implementation for fixture data.

Tests should cover:

1. Core TypeScript business logic.
2. Story lifecycle scenarios.
3. Parsing and normalization.
4. Synchronization behavior.
5. Database persistence.
6. UI integration.
7. Tauri/native integration where necessary.

---

# 11. Design Direction — NEON//OPS

> **Two looks (2026-12-23).** This section describes the classic look. The owner added a second one, Atmosphere, which follows its own references and palette, red included. Its rules are in `docs/design/atmosphere.md`. Both show the same data.

## 11.1 Design concept

The visual identity is a modern interpretation of a 1980s digital scientific operations terminal.

Reference material:

- Two user-provided RetroVibe visual references from the original planning conversation.
- Core77 article: https://www.core77.com/posts/109822/A-Look-at-Some-Wild-1980s-Digital-Dashboards

The reference images should be retrieved from the original conversation if available. If they cannot be accessed, do not pretend they are available or invent their exact appearance. Use the written design direction and the Core77 article as the available references.

Borrow the visual vocabulary of early digital dashboards, scientific instrumentation, technical terminals, and retro-futurist interfaces.

Do not make the application look like:

- A car dashboard.
- A generic cyberpunk website.
- A gaming interface.
- A conventional enterprise SaaS dashboard.
- A simple terminal emulator.

It should feel like a sophisticated digital operations environment.

## 11.2 Color palette

| Purpose | Color | Hex |
|---|---|---|
| Background | Near-black | `#050809` |
| Primary / healthy / active | Teal-green | `#00DFA5` |
| Data visualization | Cyan | `#00CFE8` |
| Warning / pending / activity | Amber-orange | `#FF9F43` |
| AI / special states | Violet | `#A78BFA` |
| Primary text | Off-white | `#F4F7F8` |

Use color intentionally.

Do not make every component glow. Glow should be restrained and reserved for emphasis.

## 11.3 Typography

Use a combination of:

**Technical typography**
- IBM Plex Mono.
- JetBrains Mono.
- Space Mono.
- Share Tech Mono.

**Readable interface typography**
- Inter or a similarly clean modern sans-serif.

Use technical typography for:

- Headings.
- Metrics.
- Labels.
- Technical metadata.
- Status indicators.
- Identifiers.

Use readable sans-serif typography for longer descriptions and normal content.

## 11.4 Bento grid

Use a glass-inspired expandable bento grid.

Characteristics:

- Dark translucent surfaces.
- Fine illuminated borders.
- Restrained grid lines.
- Technical separators.
- Different panel sizes.
- High information density without clutter.
- Clear hierarchy.
- Multiple simultaneous expanded panels.
- Smooth transitions.

Use the layout to make important operational information immediately visible.

## 11.5 Interaction design

- Multiple panels can remain expanded.
- Expanding a panel rearranges the grid.
- Collapsing restores the compact presentation.
- Refreshing does not reset panel state.
- Repository selection persists during refresh.