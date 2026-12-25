<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-080: The Config Directory Is Named Config

## Status

Accepted (2026-09-20); revised (2026-12-25).
Amends [DR-004](004-config-and-persistence.md).
Amended by [DR-103](103-the-home-and-its-groups.md).

## Context

- The shared config sat at `playbook/playbook.config.yaml` under the Spex home: Playbook's DR-043 gave the launcher a singular `playbook/` namespace beside the plural `playbooks/` library Spex owns.
- The home is otherwise laid out by what a directory holds — `sessions/`, `intents/`, `playbooks/`, `local/` — never by owning product; the launcher's own sessions sit at `sessions/`.
  The `playbook/` directory holds one file, stutters, and is one letter from the library.
- Playbook's [DR-064](https://github.com/sublang-ai/playbook/blob/main/specs/decisions/064-the-config-directory-is-named-config.md) moves the canonical path to `config/playbook.config.yaml`.

## Decision

- `config/` is the directory of human-authored configuration, each file named for the format it follows; the launcher config is `config/playbook.config.yaml`, kept in the global records repository and synced with it ([DR-103](103-the-home-and-its-groups.md)), and its directory stays the primary configuration directory every relative locator resolves against.
  App-written state — preferences, caches, receipts — stays outside it; it is not configuration a person authors.
- The Records surface names `config/playbook.config.yaml` the Settings unit and family; a `playbook/` path that still appears — a lingering directory, or an older device's edit arriving through sync — is what any other path is: a tracked path listed by name, or not a Spex folder.

This amends [DR-004](004-config-and-persistence.md) in the shared config's location.

Considered and declined:

- taking over a config from a former location, the home's `playbook/` or the XDG path: Playbook of that age required the `playbooks.<id>.from` that Spex refuses ([DR-105](105-playbook-17-5-0-adoption.md)), so a new home would start on a config it cannot use;
- the file at the home's root: its backups would sit among the state files;
- `settings/`: the interface's word; the file is `*.config.yaml` and the launcher's flag is `--config`;
- renaming the file: `playbook.config.yaml` is Playbook's format name, and every raw `--config` and project-level config carries it.

## Consequences

- The storage catalog, the sync's unit and family tables and the Settings surface's intent name the new path.
- A home without a config is seeded as any new home is, and a file at a former location stays where it is, neither read nor moved.
