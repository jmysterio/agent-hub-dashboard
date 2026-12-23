import assert from 'node:assert/strict';
import { Given, Then } from '@cucumber/cucumber';
import type { LifecycleWorld } from '../support/world';
import type { PullEvidence } from '../../src/core/lifecycle/types';

// ------------------------------------------------------------------ setup

Given('a repository whose trunk branch is {string}', function (this: LifecycleWorld, trunk: string) {
  this.trunk = trunk;
});

Given('a story whose branch is {string}', function (this: LifecycleWorld, branch: string) {
  this.evidence.branch = branch;
});

Given('the story file is on main', function (this: LifecycleWorld) {
  this.evidence.featureLocation = 'trunk';
});
Given('the story file is on a feature branch only', function (this: LifecycleWorld) {
  this.evidence.featureLocation = 'feature-branch';
});
Given('the story file is in an open pull request only', function (this: LifecycleWorld) {
  this.evidence.featureLocation = 'open-pr';
});
Given('the story file is on a release branch waiting for release review', function (this: LifecycleWorld) {
  this.evidence.featureLocation = 'release-branch';
});
Given('the story file location could not be read', function (this: LifecycleWorld) {
  this.evidence.featureLocation = 'unknown';
});

Given('the story row has no status word', function (this: LifecycleWorld) {
  this.evidence.rowStatus = null;
});
Given('the story row says {string}', function (this: LifecycleWorld, word: string) {
  this.evidence.rowStatus = word;
});

Given('the story branch does not exist', function (this: LifecycleWorld) {
  this.evidence.branchExists = false;
  this.evidence.branchHasBuildWork = false;
});
Given('the story branch exists with code changes', function (this: LifecycleWorld) {
  this.evidence.branchExists = true;
  this.evidence.branchHasBuildWork = true;
});
Given('the story branch exists with only docs changes', function (this: LifecycleWorld) {
  this.evidence.branchExists = true;
  this.evidence.branchHasBuildWork = false;
});
Given('the story branch could not be checked', function (this: LifecycleWorld) {
  this.evidence.branchExists = null;
  this.evidence.branchHasBuildWork = null;
});

Given('the story branch has no pull requests', function (this: LifecycleWorld) {
  this.evidence.pulls = [];
});
Given('the pull request list could not be read', function (this: LifecycleWorld) {
  this.evidence.pulls = null;
});

function pull(world: LifecycleWorld, number: number, base: string, over: Partial<PullEvidence>): void {
  world.addPull({
    number,
    state: 'open',
    merged: false,
    draft: false,
    headRef: world.evidence.branch,
    baseRef: base,
    changesOutsideDocs: true,
    ...over,
  });
}

Given('an open pull request #{int} into {string} with code changes', function (this: LifecycleWorld, n: number, base: string) {
  pull(this, n, base, {});
});
Given('an open draft pull request #{int} into {string} with code changes', function (this: LifecycleWorld, n: number, base: string) {
  pull(this, n, base, { draft: true });
});
Given('an open pull request #{int} into {string} with docs-only changes', function (this: LifecycleWorld, n: number, base: string) {
  pull(this, n, base, { changesOutsideDocs: false });
});
Given('an open pull request #{int} into {string} whose files could not be read', function (this: LifecycleWorld, n: number, base: string) {
  pull(this, n, base, { changesOutsideDocs: null });
});
Given('an open draft pull request #{int} into {string} whose files could not be read', function (this: LifecycleWorld, n: number, base: string) {
  pull(this, n, base, { draft: true, changesOutsideDocs: null });
});
Given('a merged pull request #{int} into {string} with code changes', function (this: LifecycleWorld, n: number, base: string) {
  pull(this, n, base, { state: 'closed', merged: true });
});
Given('a closed pull request #{int} into {string} that was not merged, with code changes', function (this: LifecycleWorld, n: number, base: string) {
  pull(this, n, base, { state: 'closed', merged: false });
});

// ---------------------------------------------------------------- outcomes

Then('the status is {string}', function (this: LifecycleWorld, status: string) {
  assert.equal(this.classification.status, status, this.classification.explanation);
});
Then('there is no status', function (this: LifecycleWorld) {
  assert.equal(this.classification.status, null, this.classification.explanation);
});
Then('the certainty is {string}', function (this: LifecycleWorld, certainty: string) {
  assert.equal(this.classification.certainty, certainty, this.classification.explanation);
});
Then('the linked pull request is #{int}', function (this: LifecycleWorld, n: number) {
  assert.equal(this.classification.linkedPr, n);
});
Then('the build was merged into a {string} branch', function (this: LifecycleWorld, kind: string) {
  assert.equal(this.classification.mergedInto, kind);
});
Then('the flags include {string}', function (this: LifecycleWorld, flag: string) {
  assert.ok(this.classification.flags.includes(flag as never), `flags were: ${this.classification.flags.join(', ') || '(none)'}`);
});
Then('the explanation mentions {string}', function (this: LifecycleWorld, text: string) {
  assert.ok(this.classification.explanation.includes(text), `explanation was: ${this.classification.explanation}`);
});
Then('the missing evidence mentions {string}', function (this: LifecycleWorld, text: string) {
  assert.ok(
    this.classification.missing.some((m) => m.includes(text)),
    `missing was: ${this.classification.missing.join(' | ') || '(nothing)'}`,
  );
});
