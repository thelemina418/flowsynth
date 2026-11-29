import { describe, expect, it } from "vitest";
import { checkRelease, selectDeployment, type Deployment } from "./release-gate.mjs";

// ADR-0096: a published vX.Y.Z release whose tag matches package.json
// promotes the one Next deployment built from the tagged commit.

const base = { tag: "v1.2.3", packageVersion: "1.2.3", draft: false, prerelease: false };

describe("checkRelease", () => {
  it("promotes a published release whose tag matches package.json", () => {
    expect(checkRelease(base)).toEqual({ action: "promote" });
  });

  it("skips drafts and pre-releases", () => {
    expect(checkRelease({ ...base, draft: true }).action).toBe("skip");
    expect(checkRelease({ ...base, prerelease: true }).action).toBe("skip");
  });

  it("rejects a malformed tag or one that disagrees with package.json", () => {
    expect(() => checkRelease({ ...base, tag: "1.2.3" })).toThrow(/not a vX\.Y\.Z tag/);
    expect(() => checkRelease({ ...base, tag: "v1.2.3-rc.1" })).toThrow(/not a vX\.Y\.Z tag/);
    expect(() => checkRelease({ ...base, packageVersion: "1.2.4" })).toThrow(/does not match/);
  });
});

describe("selectDeployment", () => {
  const sha = "abc123";
  const next = (uid: string, over: Partial<Deployment> = {}): Deployment => ({
    uid,
    url: `${uid}.vercel.app`,
    readyState: "READY",
    target: "production",
    meta: { gitSha: sha },
    ...over,
  });

  it("returns the single ready production deployment for the commit", () => {
    const pick = next("a");
    expect(selectDeployment([pick, next("b", { meta: { gitSha: "other" } })], sha)).toBe(pick);
  });

  it("ignores deployments that are not ready or not on the production target", () => {
    expect(() =>
      selectDeployment([next("a", { readyState: "ERROR" }), next("b", { target: null })], sha),
    ).toThrow(/never built this commit/);
  });

  it("refuses to guess between two matches", () => {
    expect(() => selectDeployment([next("a"), next("b")], sha)).toThrow(/refusing to guess/);
  });
});
