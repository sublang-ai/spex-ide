<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-168: An Independent Package Registry

## Status

Accepted (2026-10-30); revised (2026-12-24).
Amends [DR-151](151-publish-local-spec-packages.md), [DR-165](165-one-package-manager-hosted-by-the-cli-and-the-app.md).
Amended by [DR-172](172-surfaces-a-fresh-user-reads.md), [DR-188](188-registry-sign-in-opens-the-browser.md), [DR-200](200-publishing-names-need-registry-authority.md), [DR-218](218-write-a-playbook-before-publishing.md), [DR-246](246-remove-groups-and-team-servers-from-the-clients.md), [DR-275](275-records-in-the-readers-git-repository.md).

## Context

The owner directed that package management stay separate from the person's records, and that packages, playbook authoring and publishing use only the registry account.
The package manager is one library used by the standalone CLI and the IDE.
An environment's `space` once also selected its registry, publishing destination, account and credential, so a registry failure could end record sync.
The registry's sign-in is a GitHub or GitLab account at that registry, and a project names its registry in `spex.yaml`, the public one by default.

## Decision

The IDE orchestrates registry sign-in, previews and publication against the registry selected for the environment, and nothing of the registry touches the records or their repository.

- Every registry operation uses that registry's credential or anonymous access.
  A credential an earlier Spex stored for a Space is never used, read or removed, including at the same origin.
- One registry sign-in serves every project naming that registry.
- The registry's sign-in stands where packages are managed alone: the Packages tab's header and the command line's `login`.
  The Records surface shows nothing of packages or the registry.
- The Packages tab's registry chooser offers the public registry by its display name, the registry the environment's `spex.yaml` already names where that is another, and "Other…" revealing a field for a registry's address; it reads no directory.
- Publication suggests only namespaces authorized by the selected registry account, the first by name as its untouched Org default, or an empty field without an answer; authoring and a one-shot compile need no namespace grant ([DR-218](218-write-a-playbook-before-publishing.md)).
  Account and registry changes refresh untouched fields; manually entered names and existing packages remain as they are.
- `space` in `spex.yaml` is ignored and never written ([DR-275](275-records-in-the-readers-git-repository.md)).
- Existing manifests, credentials and package names are not rewritten merely because these rules change.
  Exact installs retain the lock's source origin, version, checksum and file digests, requesting only that registry or an explicitly trusted mapping, with a registry grant where needed; matching bytes transfer no authority.
  Choosing a different future package destination requires an explicit `registry` choice.

## Consequences

- Offline authoring needs no Org; publication requires fresh registry authorization.
- Authenticated reads are never redirected across origins.
- An old private source may require its own registry sign-in.
- Integration and live acceptance cover sign-in, refresh and sign-out at more than one registry, anonymous public installs, private installation and publication, and manifests without `registry`.
