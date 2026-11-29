// The pure release gate behind .github/workflows/deploy.yml (ADR-0096). A
// published Release promotes the Next deployment already built from the
// tagged commit; it never rebuilds. Anything that does not line up exactly
// throws, so the job promotes nothing. Plain JavaScript so CI runs it under
// plain node; release-gate.d.mts is the TypeScript surface for the tests.

export const RELEASE_TAG = /^v\d+\.\d+\.\d+$/;

export function checkRelease({ tag, packageVersion, draft, prerelease }) {
  if (draft) return { action: "skip", reason: `${tag} is a draft; drafts never promote` };
  if (prerelease) return { action: "skip", reason: `${tag} is a pre-release; pre-releases never promote` };
  if (!RELEASE_TAG.test(tag)) throw new Error(`release tag ${JSON.stringify(tag)} is not a vX.Y.Z tag`);
  if (tag !== `v${packageVersion}`) {
    throw new Error(`tag ${tag} does not match package.json version ${JSON.stringify(packageVersion)} at the tagged commit`);
  }
  return { action: "promote" };
}

export function selectDeployment(deployments, sha) {
  // Re-checks what the API query already filtered on: the gate must not
  // trust a query parameter Vercel could silently ignore.
  const matches = deployments.filter(
    (d) => d.meta?.gitSha === sha && d.readyState === "READY" && d.target === "production",
  );
  if (matches.length === 0) {
    throw new Error(`no ready Next deployment has gitSha ${sha}; Next never built this commit, so nothing is promoted`);
  }
  if (matches.length > 1) {
    throw new Error(
      `${matches.length} ready Next deployments have gitSha ${sha}: ${matches.map((d) => d.url).join(", ")}; refusing to guess which one to promote`,
    );
  }
  return matches[0];
}
