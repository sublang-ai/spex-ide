<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# IR-143: Adopt @sublang/spex 8.0.0-beta.4

## Status

Decision recorded on 2026-12-21.
Tasks 1–6 complete. Independent review, full validation and merge pending.

## Intent

Keep the IDE working with the published beta and provide the validated adoption needed for the stable CLI release.

## Deliverables

- [x] Decide the format change and handling of existing environments in [DR-267](../decisions/267-adopting-spec-package-format-3.md).
- [x] Adopt the exact beta across the IDE with the matching lock and references [[release-53](../packages/release.md#release-53)].
- [x] Verify the affected behavior in a detached worktree.
- [ ] Merge one reviewed and validated pull request into `main`.

## Tasks

1. Record the decision, reconcile the affected specs and open this intent.
2. Pin the core, both shells and e2e, regenerate the npm lock and port environment reads, installs and the Playbook 21 seed.
   With the pins, move the numbered references to `cli-v8.0.0-beta.4` and add the new citations for incompatible inputs and playbook lookup in [DR-267](../decisions/267-adopting-spec-package-format-3.md), `environments` and `playbook-library`.
3. Write and compile new playbooks in the format 3 layout.
4. Show the project refusal and add the explicit global reset.
5. Keep the lock current across a registry choice.
6. Pass the credential pair on refusal, stage only scaffold outputs and read format 2 guard checks including faults.

## Verification

Use a detached scratch worktree for installs, builds and affected tests, then remove it.
Run `npm exec --offline -- spex lint`, check the tagged references with `node scripts/release-spec-references.mjs` after pinning, and run only the suites each change reaches.
Obtain a clean independent review of the entire change from the merge base with `main` through the final head.
Request full validation on the final pull-request head under [DR-255](../decisions/255-two-repositories-spex-and-spex-ide.md) and [DR-199](../decisions/199-release-gated-full-validation.md).
Merge only after that run and the required checks pass on that head.
