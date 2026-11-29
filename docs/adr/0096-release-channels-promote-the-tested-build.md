---
status: accepted
---
# Two channels, Next and Production; a release promotes the build Next ran

Flowsynth is served on two channels. **Next** (`next.flowsynth.thelemina.dev`) is deployed on every push to `main`. **Production** (`flowsynth.thelemina.dev`, plus `flowsynth.vercel.app`) moves only when a GitHub Release is published (not a draft or pre-release) with a `vX.Y.Z` tag that matches `package.json`. Publishing does not rebuild: it promotes the deployment Next already built from the tagged commit, and fails if Next never built it, so players get exactly what was tried on Next. All deploys run from `.github/workflows/deploy.yml`; Vercel's git integration is off (`vercel.json`). This follows Lem Reader's ADR 0013.

## Considered options

- **Rebuild from the tag at release time** (rejected): what goes live would be a different artifact from the one tried on Next.
- **Vercel git integration** (rejected): it deploys every push straight to the Production domains, so there would be no Next channel ahead of a release.
- **Promote preview deployments** (rejected): promoting a preview creates a new deployment, bringing the rebuild back. Next is deployed to the production target without the production domains, then aliased, so promoting it is instant.

## Consequences

- Each channel's domain is its own origin, so saves on Next and Production are separate.
- Next sends `X-Robots-Tag: noindex`.
- Promotion assigns every production domain, Next's included, so the release job points Next back at the newest Next build afterwards.
- Rollback is Vercel's Instant Rollback. Agents may draft release notes but never publish a release or deploy.
