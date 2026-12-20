# Release & Publishing

Load this when touching `release.yml`, `.releaserc.json`, versioning, or npm publishing.

## The contract

1. **Conventional Commits drive the version.** On push to `main`, `semantic-release` reads the commit
   history since the last tag: `fix:` gives a patch, `feat:` a minor, `feat!:` or `BREAKING CHANGE:`
   a major. `perf:` also releases. Anything else (`chore`, `docs`, `ci`, `refactor`, `test`) does
   **not** release.
2. **It creates the tag `vX.Y.Z` and the GitHub Release, and commits nothing.** No
   `chore(release):` commit, no `CHANGELOG.md`, no version bump landed in the tree. See "Why nothing
   is committed back to `main`".
3. **The tag IS the version.** `@semantic-release/npm` writes the resolved version into
   `package.json` **in the release runner**, immediately before it packs and publishes, so the
   published tarball carries the right number. The build bakes that number into the bundle, which is
   what the `User-Agent` suffix reports.
   The `version` field committed to this repo is a permanent `0.0.0` placeholder. A checkout
   therefore reports `0.0.0` and an install from the registry reports the real version: **that is
   intended.** Do not "fix" it by hardcoding a number, and do not add a second constant.
4. **Publishing is OIDC-only.** The `release` job publishes to npm with **provenance** using GitHub's
   OIDC token through npm **trusted publishing**. **No `NPM_TOKEN` is stored anywhere**
   (`id-token: write` + `NPM_CONFIG_PROVENANCE=true`).

## The version is baked in at pack time, and the ordering is load-bearing

`src/version.ts` does **not** read `package.json` at runtime. It re-exports
`src/version.generated.ts`, which `scripts/generate-version.mjs` writes from `package.json`. A runtime
read (`createRequire(import.meta.url)("../package.json")`) cannot be emitted into CommonJS and
defeats every bundler.

That makes **when** the build runs part of the contract:

- `build` = `generate-version && tsup`, so the two can never drift.
- `prepack` = `npm run build`, and npm runs `prepack` **after** `@semantic-release/npm` has written
  the resolved version. The published artifact therefore carries the released version.
- `prepare` also regenerates the file, so a fresh clone can typecheck before it has ever built. It
  is not sufficient on its own: npm runs `prepack` *before* `prepare`, so a build wired only to
  `prepare` would pack the previous value.
- The `Build` step in `release.yml` is a pre-flight check, not the artifact. Do not remove
  `prepack`, and do not move the build after it in a way that skips `prepack`: both put a `0.0.0`
  bundle on the registry.

The `version-bake` CI job proves this: it packs at a synthetic version and asserts the installed
package reports that same version. Asserting "not `0.0.0`" would be wrong: `0.0.0` is the mandated
placeholder in the tree, so CI legitimately packs it.

## Why nothing is committed back to `main`

`main` is covered by a ruleset requiring a pull request and the gated checks. A `chore(release):`
commit pushed straight to `main` by the workflow violates it, and **`github-actions[bot]` cannot be
added to a ruleset bypass list**. Making the commit work would mean a separate identity, a GitHub App
or a deploy key, purely to write a version number the tag already carries.

So `.releaserc.json` loads neither `@semantic-release/git` nor `@semantic-release/changelog`. It
keeps `@semantic-release/npm`, which writes `package.json` in the runner's working copy and publishes
from it, and never touches git. **The generated release notes are the changelog.**

## The `conventionalcommits` preset is pinned to 9.x

`.releaserc.json` sets `preset: "conventionalcommits"` on both `commit-analyzer` and
`release-notes-generator`, because the default (angular) preset does not implement the `!` breaking
marker that `CONTRIBUTING.md` and `pr-title.yml` accept. The preset is **not** bundled with
semantic-release and must stay in `devDependencies`. Do **not** let it reach 10.x: semantic-release
25's `release-notes-generator` pins `conventional-changelog-writer ^8`, and the preset's 10.x needs
writer 9, so `generateNotes` fails with `Missing helper` *after* the version has been decided.
`.github/dependabot.yml` ignores that major for this reason.

## Bootstrap, once

npm attaches a trusted publisher only to a package that exists, and a new trusted publisher
configuration expires unless its first successful publish happens within 2 days
(<https://docs.npmjs.com/trusted-publishers>). So the first release takes these steps, in one sitting
with the merge, once the PR is green and reviewed. They run from the mailkube npm organization's
login, in a throwaway `node:26.2.0-bookworm` container; no command prints the token. Each approval
npm asks for (`auth/cli` link) lives about 5 minutes, so the person approving is present.

0. **Login check**: `npm whoami` names the login, and `npm org ls mailkube` shows it a member with
   publish rights. If it is missing, expired or short of rights, stop: no later step starts.
1. **Create the package**: in a scratch checkout of the skeleton commit on `main`,
   `npm install && npm version --no-git-tag-version 0.0.1 && npm publish --access public`. The bump
   is never committed and no tag is pushed. `npm view medusa-plugin-mailkube versions` lists what
   landed (`0.0.0-stage`, `0.0.1`, or both) some minutes after the publish.
2. **Trusted publisher**, inside the 2FA window the publish opened: `npm trust github
   medusa-plugin-mailkube --file release.yml --repository mailkube/medusa-plugin-mailkube
   --environment release --allow-publish --yes`, then `npm trust list medusa-plugin-mailkube`.
   `--allow-publish` matters: configurations created after 3 September 2026 allow only
   `npm stage publish` by default, and `@semantic-release/npm` runs `npm publish`, so without it
   the job fails after the tag and the GitHub Release exist.
3. **Merge**, right after step 2: squash-merge the PR titled
   `feat: add the Mailkube notification provider for Medusa`. With no tag, semantic-release's first
   release is `1.0.0`, so the title carries no `!` and no `BREAKING CHANGE` footer. `release.yml`
   runs, the `release` deployment waits for the reviewer's approval, and `1.0.0` is published
   through OIDC with provenance. Then `npm view medusa-plugin-mailkube dist-tags versions` shows
   `latest` at `1.0.0`.
4. **Deprecate the placeholders** once `latest` is `1.0.0`, with one approval for both versions:
   `npm deprecate medusa-plugin-mailkube@<version> "Placeholder; install 1.0.0 or later"` for each
   version `npm view` lists besides `1.0.0`. A placeholder is a risk only while it is `latest`.
5. **Recovery**: if the merge slips past 2 days, or the release fails before publishing, delete the
   trusted publisher and recreate it with step 2's command, then re-run the release
   (`gh run rerun`) the same day.

A placeholder that is `latest` exports no provider, and Medusa's loader fails the boot with
`doesn't seem to have a main service exported`. Run the deprecation and the merge in the same
sitting.

The `release` environment allows deployments from `main` only and requires a maintainer's approval.

## Do not put `provenance` in `publishConfig`

`release.yml` sets `NPM_CONFIG_PROVENANCE: "true"` for the release job, which is the right scope.
Putting `"provenance": true` in `publishConfig` applies it to **every** publish, including the
manual bootstrap one, and `libnpmpublish` then fails with `EUSAGE` because a workstation is not
GitHub Actions.

## Do not

- Do not bump `version` in `package.json` by hand, and do not add a `CHANGELOG.md`,
  `@semantic-release/git` or `@semantic-release/changelog`.
- Do not commit a long-lived `NPM_TOKEN`: that defeats OIDC.
- Do not gate `release.yml` on anything weaker than the full `ci.yml`.
