// The release gate run by the `promote` job in .github/workflows/deploy.yml
// (ADR-0096). Reads the `release` event payload, checks the tag against
// package.json at the tagged commit, and finds the one ready Next deployment
// Vercel holds for that commit (its gitSha meta, recorded by the `next` job).
// Writes promote=true|false and url=<deployment> to $GITHUB_OUTPUT. It never
// builds or deploys; any mismatch exits non-zero so nothing is promoted.
//
// Env: GITHUB_EVENT_PATH, GITHUB_OUTPUT, VERCEL_TOKEN, VERCEL_ORG_ID,
// VERCEL_PROJECT_ID. Needs the tag in the local clone.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { checkRelease, RELEASE_TAG, selectDeployment } from "./release-gate.mjs";

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

function setOutputs(outputs) {
  const text = Object.entries(outputs).map(([k, v]) => `${k}=${v}\n`).join("");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, text);
  else process.stdout.write(text);
}

async function listNextDeployments(sha) {
  const query = new URLSearchParams({
    projectId: requireEnv("VERCEL_PROJECT_ID"),
    teamId: requireEnv("VERCEL_ORG_ID"),
    target: "production",
    state: "READY",
    "meta-gitSha": sha,
    limit: "100",
  });
  const res = await fetch(`https://api.vercel.com/v6/deployments?${query}`, {
    headers: { Authorization: `Bearer ${requireEnv("VERCEL_TOKEN")}` },
  });
  if (!res.ok) throw new Error(`listing Vercel deployments failed: HTTP ${res.status} ${await res.text()}`);
  return (await res.json()).deployments ?? [];
}

async function main() {
  const event = JSON.parse(readFileSync(requireEnv("GITHUB_EVENT_PATH"), "utf8"));
  const { tag_name: tag, draft = false, prerelease = false } = event.release ?? {};
  if (typeof tag !== "string") throw new Error("event payload has no release.tag_name");

  let sha = "";
  let packageVersion = "";
  if (!draft && !prerelease && RELEASE_TAG.test(tag)) {
    try {
      sha = git("rev-parse", "--verify", "--quiet", `refs/tags/${tag}^{commit}`);
    } catch {
      throw new Error(`tag ${tag} is not in the local clone; cannot resolve its commit`);
    }
    packageVersion = JSON.parse(git("show", `${sha}:package.json`)).version;
  }

  const decision = checkRelease({ tag, packageVersion, draft, prerelease });
  if (decision.action === "skip") {
    console.log(`::notice::${decision.reason}`);
    setOutputs({ promote: "false" });
    return;
  }

  console.log(`Release ${tag} -> commit ${sha}`);
  const deployment = selectDeployment(await listNextDeployments(sha), sha);
  console.log(`Promoting Next deployment ${deployment.url} (${deployment.uid}) to Production`);
  setOutputs({ promote: "true", url: `https://${deployment.url}` });
}

main().catch((err) => {
  console.error(`::error::${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
