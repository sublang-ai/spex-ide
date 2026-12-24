<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# DR-188: Registry Sign-in Opens the Browser

## Status

Accepted (2026-11-02); revised (2026-12-24).
Amends [DR-008](008-native-shell-bridge.md), [DR-168](168-independent-package-registry.md).
Amended by [DR-275](275-records-in-the-readers-git-repository.md).

## Context

- Issue #326 reported that a registry sign-in could not open its browser page.
- The desktop's browser opener permitted only the origins of listed record services, so a home could not open its registry sign-in automatically.
- The manual sign-in link cancels navigation before asking the same opener and ignores a refusal or failure, leaving the reader no working fallback.

## Decision

- Amends [DR-008](008-native-shell-bridge.md) in the desktop's permitted sign-in origins, and [DR-168](168-independent-package-registry.md) in independent registry sign-in from the app.
- The native browser opener permits only the origin of each registry sign-in currently running.
  A registry's configuration, cached metadata or saved account alone grants no permission to open it automatically.
  Ending one flow removes only its permission; another running flow can still permit that origin.
- Automatic opening keeps the existing exact-origin, transport and URL-credential checks.
- The registry's continuation link is an ordinary external link carrying the complete sign-in URL, independent of the automatic opener's presence or result.
  On the desktop, activating it uses the shell's existing external-link behavior; in a browser, it opens a new tab.

## Consequences

- A registry-only home can sign in from the app with nothing else set up.
- Integration coverage exercises registry-only opening and the lifetime of its permission, plus manual activation after automatic opening succeeds, refuses, fails or is unavailable.
