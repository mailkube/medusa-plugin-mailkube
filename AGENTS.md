# Project Rules

`medusa-plugin-mailkube` is a public (Apache-2.0) notification provider for Medusa 2, published to
npm as `medusa-plugin-mailkube`. It wraps the `@mailkube/mailkube-node` SDK and talks to no API of
its own. Load the relevant rule file from `.rules/` based on the task.

## Rule Index

> **Index every rule (required).** Every file in `.rules/` MUST have a row in the table below. When
> you add or rename a `.rules/` file, add or update its row in the **same change**: an unindexed rule
> is invisible, because this index is what drives progressive disclosure. The `conventions` CI job
> (`scripts/check-rule-index.sh`) fails the build if `.rules/` and this index drift. This convention
> holds for every mailkube repo.

| Rule File | Load When |
|---|---|
| `.rules/SOLID_DRY_KISS.md` | Writing or changing any code: the enforced engineering standards (SOLID, DRY, KISS, coverage, docs) and how to run each gate locally. |
| `.rules/INTEGRATION_CONTRACT.md` | Touching the provider, the payload mapping, the options, the error translation, or anything tempted to talk to the API directly: the decisions every mailkube framework integration implements identically. Shared verbatim across every integration; changes are made centrally. |
| `.rules/MEDUSA_INTEGRATION.md` | The same tasks, for the **Medusa realization**: the file-to-responsibility map, how Medusa finds and loads the provider, the field mapping and refusal rules, the error contract and what Medusa keeps of it, the integration harness and the recorded deviations. |
| `.rules/SDK_CONTRACT.md` | Understanding what the SDK underneath guarantees (config resolution, errors, idempotency, User-Agent) before assuming this package has to do any of it. Shared verbatim across every mailkube repo; changes are made centrally. |
| `.rules/RELEASE.md` | Touching `release.yml`, `.releaserc.json`, versioning, or the npm OIDC publish flow. |
| `.rules/CI_GATES.md` | Adding, removing or weakening a CI job, or when a release fails after the tag was already pushed: why the publish-readiness, dependency-floor, example-compilation and release-permission gates exist. Shared verbatim across every mailkube repo; changes are made centrally. |

## Key Conventions (always apply)

- **This is an adapter, not an SDK.** No HTTP client, no request serialization, no error envelope
  parsing. If you are writing one of those, you are in the wrong repository.
- **One payload module and one config module**: `src/payload.ts` and `src/config.ts`. Nothing else
  maps a message or builds a client.
- **One client per service instance**, built in the constructor. `send` resolves with `{ id }`, the
  Mailkube message id, which Medusa stores as the notification's `external_id`. Nothing is built per
  message.
- **An unset option is omitted, never passed as `undefined`**, so the SDK's own environment
  fallbacks survive.
- **`template` and `data` are never forwarded.** Mailkube template ids are unsupported: the project
  renders its content and passes it in `content`. A send with no `html` and no `text` is refused.
- **`provider_data` is shape-checked** against an own-key allowlist, and a refusal names the key it
  refused, before any request.
- **Every option check lives in `validateOptions`**: Medusa builds the service lazily, at the first
  send, so a constructor error would surface there and not at startup.
- **Medusa's framework is imported by `service.ts`, `errors.ts` and the entry only.** The other
  modules take and return plain values.
- **The notification's `id` is the `Idempotency-Key`**, which is why the peer floor is `2.22.7`, the
  first Medusa that keeps the id across a retry.
- **The version is never a literal.** `src/version.ts` re-exports the value the build bakes from
  `package.json`.
- **Persists nothing.** No files, no caches, no module-level mutable state.
- **Node only**, CommonJS output, TypeScript; `tsc` strict, prettier, eslint (flat config).
- **Named exports only, except the entry's default**, which Medusa's loader reads; JSDoc on every
  exported symbol.
- **90% coverage** on lines, branches, functions and statements; **complexity 10**; **jscpd 1%**.
- **Conventional Commits** for PR titles (squash-merged); only `feat:`, `fix:` and `perf:` release.
- **No `CHANGELOG.md`**: the GitHub Release notes are the changelog.
- **No secrets in the repo.** Local configuration goes in a git-ignored `.env`; publishing is
  tokenless OIDC.
- Keep `README.md` and `docs/` current: this package ships no `examples/`, so they are the only
  documentation of the wiring.
