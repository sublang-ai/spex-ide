<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-059: Issue Delivery Through `/dev`

## Status

Accepted (2026-09-12), revised (2026-12-17).
Amends [DR-035](035-intent-ledger.md).
Amended by [DR-104](104-spec-package-format-and-client-environments.md), [DR-271](271-playbooks-come-from-the-registry.md), [DR-280](280-a-projects-packages-and-playbooks-share-one-tab.md).

## Context

- An earlier decision carried the delivery steps as seed prose for the Captain to route, ending at an open pull request that the Boss merged by hand.
- Playbook 21's `dev` defaults to pull-request delivery when the repository has a remote, even without an issue or an explicit publication request [[1]].
- It follows the local path when the Boss requests local work or the repository has no remote [[1]].
- The pull-request paths require a clear, accessible destination and call `branch` before implementation and `pr` after clean, verified `code` success [[1]].
- The Captain's command parse takes everything after a registered command, later lines included, so a seed starting with `/dev` dispatches deterministically with the issue reference in its body.

## Decision

- Amends [DR-035](035-intent-ledger.md)'s issue capture seed.
- An issue seed is `/dev Address #N: <title>`, a blank line, and the issue's canonical URL; it carries no delivery instructions, because the playbooks own them.
- Pull-request delivery ends at a proved merge or a reported failure.
- On success `pr` reports whether it updated the local default branch.
- Local delivery ends at clean, verified `code` success.
- `branch` and `pr` are among the default playbooks ([DR-271](271-playbooks-come-from-the-registry.md)), their `coder` roles played by `dev.coder`.
- While `dev` runs and `branch` or `pr` does not, the `dev` card on the project's Packages tab ([DR-280](280-a-projects-packages-and-playbooks-share-one-tab.md)) marks pull-request delivery unavailable, naming each missing playbook and identifying local work as available.

## Consequences

- Newly queued issues carry the `/dev` seed; existing intents keep their text.
- The Dashboard's Queue control captures the issue for `/dev` and leaves the delivery route to the playbooks.
- A plain `/dev` request in a repository with a remote needs both `branch` and `pr`.

## References

[1]: https://github.com/sublang-ai/playbook/blob/v21.0.0/reference/sdlc/dev.md "Playbook 21 DEV routing and delivery"
