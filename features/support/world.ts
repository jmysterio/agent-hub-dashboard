import { setWorldConstructor, World } from '@cucumber/cucumber';
import { classifyStory } from '../../src/core/lifecycle/classify';
import type { Classification, PullEvidence, StoryEvidence } from '../../src/core/lifecycle/types';

/** Every fact starts unknown, so a scenario passes only because it said what it knows. */
export class LifecycleWorld extends World {
  trunk = 'main';
  evidence: StoryEvidence = {
    storyId: 'export-report',
    branch: 'feature/export-report',
    featureLocation: 'unknown',
    rowStatus: null,
    branchExists: null,
    branchHasBuildWork: null,
    pulls: null,
  };
  private result: Classification | undefined;

  addPull(pull: PullEvidence): void {
    this.evidence.pulls = [...(this.evidence.pulls ?? []), pull];
  }

  get classification(): Classification {
    this.result ??= classifyStory(this.evidence, { trunk: this.trunk });
    return this.result;
  }
}

setWorldConstructor(LifecycleWorld);
