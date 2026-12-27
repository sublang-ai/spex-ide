<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# forge-work-lists: Forge-Backed Work Lists

## Intent

This package covers how GitHub work reaches the Boss's attention: the Projects package binds a repository to its forge and owns the forge adapter, and the Dashboard renders per-project Sources rows from that same adapter.
The value — one consistent view of what needs doing — emerges only when the two packages agree on the data path.

## External Behavior

### forge-work-lists-1

Where a project is bound to a GitHub repository and its forge data is served through the project's forge adapter, when its issues and pull requests are displayed anywhere in the app — the project's Overview tab [[projects-6](projects.md#projects-6)] or the Dashboard's Sources rows [[dashboard-6](dashboard.md#dashboard-6)] — both surfaces shall apply one selection and representation, presenting identical items whenever they render the same adapter fetch:

- each row carries its entry's number and title, at most two of its forge labels as tags followed by a "+N" tag whose title lists every label ([DR-041](../decisions/041-chrome-that-fits.md));
- both surfaces keep the link available and wait for the project's ledger before showing the open intent's state or, in its absence, Queue [[dashboard-30](dashboard.md#dashboard-30)];
- the row's trailing cluster yields before the row widens its pane ([DR-041](../decisions/041-chrome-that-fits.md)): the title owns the row's slack, the state chip truncates within 6rem with its words in its tooltip, and below 28rem of row the label tags — at-a-glance duplicates — leave, every label riding the row's own title.

## Verification

### forge-work-lists-2

Where a registered fixture repository is bound to GitHub and a stub `gh` executable on `PATH` reports an authenticated account and returns fixture issues and pull requests carrying labels, the integration suite shall compare the project's Overview and Dashboard Sources rows:

- both show the same numbers, linked titles and label tags while the project is being read, with no Queue control [[forge-work-lists-1](#forge-work-lists-1)];
- once read, both show the queued issue's state, offer Queue on uncaptured rows and restore it on that issue after the intent closes [[forge-work-lists-1](#forge-work-lists-1)].
