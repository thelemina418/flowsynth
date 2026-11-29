// Type surface for tools/release-gate.mjs (plain JavaScript so CI runs it
// under plain node); the tests compile against this.

export declare const RELEASE_TAG: RegExp;

export type ReleaseDecision = { action: "promote" } | { action: "skip"; reason: string };

export declare function checkRelease(release: {
  tag: string;
  packageVersion: string;
  draft: boolean;
  prerelease: boolean;
}): ReleaseDecision;

export interface Deployment {
  uid: string;
  url: string;
  readyState?: string;
  target?: string | null;
  meta?: Record<string, string>;
}

export declare function selectDeployment(deployments: Deployment[], sha: string): Deployment;
