<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# spec-view: Spec View

## Intent

This spec covers the per-project spec view — its user-visible behavior, the implementation of its data plane, and the coverage that verifies that data plane.
The view is an interactive outline of the current project's `specs/` tree, pinned as the workspace's Specs tab, spanning the outline's shape, package and item presentation, group filters and search, citation navigation, the records reader, the whole-file editor, freshness, and the empty state.
Its data plane — the `specs.get` tree parse, the `specs.read` file fetch, and the `specs.write` file replacement served by the core package — is exercised for coverage against fixture spec trees written to temporary project directories.

## External Behavior

### Tree

#### spec-view-1

When the spec view is opened for a project whose `specs/` tree has been read, the spec view shall present the tree as a left-rooted collapsible outline of the `packages/` collection ([DR-015](../decisions/015-reference-content.md)) — organized by spec files, never by item grouping at the top level ([DR-011](../decisions/011-project-workspace.md)):

- collection subdirectories and root-level file nodes list at the outline's top level, spending no row on a collection root ([DR-027](../decisions/027-linked-views-contract.md)), with directory levels expanded and file nodes collapsed by default;
- directories are ordered by name, and files by basename within their directory;
- each file row fits its own width ([DR-041](../decisions/041-chrome-that-fits.md)): the collapsed intent text yields first, the package-identifier chip then truncates with the full name in its title, and below 28rem the counts' cell narrows [[spec-view-2](#spec-view-2)] and the citation rollup leaves the row for the row's title, while a nonzero unresolved count [[spec-view-19](#spec-view-19)] stays as a compact mark whose accessible name and title state it in full.

#### spec-view-55

While an item row is displayed in a file row narrower than 28rem, the spec view shall yield the row's at-a-glance extras ([DR-041](../decisions/041-chrome-that-fits.md)): the citation summary hides — the expanded row's citation rows carry the counts — and the shown-despite-filter badge wraps rather than overflowing.

### Package Nodes

#### spec-view-2

While a file node is displayed, the spec view shall present the package's header and expanded contents ([DR-158](../decisions/158-a-legible-graph-and-outline.md), [DR-207](../decisions/207-the-outline-gives-its-width-to-the-intent.md)):

- the header shows the package-identifier chip, the file's intent — held to one line only while the node is collapsed, its whole text in its title, that line reading each link by its text — and the package's item counts in one right-aligned cell, one labeled count per group holding any, in fixed order, each reading the group's short name with the count in parentheses (`Ext (7)`), in the fixed group colors — external sky, internal lime, test teal ([DR-015](../decisions/015-reference-content.md), [DR-158](../decisions/158-a-legible-graph-and-outline.md), [DR-207](../decisions/207-the-outline-gives-its-width-to-the-intent.md)) — a group with no items left out, every count carrying its group's full name in its accessible name and title, and color never the only channel ([DR-010](../decisions/010-interface-craft.md) §7, §8);
- no heading row stands over the rows: each count names its own group, and the group filters, in the same colors and named in full, give the short names in full [[spec-view-4](#spec-view-4)];
- a group whose filter is off leaves every row's cell [[spec-view-4](#spec-view-4)];
- while an expanded package's contents scroll, its header stays pinned at the outline's top until the next package's header takes its place;
- expanded, the node shows the file's intent in full — rendered as item bodies are [[spec-view-3](#spec-view-3)], its links jumping as [[spec-view-6](#spec-view-6)] states — followed by its items in document order — never sorted by ID [[meta-12](../meta.md#meta-12)] — headed wherever the file's `##` section changes between consecutive items by that section's group full name and item count in the group's color, a section outside the package grammar heading by its own words, and wherever the `###` topic changes by the topic's own words as a sub-heading beneath the section's, along with any file consistency notices;
- expanded, the node heads its items with a line set off from the intent by a rule above it alone, stating the package's item count and holding the package's two controls, each named for what it acts on: one expanding or collapsing every item body at once, marked by an expand-all glyph rather than a disclosure chevron, and one editing the spec file, opening it in the editor [[spec-view-48](#spec-view-48)] — for a file the tree marks placed [[spec-view-10](#spec-view-10)], the phrase "From ⟨org/pkg⟩ ⟨version⟩ · placed by Spex" in the control's place, its tooltip reading "Written by Spex from ⟨org/pkg⟩ ⟨version⟩ — an edit makes it yours" ([DR-174](../decisions/174-what-a-package-provides-is-placed.md)).

### Items

#### spec-view-3

While an item row is displayed, the spec view shall render the row by its expansion state:

- the row shows the item's ID chip in its group color — bounded at 10rem and truncating there, since a long ID would otherwise widen the row past the outline pane ([DR-041](../decisions/041-chrome-that-fits.md)), with the whole ID in the chip's title and accessible name — its first line, and, collapsed or expanded, a muted citation summary counting its outbound citations and inbound backlinks, which raises the summary card [[spec-view-60](#spec-view-60)];
- expanded, the row renders the item's full markdown body with horizontal overflow contained and its citations as outbound rows and inbound backlinks per [[spec-view-19](#spec-view-19)], every entry an in-view link; Markdown HTML comments are omitted from the rendering, while comment syntax inside code remains visible;
- when the ID chip is activated, the view copies the item ID to the clipboard and acknowledges in words beside the chip ([DR-010](../decisions/010-interface-craft.md) §3);
- the row's header ends with an Edit control opening its file in the editor with the caret on the item's heading [[spec-view-48](#spec-view-48)], shown by the row's hover or a focus within it and always reachable by keyboard ([DR-010](../decisions/010-interface-craft.md) §6), absent in a file the tree marks placed [[spec-view-10](#spec-view-10)].

### Citation Rows

#### spec-view-19

While an expanded item carries citations or is cited, the spec view shall present them as plain inbound and outbound item citations, with no derived classes and no relationship metadata in the protocol ([DR-158](../decisions/158-a-legible-graph-and-outline.md)):

- outbound rows list the item's citations in document order, each entry named by the cited item ID, an entry whose ID the tree does not carry marked unresolved in words;
- inbound citations render as backlink rows on the cited target, every entry listed and named by the citing item ID;
- the two rows stand in one block under the body, their labels in one column and their entries wrapping in the slack beside it;
- every file node, collapsed included, carries a rollup counting the file's inbound and outbound cross-file item citations — those whose source and target items live in different files — from one citation index keyed by item ID that the graph's counts share [[spec-view-23](#spec-view-23)], while item rows and backlink groups keep every citation regardless of file;
- the rollup stands after the counts under no heading, muted, labeled as the counts are — `Cites (17)` for its outbound count and `Cited by (9)` for its inbound count — each direction only where nonzero and named in full in its title, the whole in its accessible name [DR-207](../decisions/207-the-outline-gives-its-width-to-the-intent.md);
- a citation of an ID absent from the tree counts in neither direction: its file node carries a neutral warning mark in a narrow slot after the rollup at every width, under no heading, whose title and accessible name state how many citations name items absent from the tree;
- a record link in an item body stays a plain link, handled per [[spec-view-6](#spec-view-6)].

### Citation Previews

#### spec-view-60

When an item's citation summary [[spec-view-3](#spec-view-3)] takes a settled hover or keyboard focus, the spec view shall answer with one summary card at hand ([DR-158](../decisions/158-a-legible-graph-and-outline.md)) rather than a native tooltip:

- the card lists, under a cites heading and a cited-by heading, up to five items in each direction — each by its ID chip in its group color and its first line — and closes a longer direction with a line counting them all;
- the card opens, closes, stands one at a time with the citation preview, describes its summary, holds nothing focusable, and lies inside the outline's scrolling box as [[spec-view-61](#spec-view-61)] states for an entry's card, each listed item on one line so its height stays bounded;
- activating the summary expands the item if collapsed, scrolls its citation block into view, and moves focus onto that block, and Escape on the summary closes the card with focus staying on the summary.

#### spec-view-61

When a citation entry takes a settled hover or keyboard focus — an entry of an item's outbound or backlink rows [[spec-view-19](#spec-view-19)], or an item citation inside a rendered body [[spec-view-6](#spec-view-6)] — the spec view shall answer with one card at hand ([DR-009](../decisions/009-at-hand-interaction.md)) rather than a native tooltip:

- the card carries the cited item's ID chip in its group color [[spec-view-3](#spec-view-3)], its first line, and what the body holds beneath that statement, cut under a fade — the statement itself never repeated — and, for an ID the tree does not carry, that plain fact;
- hover opens the card only once the pointer has settled on the entry, keyboard focus opens it at once, and a pointer leaving before it settles opens nothing;
- pointer leave, blur, Escape — the rung above the selection's [[spec-view-42](#spec-view-42)] — and the entry's jump [[spec-view-6](#spec-view-6)] each close it, and one card stands at a time;
- the standing card is the entry's description for assistive technology and holds nothing focusable, so closing it strands no focus ([DR-010](../decisions/010-interface-craft.md) §6, §7);
- the card lies inside the box the outline scrolls in [[spec-view-59](#spec-view-59)], below its entry or above it where that box has no room, and never past that box's edges, so it adds neither width nor scroll to the page ([DR-041](../decisions/041-chrome-that-fits.md)).

### Guards

#### spec-view-68

While an item row is displayed for an item that a guard of the tree [[spec-view-74](#spec-view-74)] names as its rule or its guard item, the spec view shall show one guard chip on the row, after its first line ([DR-261](../decisions/261-guards-in-the-spec-view.md)):

| Standing of the guard | Chip on the rule | Chip on the guard item | Tone |
| --- | --- | --- | --- |
| approval state `approved` and no problem | `Guarded` | `Guard` | ink |
| approval state `changed` | `Guard changed` | `Guard changed` | amber |
| approval state `none` | `Not approved` | `Not approved` | amber |
| any problem | `Guard broken` | `Guard broken` | red |

- in both themes and every standing the chip leads with an outlined shield on a rule and a solid shield on a guard item, keeping only the shield below 28rem;
- a rule that several guards name shows the chip of the worst standing among them, in the order broken, changed, not approved, approved;
- a rule's partners are its guard items and a guard item's partner is its rule [[spec-view-69](#spec-view-69)], counting only items the tree carries, even if hidden by a group filter or search;
- the title and accessible name identify the role and give each guard's full standing followed by its check where shown [[spec-view-79](#spec-view-79)], naming every guard by ID on a rule and the rule by ID or `no rule read` on a guard item;
- with one partner the chip is a button whose title and accessible name end with `Go to <id>`, and with several a menu button whose title and accessible name end with `Choose a guard`;
- with no partner the chip is a plain, nonfocusable mark with no action in its name or title and no pointer or hover cue;
- an item no guard names shows no chip.

#### spec-view-86

When a reader activates a guard chip with partners [[spec-view-68](#spec-view-68)], the spec view shall leave the source item's expansion unchanged and offer the jump from that item according to the number of partners:

- one partner — jump straight to it [[spec-view-6](#spec-view-6)];
- several partners — open a menu at the chip with one in-view link per partner in guard name order, each showing the guard's ID, standing and available check [[spec-view-69](#spec-view-69)] and jumping from the source item [[spec-view-6](#spec-view-6)];
  - focus enters the menu, arrow keys move between guards and Enter chooses one ([DR-010](../decisions/010-interface-craft.md) §6);
  - a choice or outside click closes the menu, and Escape closes it with focus back on the chip and the package selection intact [[spec-view-42](#spec-view-42)].

#### spec-view-69

While an expanded item is a guard's rule or a guard item, the spec view shall add guard rows to the item's citation block [[spec-view-19](#spec-view-19)], their labels in the block's label column:

- a rule carries the row `guarded by`, with one entry per guard that names it, in name order: the guard's ID as an in-view link to the guard item in the test group's color, then the guard's standing as `approved`, `changed since approval`, `not approved` or `cannot be read`, then its check in its tone where one is shown [[spec-view-79](#spec-view-79)], then its counts of permitted and forbidden cases where it holds any;
- a guard item carries the row `guards`, with its rule's ID as an in-view link in the rule's group color, or the words `no rule read` where the guard holds none;
- a guard entry whose guard item the tree does not carry reads its ID as plain text;
- the citation rows keep every citation unchanged.

#### spec-view-70

While an expanded item is a guard item, the spec view shall show the guard's block under the item's citation block, its rows in this order, each labeled in the citation block's label column and shown only where it holds an entry:

| Row | Holds |
| --- | --- |
| `approval` | the standing's phrase [[spec-view-69](#spec-view-69)]; for `cannot be read`, each problem in its own words as code |
| `check record` | the guard's check in its tone [[spec-view-79](#spec-view-79)]; where the record names the versions of its model part, muted `Spex <spex> · TLC <tlc> · proofs <proofs>`; where the record cannot be read, the words `checked.json cannot be read:` and its cause as code |
| `covers` | the items the approval covers [[spec-view-80](#spec-view-80)] |
| `cases` | each case in the item's order as a disclosure reading its kind, `permitted` or `forbidden`, and its label, closed at first; open, the case's own words, then its steps numbered from one, each as the event, its params as `name=value`, and after `->` its stated effect as `name=value` where it states one, as code; or the words `no steps read` where the guard holds none for it |
| `review note` | `review.md` of the binding's folder where it holds one, as a link to the reader |
| `commands` | the commands to run in a terminal [[spec-view-81](#spec-view-81)] |
| `model` | each translation's file by its file name, as a link to the reader |
| `proofs` | each proof file by its file name, as a link to the reader |
| `binding` | the binding's name, then each other file directly in its folder by its file name, as a link to the reader |
| `kept faults` | each kept fault's file by its file name, as a link to the reader |
| `requests` | the requests to copy to an agent [[spec-view-82](#spec-view-82)] |

- a value reads as its text, a missing one as `none`, and a list as its values between brackets, separated by a comma and a space;
- the block edits nothing.

#### spec-view-80

While a guard's block is shown [[spec-view-70](#spec-view-70)], its `covers` row shall list each item the guard's approval covers — the guard item, the rule and each item either cites — for the person to review ([DR-273](../decisions/273-the-spec-view-helps-review-a-guard.md)):

- each entry reads the item's part, `guard item`, `rule` or `cited`, then its ID as an in-view link;
- an item the outline holds is a disclosure, closed at first, that shows a preview: the text the outline reads for it, comments included, which can end before the words the approval records do;
- each item the library found [[spec-view-74](#spec-view-74)], one the outline lacks as of `specs/meta.md` included, has a control `source` that opens its file in the reader at the item's heading [[spec-view-71](#spec-view-71)];
- where the guard is `changed since approval`, an item reads `changed` or `added` as the library reports it [[spec-view-74](#spec-view-74)], and each item the approval records that is no longer covered is listed as `gone`;
- the row says that an approval records these items' words alone, as their files hold them when it runs, that text opened in the row is a preview that can differ, and that the source is what the approval records.

#### spec-view-81

While a guard's block is shown [[spec-view-70](#spec-view-70)], its `commands` row shall hold the commands a person runs for the guard in a terminal, each on one line with a control that copies it and acknowledges in words ([DR-273](../decisions/273-the-spec-view-helps-review-a-guard.md)):

- `spex verify <guard>` and, for every guard of the project, `spex verify`, whatever the guard's standing and check;
- `spex approve <guard>` where the standing is `changed since approval` or `not approved` [[spec-view-69](#spec-view-69)];
- the project's working folder, as the folder to run them in;
- the words that `spex approve` writes the approval record at once, that `spex verify` may change the check record, and that the person reviews and commits what changed;
- a control that re-reads the tree as the view's own refresh does, with its acknowledgment [[spec-view-8](#spec-view-8)];
- the view runs none of them.

#### spec-view-82

While a guard's block is shown [[spec-view-70](#spec-view-70)], its `requests` row shall offer behind one disclosure, closed at first, the requests a person gives an agent, each as selectable text with a control that copies it and acknowledges in words ([DR-273](../decisions/273-the-spec-view-helps-review-a-guard.md)):

- explain the result of a check of this guard, named by its ID, which the person pastes after the request;
- resume this guard, named by its ID;
- suggest the rules most worth guarding in this project, named by its name;
- the text is in the interface's language, with IDs and skill names unchanged, and the view sends it nowhere.

#### spec-view-83

While an expanded behavior item of the project's own specs is named by no guard as its rule or guard item, the spec view shall offer on it one quiet disclosure, `Guard this rule`, closed at first, holding the requests to draft a guard for it, naming the item and its file, and to suggest rules to guard [[spec-view-82](#spec-view-82)]:

- in a project with no guard, this is all the view shows of guards;
- a behavior item is one under a section that names the external or internal group, in either language of the scaffold [[spec-view-12](#spec-view-12)];
- a test item, an item under a section outside the package grammar, and an item of a placed spec [[spec-view-10](#spec-view-10)] offer none.

#### spec-view-84

While a guard of the tree [[spec-view-74](#spec-view-74)] has no row in the outline for its guard item, whether the library found that item or not, the spec view shall show a notice at the head of the outline, scrolling with it, that names the guard's folder, `guards/<guard>/`, and says it has no guard item in the outline:

- each of the library's problems follows in its own words as code;
- where the library found the item, the control `source` opens its file in the reader at its heading [[spec-view-71](#spec-view-71)].

#### spec-view-85

While an expanded item is one that a guard's approval both covers and records, its standing `approved` or `changed since approval` [[spec-view-69](#spec-view-69)], the spec view shall add to the item's citation block the row `approval of`, apart from the row `guarded by`:

- it lists each such guard, in name order, as an in-view link to its guard item, and says that an edit of this item needs a new approval;
- an item added since the approval is not recorded by it, and one that is gone is no longer covered;
- a guard item does not list its own guard, whose block stands under it [[spec-view-80](#spec-view-80)].

#### spec-view-71

When a link to a guard's file, or the source of an item [[spec-view-80](#spec-view-80)] [[spec-view-84](#spec-view-84)], is activated, the spec view shall replace itself with that file's text behind a Back control, as a record's reader does [[spec-view-7](#spec-view-7)]:

- the reader is headed by the file's path from the project's root and shows the text as written, in a fixed-width face, scrolling in its own box, with no Edit control;
- a file opened for one item is scrolled to the heading line the library gives for it [[spec-view-74](#spec-view-74)], never to a match in the text;
- the reader takes the reply to its own request alone, never a late one to a request it has left;
- the fetch, by `guards.read` for a guard's file [[spec-view-75](#spec-view-75)] and `specs.read` for a spec file [[spec-view-16](#spec-view-16)], shows in progress, and a failure shows in words with a retry;
- Back returns to the specs as they stood and restores focus to the invoking link.

#### spec-view-72

While the tree holds a guard, the spec view shall offer after the group filters [[spec-view-4](#spec-view-4)] one control, `Guarded only`, with the count of the tree's guards, which narrows the outline to rules and guard items:

- the control exposes its pressed state via aria-pressed, wears ink while pressed and is off at first;
- while it is pressed, only items that a guard names as its rule or its guard item are shown, a package holding none leaves the outline and a package holding one auto-expands without persisting that expansion, as under a search [[spec-view-5](#spec-view-5)];
- it combines with the group filters and the search, an item showing only where every one of them shows it;
- a tree with no guard shows no such control.

#### spec-view-73

While a file node is displayed for a package holding a guard's rule or guard item, the spec view shall show the count of those guards after the package's citation rollup [[spec-view-19](#spec-view-19)], labeled as the rollup is, `Guards (2)`:

- the count is muted where every one of those guards is approved, amber where the worst standing among them is changed or not approved, and red where it is broken [[spec-view-68](#spec-view-68)];
- its title and accessible name say the count and each standing's count in words;
- a package holding neither shows no such count.

#### spec-view-79

While a guard's check record is read [[spec-view-74](#spec-view-74)], the spec view shall phrase the guard's check by the record's parts ([DR-261](../decisions/261-guards-in-the-spec-view.md)):

| model | code | faults | Check | Tone |
| --- | --- | --- | --- | --- |
| `same` | `same` | `same` | `checked` | emerald |
| `same` | `same` | `changed` | `kept faults changed since check` | amber |
| `same` | `same` | `none` | `kept faults not checked` | amber |
| `same` | `changed` | any | `code changed since check` | amber |
| `same` | `none` | any | `model checked only` | amber |
| `changed` | any | any | `model changed since check` | amber |
| `none` | `none` | any | `not checked` | muted |
| `none` | `same` or `changed` | any | `model not checked` | amber |
| `unknown` | any | any | none shown | — |

- a part reads `same` where its digest is the guard's as it stands, `changed` where it is another, `none` where the record holds no such part or cannot be read, and `unknown` for a guard not read whole [[4]];
- each tone is the status palette's, its text clearing 4.5:1 on the view's surfaces in both themes;
- the view runs no check.

### Filters

#### spec-view-4

When a group filter toggle is activated, the spec view shall hide or restore that group's items while keeping every package node in the outline ([DR-011](../decisions/011-project-workspace.md), [DR-158](../decisions/158-a-legible-graph-and-outline.md)):

- a package whose items are all filtered away stays visible and, when expanded, states that no items are in the active groups;
- the three group toggles carry each group's full name — its short name below 28rem, the key to the counts' colors [[spec-view-2](#spec-view-2)] — a one-line definition of the group in their title, and project-wide item counts in the group colors, expose their pressed state via aria-pressed — each led by a checkbox, pressed as a box filled in the group's color holding a check, unpressed as an empty box beside a muted name — and default to all-on;
- while any group is off, a status line under the toggles states each hidden group and its item count and offers one control turning every group back on.

### Search

#### spec-view-5

While the spec view's filter box contains text, the spec view shall narrow the outline to the matching items:

- only items whose ID (matched case-insensitively) or text matches are shown, with the current match count displayed;
- a package holding no match leaves the outline for the search's duration — the selected package excepted [[spec-view-44](#spec-view-44)] — as does a collection directory left with nothing to show, unlike a group filter, which keeps every package standing [[spec-view-4](#spec-view-4)];
- packages containing matches auto-expand without persisting that expansion;
- the box offers a control that clears it, and Escape within it clears it too;
- clearing the box restores the expansion state from before the search, and the selection's reveal re-fires after the restore [[spec-view-43](#spec-view-43)].

### Citation Jumps

#### spec-view-6

When a local link inside the view is activated, the spec view shall act by target, resolving paths against the citing file's `specs/`-relative path ([DR-011](../decisions/011-project-workspace.md)):

- an item citation, backlink, guard row link [[spec-view-69](#spec-view-69)] or guard chip's direct or chosen link [[spec-view-86](#spec-view-86)] jumps to the item in place, expanding it and its ancestors, focusing it and briefly highlighting it without changing the package selection [[spec-view-42](#spec-view-42)];
- a jump or return to an item brings its ID and first line [[spec-view-3](#spec-view-3)] into view clear of the pinned package header [[spec-view-2](#spec-view-2)] and any other controls, even for an item taller than the window;
- a target excluded by a group filter or search is revealed and marked as shown despite it;
- every in-view jump records the place it left, including a package's intent, for a return one step at a time by the control at the head of the outline, Alt+Left outside a text field or the pointer's back button;
- the control stays visible and usable from each landing with a place to return to, naming that place and, past one step, the number of steps it holds, with the full return label and Alt+Left in one tooltip across the control;
- both shortcuts are inactive while a record, the records' list or the editor stands over the specs ([DR-010](../decisions/010-interface-craft.md) §6, §7);
- a return to an item reveals and focuses its row without changing whether the item is expanded;
- the record is one reading excursion: a jump from the place just recorded adds nothing, it keeps the latest 20 places, and selecting a package, changing the search, or collapsing a package clears it;
- a cited ID that does not exist in the tree shows a transient "not found" note beside the activated link and does not navigate;
- a link resolving to a decision or intent record's exact path, or to the tree's own `meta.md`, opens that record in the records reader [[spec-view-7](#spec-view-7)];
- an item citation inside a rendered body is a focusable link, so the keyboard reaches it and the preview it raises [[spec-view-61](#spec-view-61)] without activating it;
- any other local link stays inert.

### Citation Graph

#### spec-view-20

While the spec tree renders, the spec view shall keep the outline permanent and add the citation graph beside it while the graph toggle is on ([DR-026](../decisions/026-data-graphics-craft.md), [DR-158](../decisions/158-a-legible-graph-and-outline.md)):

- the toggle defaults on and persists with the rest of the project's view state;
- the toggle is an icon control standing at the end of the graph's own line above the drawing, beside the divider the graph folds toward, while the graph shows, and at the head of the outline's filter row while it is hidden, its glyph pointing the way the graph folds or opens, its title and accessible name saying what it does — showing or hiding the citation graph — with its pressed state exposed;
- the graph is directed, carrying one node per spec file and one edge per citing→cited file pair;
- one selection serves both projections [[spec-view-42](#spec-view-42)], revealed in both when it changes [[spec-view-43](#spec-view-43)], and neither projection ever leaves the screen for it ([DR-009](../decisions/009-at-hand-interaction.md));
- the two panes stand side by side only while the split's box holds a 320px graph beside a 28rem outline, and stack otherwise;
- the boundary between the two panes starts at a third of the split's width, is draggable by pointer and by keyboard, never takes the graph below 320px or the outline below 28rem, and persists with the toggle [DR-207](../decisions/207-the-outline-gives-its-width-to-the-intent.md).

#### spec-view-42

While the spec tree renders, the spec view shall hold one selection — a single package or none — written only by its own gestures and lasting the session, with the graph on screen or not ([DR-027](../decisions/027-linked-views-contract.md)):

- selecting gestures: activating a package row in the outline by click or Enter, and activating a graph node by click or Enter; re-activating the selected package re-selects it and re-fires its reveal [[spec-view-43](#spec-view-43)], except that activating the selected package's row while it is expanded collapses it, the selection standing;
- a package row follows the tree idiom: the row is the single focusable, selectable target across its full width — a pointer cursor and a hover tint over all of it, its focus ring around the whole row and shown for keyboard focus alone — carrying aria-expanded and the selection's marking, its chevron — a pointer target of at least 24px — and the Left/Right arrow keys arrange only, and arranging never selects, deselects, or moves the camera;
- the query and the lens never write the selection [[spec-view-4](#spec-view-4)] [[spec-view-5](#spec-view-5)];
- an in-view citation jump navigates items and never moves the package selection [[spec-view-6](#spec-view-6)];
- clearing gestures: the pinned graph card's Close [[spec-view-25](#spec-view-25)], Escape once the focused widget has nothing left to dismiss — search box, records list, floating card — from either pane, and a graph-canvas press released within the drag threshold;
- the outline marks the selected row in ink — a tinted fill and an ink outline drawn whole inside the row — and the graph marks its node with the solid ink halo and isolates its neighborhood [[spec-view-25](#spec-view-25)], neither mark in the interaction hue.

#### spec-view-43

When the selection changes to a package, the spec view shall reveal it in both projections, additively ([DR-027](../decisions/027-linked-views-contract.md), [DR-158](../decisions/158-a-legible-graph-and-outline.md)):

- in the outline, the package and its ancestors open and its row scrolls to the top of the rows — writing the search's transient overlay while a search runs [[spec-view-5](#spec-view-5)], and re-firing after the search clears so the restore never hides the selection;
- in the graph, where the drawing scrolls sideways in its own box [[spec-view-59](#spec-view-59)], the box first scrolls the node into its visible width; then, only when the node and its label lie outside the viewport less the pinned package card's measured box [[spec-view-25](#spec-view-25)] or a neighbor the selection's lines reach, with its label, lies outside the viewport, the camera pans the least that keeps the node and its label clear of both and every such neighbor in view, where one pan does both, and otherwise the least that brings the node and its label clear — downward past the card where nothing shorter clears it — and the pan neither zooms nor counts as the reader moving the camera [[spec-view-27](#spec-view-27)];
- while the selection holds, the graph's reveal runs again by the same rule whenever the pinned card's measured box changes — its citation list opening or closing, the language, the canvas;
- reveal only opens and scrolls; it never collapses, clears, or closes anything.

#### spec-view-44

While a search narrows the outline [[spec-view-5](#spec-view-5)], the spec view shall retain the selected package in the outline whatever the query matches ([DR-027](../decisions/027-linked-views-contract.md)):

- the retained row keeps its full selection emphasis with its ancestors standing, worded as shown despite the search in the grammar of [[spec-view-6](#spec-view-6)]'s reveals;
- on the graph, the selection halo and the query's match marks hold full strength together, isolation included [[spec-view-25](#spec-view-25)] [[spec-view-29](#spec-view-29)].

#### spec-view-22

While the graph renders a node, the spec view shall present the package by the encodings of [DR-026](../decisions/026-data-graphics-craft.md) as [DR-158](../decisions/158-a-legible-graph-and-outline.md) amends them, one variable per channel:

- the node's area carries its package's item count, within a bounded size range, and states that count as a numeral on the node;
- a package cited by a peer is filled solid, and a package no peer cites is drawn as a ring on a tinted fill — neither treatment using the hues reserved for interaction, status, or item groups;
- the node's basename labels it, haloed in the surface color where edges pass beneath, at the first of its places around the node — below, above, right of, left of it, then below or above flush with its rim on either side — that keeps 5px from every other circle, clears every other label, and keeps 10px inside the canvas, larger packages placing first and a place crossing fewer drawn edges preferred;
- a label with no such place stays hidden until its node takes hover, keyboard focus, or the selection [[spec-view-25](#spec-view-25)], and the node's accessible name carries the basename always;
- the numeral and the label never render below their legible floor, the fitted view included [[spec-view-27](#spec-view-27)] [[spec-view-28](#spec-view-28)].

#### spec-view-23

While the graph renders, the spec view shall draw the citations between packages by the encodings of [DR-026](../decisions/026-data-graphics-craft.md) as [DR-158](../decisions/158-a-legible-graph-and-outline.md) amends them:

- with no package selected, it draws the backbone alone: one undirected line per package pair whose citations in both directions total at least the threshold of [[spec-view-66](#spec-view-66)], and per package its heaviest pair — a tie going to the pair whose partner sorts first by name — in a mid-gray of uniform width with no direction glyph, so a linked package always draws a line and a node with none has no cross-file citation;
- with a package selected, it draws every citing→cited pair touching that package as a directed edge of uniform width ending in a glyph of constant size at the cited node's rim — the package's own citations in orange — a hue outside the reserved sets — its citers' in ink — a reciprocal pair as two offset edges, and no other edge, every edge meeting a ringed node — the selection's halo or the focus ring of [[spec-view-25](#spec-view-25)] — outside that ring so no ring covers a glyph;
- an edge's width carries no count; pair counts come from the citation index the outline's rollups share [[spec-view-19](#spec-view-19)], so a citation of an ID absent from the tree counts in no pair.

#### spec-view-24

While the graph renders, the spec view shall key every channel it encodes below the graph, as text that is no control and that the selection leaves unchanged ([DR-026](../decisions/026-data-graphics-craft.md), [DR-158](../decisions/158-a-legible-graph-and-outline.md)):

- the key names the two role treatments as cited by and not cited by other packages [[spec-view-22](#spec-view-22)], and nothing else;
- node size is read off the numeral each node states [[spec-view-22](#spec-view-22)], the selection's two edge hues off the line samples in its sentence above the graph [[spec-view-66](#spec-view-66)], each neighbor's counts off the citation list [[spec-view-25](#spec-view-25)] or its line's card [[spec-view-26](#spec-view-26)], and what the overview omits off its threshold sentence [[spec-view-66](#spec-view-66)].

#### spec-view-25

While the graph renders, the spec view shall emphasize by the selection [[spec-view-42](#spec-view-42)] alone, never moving or resizing a mark ([DR-027](../decisions/027-linked-views-contract.md), [DR-158](../decisions/158-a-legible-graph-and-outline.md)):

- the selected package keeps its own marks and its citation neighbors at full strength, every other node and label dims, and only the selection's edges draw [[spec-view-23](#spec-view-23)];
- each neighbor's label carries its name alone, the edge's glyph and hue stating the direction;
- the selected package's card [[spec-view-26](#spec-view-26)] stands pinned at the graph's top-right corner, never moving with the marks, ending — where the selection has neighbors — in a control naming their number that opens and closes the citation list, named for what it does with its state exposed;
- the citation list carries column heads naming the two directions in the order every other count reads — what it cites, then what cites it — over every neighbor in descending order of its total with both counts, each entry's accessible name carrying both counts against the selected package;
- the list starts closed and stays open or closed as the reader left it across selections while the view stays open;
- the pinned card spans at most 224px or the visible width less 16px, and at most 45% of the canvas height, the list alone scrolling inside past that;
- each entry is reachable by keyboard and, while focused or hovered, lifts its node and its edges, and activating one selects that package [[spec-view-42](#spec-view-42)];
- hover and keyboard focus are inspection: they show the floating card [[spec-view-26](#spec-view-26)] and the focus ring and lift the inspected mark and its label to full strength — never dimming others, isolating, or selecting — and a click's focus is no inspection once the pointer leaves;
- keyboard focus reaches every node, with Enter selecting [[spec-view-42](#spec-view-42)];
- the query's match marks hold full strength through an isolation [[spec-view-29](#spec-view-29)];
- Escape follows the ladder of [[spec-view-42](#spec-view-42)] for the pointer and the keyboard alike: a floating card first — keyboard focus staying on its node, whose card returns only once focus moves to another node — then the selection, focus still staying.
- the pinned card carries a borderless cross with a contextual Close name and tooltip at its header's trailing edge ([DR-212](../decisions/212-panel-dismissal-as-quiet-chrome.md)); Close, or Escape clearing its selection from inside the card, returns focus to the selected package's graph node without reopening its floating inspection card ([DR-211](../decisions/211-a-panel-carries-its-own-way-out.md)).

#### spec-view-26

When a node or an edge takes hover or keyboard focus — focus a pointer's click gives counting only while the pointer stays — the spec view shall answer with a rendered card at hand ([DR-009](../decisions/009-at-hand-interaction.md), [DR-158](../decisions/158-a-legible-graph-and-outline.md)) rather than a native tooltip:

- a node's card names the package on one line; states on at most two lines, in ink, its item total, then its citations of other packages, then theirs of it, in the count grammar of an item row's citation summary [[spec-view-3](#spec-view-3)] — for a package in the foot row, that it has no citations with other packages [[spec-view-28](#spec-view-28)]; then breaks the total down by item group, one line per group in fixed order, each group's name in its fixed group color as in [[spec-view-2](#spec-view-2)], with its count in a column just past the longest name and a zero reading as a dash; text cut to its line ends in an ellipsis, never a count, and reads whole in its accessible name and hover hint;
- the selected node raises no floating card, its card standing pinned [[spec-view-25](#spec-view-25)];
- an edge's card states in one sentence, in ink, that the citing package cites the cited one so many times, and a backbone line's card states one such sentence for each direction carrying citations, never an arrow between two names [[spec-view-23](#spec-view-23)];
- the card lies inside the graph pane, placed by its own measured size — never a guess at it — so a mark at any edge and a card of any height stay clear of the pane beside it, the controls above and the key below ([DR-041](../decisions/041-chrome-that-fits.md));
- a node's card stands above or below its node, wholly inside the visible canvas, at the place that covers least by this order of yielding: the pinned card first [[spec-view-25](#spec-view-25)], then the selected node and its label, then its own node's label, its own node last.

#### spec-view-27

While the graph renders, the spec view shall move a camera over a fixed layout rather than re-laying out the tree ([DR-026](../decisions/026-data-graphics-craft.md), [DR-158](../decisions/158-a-legible-graph-and-outline.md)):

- the camera fits the whole layout with padding when the graph opens — the fitted frame; when the tree, the pane size, or the toggle changes, the base fit recomputes and the reader's own pan and zoom re-compose over it, so a resize never discards their navigation;
- a reveal pan [[spec-view-43](#spec-view-43)] never counts as the reader's own camera move, and clearing the selection returns the camera to where it stood before the first reveal pan since the last clear, unless the reader moved the camera meanwhile;
- the camera pans by drag and zooms toward the pointer between the fitted frame and a detail limit, bounded so the view overlaps the fitted frame on each axis by at least half the view's own extent;
- an icon control in the canvas's bottom-right corner, named "Fit to window" by its title and accessible name, returns the camera to the fitted frame, disabled while the camera stands there.

#### spec-view-28

When the graph builds its picture, the spec view shall settle a deterministic arrangement and solve its presentation rather than tune it ([DR-027](../decisions/027-linked-views-contract.md)):

- the settled arrangement is a pure function of the tree and its rendered label extents — never of the pane or the threshold the reader sets — drawn by the pairs of the backbone at the default threshold alone [[spec-view-66](#spec-view-66)] [[spec-view-23](#spec-view-23)], computed to rest before first paint with no opening animation, holding a minimum separation between whole marks, each node's name included;
- the picture maps the arrangement onto the pane: positions span the drawing area within a bounded aspect relaxation, never beyond the bound, and the room reserved for the marks' own extents never takes more than half of the drawing area on either axis — a pane too short for its marks lets the marks at its edges reach past the edge rather than collapsing the picture onto a point;
- marks then take the largest single scale at which no circle-and-label mark touches another, solved exactly over pairs, with the 24px activation-target floor winning over overlap, the size cap applying last, and label widths capped with an ellipsis;
- a span too small to map falls back to the identity scale, centered;
- a node dragged follows the pointer while the rest adjusts live and comes to rest after release; a release that moved its node moves only that node, leaving the selection where it was [[spec-view-42](#spec-view-42)];
- dragged positions are never persisted, so reopening the graph restores the settled arrangement;
- a package with no cross-file citation in either direction stands outside the arrangement, in one row along the canvas's foot at the picture's scale with no rule or caption, and the picture maps the rest onto the area above it ([DR-158](../decisions/158-a-legible-graph-and-outline.md)).

#### spec-view-66

While the graph renders, the spec view shall stand above it a sentence setting the backbone's minimum pair total [[spec-view-23](#spec-view-23)] ([DR-158](../decisions/158-a-legible-graph-and-outline.md)):

- the sentence reads "Only pairs with ≥ N citations", N a number field whose stops run from 1 to the largest pair total and then a last stop drawing each package's heaviest pair alone, and adds "all pairs" at the first stop and "each package's strongest only" at the last;
- the field's up and down arrows, its arrow keys, and Home and End step to the next stop that draws a different set of lines, skipping every stop drawing what its neighbor below draws, an arrow disabled at its end;
- a typed number takes effect on Enter or leaving the field, clamped to the stops and shown as the lowest stop drawing the same lines;
- its default is the lowest stop whose backbone holds at most 1.5 pairs per linked package, the last stop when no other does;
- stepping changes only which lines draw, never a node's position [[spec-view-28](#spec-view-28)], and its value lasts while the view stays open, the default returning when the view reopens;
- while a package is selected the sentence yields to how many packages share citations with the selected one, followed by two line samples, each with its arrowhead, naming the selection's citations in orange and its citers' in ink, each worded against the sentence's named package — what it cites, what cites it [[spec-view-23](#spec-view-23)], the line keeping its height, and clearing the selection restores the value it held;
- nothing else stands above the graph.

#### spec-view-29

While the graph renders beside the outline, the spec view shall seat the item filters and the search box within the outline pane and scope them to it ([DR-026](../decisions/026-data-graphics-craft.md)):

- the graph's layout and its counts follow the whole tree, whatever the filters exclude [[spec-view-4](#spec-view-4)];
- an active search [[spec-view-5](#spec-view-5)] marks the packages holding matches on the graph without moving a node, the marks holding full strength through any isolation [[spec-view-25](#spec-view-25)].

### Records

#### spec-view-7

While the spec tree renders, the spec view shall keep the outline for the spec packages and serve the tree's records as reference beside it ([DR-027](../decisions/027-linked-views-contract.md), [DR-158](../decisions/158-a-legible-graph-and-outline.md)) — a reference line in the outline pane's footer naming the decision records with their count, `map.md` and `meta.md` — each opening in place of the view:

- the footer stands below the outline's scroll, outside it, whatever the search and the filters show, naming each document by its file and its use — `map.md` the index, `meta.md` the spec format — and the empty, file-less and legacy trees carry the same footer, the decision records' entry wherever decision records exist;
- the decision records' entry replaces the view with their list, newest first, behind a Back control returning to the specs: a heading with the count, a line saying the records hold the reasons the spec items cite, a filter matching each record's ID and title, and per record the record row the Dashboard's bands share [[dashboard-40](dashboard.md#dashboard-40)] — identifier chip, title, hover, pointer — with its summary line from `map.md` beneath where the index carries one, each row opening the record in the reader;
- the list keeps its filter and scroll position while a record it opened stands, and `map.md` and `meta.md` close it as reference documents;
- intent records do not appear anywhere in the view — they are work items, carried by the Dashboard's next-work lists [[dashboard-24](dashboard.md#dashboard-24)];
- when a record is picked, the view replaces itself with that record's rendered markdown behind a Back control naming where it returns — the decision records' list for a record opened from it, else the specs — and Back restores focus to the invoking control; the specs themselves stand untouched beneath any record or list, so returning finds the selection, expansion, outline scroll and graph camera as they were — a record requested from another surface leads Back there instead [[spec-view-57](#spec-view-57)];
- the reader carries an Edit control opening the record in the editor [[spec-view-48](#spec-view-48)];
- rendered Markdown omits HTML comments such as SPDX headers and source pins, while comment syntax inside code remains visible and raw source remains unchanged for editing [[spec-view-48](#spec-view-48)];
- links inside the reader keep the view's semantics [[spec-view-6](#spec-view-6)]: a path resolving to a record, `meta.md`, or `map.md` opens in the reader, an item citation leaves the reader and jumps to the item, and any other local link stays inert;
- the record fetch shows in progress, and any fetch failure shows with a retry.

#### spec-view-57

Where a record is requested from another surface with its origin — the surface, the project it was listed under, and the control that asked — the spec view shall open it in the reader [[spec-view-7](#spec-view-7)] behind a Back control naming that surface, whose activation closes the reader and hands the origin to the host, which returns to that surface with the origin's control scrolled into view and focused ([DR-009](../decisions/009-at-hand-interaction.md)):

| Origin surface | Back reads | The host returns to |
| --- | --- | --- |
| the Dashboard | "← Back to Dashboard" | the Dashboard |
| a project's Overview | "← Back to Overview" | that project's Overview tab, or the Dashboard when the project is no longer registered |

- the origin is kept with the reader through its fetch, its retry, and an edit closing back into it [[spec-view-48](#spec-view-48)];
- the origin's control is looked up within the project's group on the returned surface; a control no longer there leaves focus unmoved.

### Editor

#### spec-view-48

When an Edit control is activated — in the records reader, on an expanded package node, or on an item row — the spec view shall replace itself with an editor holding that file's whole text as `specs.read` served it ([DR-043](../decisions/043-minimal-spec-editing.md)):

- the header names the file's `specs/`-relative path and carries Cancel, Save — disabled while the draft equals the text as read or a save is in flight — and an Edit/Preview toggle exposing its pressed state via aria-pressed;
- Edit shows the draft in a labeled monospace text field with spell-checking off, taking focus on open; Preview renders the draft as the reader renders a record [[spec-view-7](#spec-view-7)], every link inert;
- opened from an item, the field lands its caret on the item's heading line, scrolled into view;
- Cmd/Ctrl+S saves [[spec-view-50](#spec-view-50)] and Escape cancels [[spec-view-49](#spec-view-49)];
- while the draft differs from the text as read, the editor and the Specs tab carry an unsaved mark;
- the view offers no Edit control where the host wires no write, nor for a file the tree marks placed [[spec-view-10](#spec-view-10)] ([DR-174](../decisions/174-what-a-package-provides-is-placed.md)).

#### spec-view-49

While the editor's draft differs from the text as read, the spec view shall ask in place before discarding it ([DR-043](../decisions/043-minimal-spec-editing.md)):

- Cancel, Escape, and a conflict's Reload [[spec-view-50](#spec-view-50)] each show an inline confirm whose safe default keeps the draft, so an accidental Enter loses nothing;
- a draft equal to the text as read closes at once;
- a record requested from another surface [[spec-view-7](#spec-view-7)] opens in the reader beneath the standing editor, discarding nothing;
- the window's leave guard warns while any project's draft is unsaved.

#### spec-view-50

When Save is activated in the editor, the spec view shall write the draft under the token it read [[spec-view-47](#spec-view-47)] and act on the reply ([DR-043](../decisions/043-minimal-spec-editing.md)):

| Reply | Outcome |
| --- | --- |
| success | the editor closes into the reader for a record or the outline for a package, showing the saved text; the tree is re-read; the live region announces the save |
| `conflict` | the draft stays with a strip stating the file changed on disk since it was opened, offering Reload — re-fetch the file and replace the draft, asking first [[spec-view-49](#spec-view-49)] — and Overwrite — write again with no token |
| any other failure | the draft stays with the failure shown and a retry |

#### spec-view-51

While an editor stands for a project, the spec view shall keep its path, text as read, draft, token, and preview mode in the project's lifted view state, so the draft survives the workspace's own navigation — another tab, another project, another surface — and the editor returns as it was when the view remounts ([DR-043](../decisions/043-minimal-spec-editing.md)).

### Freshness

#### spec-view-8

While the spec view renders a read tree, the spec view shall show a manual refresh control labeled with the last read time in relative terms (e.g. "just now", "2m ago") — a save's re-read [[spec-view-50](#spec-view-50)] moving that label like any read — requesting a re-read and acknowledging it when the control is activated — its icon turning for at least 0.6 seconds however fast the read, and, the read having succeeded, the label then stating for 2 seconds that the tree was read again before the relative time returns, while a failed read stops the turn and leaves its error standing ([DR-010](../decisions/010-interface-craft.md) §3, §5).

### Empty and Degraded States

#### spec-view-9

Where the tree is absent or only partially parsed, the spec view shall degrade instructively and never render blank ([DR-011](../decisions/011-project-workspace.md)):

- with no `specs/` directory, an instructive empty state states what `specs/` holds and presents the command that scaffolds it (`npx @sublang/spex scaffold`) as a copyable block;
- a file that fails to parse renders a per-file notice inside its node while parsed content stays visible;
- tree-level notices render under the header.

#### spec-view-17

Where the project has no `specs/` directory, the spec view's empty state shall also offer the Academy example ([DR-015](../decisions/015-reference-content.md)) as one action that seeds and opens the example project:

- when the example's target is already a registered project, the action opens that project instead of failing;
- when seeding fails otherwise, the empty state shows the failure beside the offer and clears it on the next attempt.

#### spec-view-18

Where the project's `specs/` tree carries a legacy-generation directory other than `iterations/` [[1]], whose records still list [[spec-view-14](#spec-view-14)], the spec view shall render a migration notice naming `npx @sublang/spex scaffold --update` as a copyable block instead of a package tree, with the records access of [[spec-view-7](#spec-view-7)] still standing ([DR-015](../decisions/015-reference-content.md)):

- the notice states that the command refreshes the spec law and prints a migration prompt for an AI agent to apply, since the command restructures nothing itself ([DR-022](../decisions/022-prompt-based-migration.md)), so the tree stays legacy — and this notice stays — until that migration lands.

### Records Parsing

#### spec-view-14

The core package shall list `specs/decisions/*.md` as decision records and the union of `specs/intents/*.md` and legacy `specs/iterations/*.md` as intent records ([DR-017](../decisions/017-intent-records.md)), sorted by filename:

- a legacy file whose basename reappears under `intents/` is omitted, and both the shadowing and the directory coexistence are reported as tree notices;
- differently named files sharing a leading number all list, with each duplicated record ID a tree notice;
- each record carries an ID formed from the record kind and the filename's leading number [[meta-22](../meta.md#meta-22)] (e.g. `DR-011`), a title taken from the file's first `#` heading minus any leading `DR-nnn:`/`IR-nnn:` prefix, and a path relative to `specs/`;
- each record additionally carries the first non-empty line of its `## Status` section, verbatim, as its status — absent when the file has no `## Status` section — together with the classification the core derives from the line's first word of letters, case-insensitively, and its last-change time — the last commit touching the file where Git tracks it, else the file's modification time ([DR-038](../decisions/038-history-is-done-work.md)):

| Leading word | Classification |
| --- | --- |
| done, complete, completed, closed, shipped, released, finished | finished, done |
| superseded, cancelled, canceled, dropped, abandoned, withdrawn | finished, superseded |
| any other word, or no status | open |

### Surface Fit

#### spec-view-59

The spec view shall scroll each of its forms — the outline beside the graph, the records reader [[spec-view-7](#spec-view-7)], and the editor [[spec-view-48](#spec-view-48)] — inside its own box, which fills the surface it is given and never grows past it, however long the tree ([DR-041](../decisions/041-chrome-that-fits.md)):

- each such box is a positioned box, so the screen-reader-only text, the graph's own card [[spec-view-26](#spec-view-26)], and a citation's preview [[spec-view-61](#spec-view-61)] are contained by the box they belong to rather than being carried by the page;
- each half of the graph split [[spec-view-20](#spec-view-20)] keeps a readable floor — the graph's at least 320px wide beside the outline, the outline's package tree keeping room for an item row below the pinned header [[spec-view-2](#spec-view-2)] even when the filters wrap, the graph half holding one floor beside or below the outline with its drawing surface filling the half rather than resting at an svg's default — and the split scrolls as one where the surface cannot hold both floors, so what does not fit is reached rather than clipped away;
- where the graph pane is narrower than 320px, the graph's drawing keeps 320px and scrolls sideways inside its own box, faded at the edge it scrolls past, while the threshold sentence, the fit control, the pinned package card and the key stay within the pane's visible width.

## Internal Behavior

### Tree Parse

#### spec-view-10

When `specs.get` names a known project, the core package shall parse the project's `specs/` tree within that request — no file watcher, no cache — and reply with the parsed tree carrying its wall-clock read time, so the view can show data freshness:

- files are listed for the `packages/` collection [[meta-1](../meta.md#meta-1)], keyed by collection-relative path minus the extension, with collection subdirectories carried as navigation-only structure [[meta-31](../meta.md#meta-31)];
- each file's items keep document order, never sorted by ID;
- a tree carrying a legacy-generation directory other than `iterations/` [[1]] is flagged legacy with no files parsed ([DR-015](../decisions/015-reference-content.md));
- a project with no `specs/` directory yields a reply stating absence with empty lists rather than a failure;
- a `packages/` file whose first line is the marker an install writes [[2]], and whose bytes carry the hash the placement record under the project's `.spex/` holds for it where that record lists it, is marked placed, carrying its package's `<org>/<pkg>` and version from the marker; an edited copy is marked nothing ([DR-174](../decisions/174-what-a-package-provides-is-placed.md)).

#### spec-view-11

The core package shall take a file's package identifier from its basename [[meta-10](../meta.md#meta-10)], carrying a notice on the file naming each disagreement with it:

- a `# <pack>: <Title>` heading whose `<pack>` differs from the basename is a disagreement;
- an item-ID prefix differing from the basename [[meta-11](../meta.md#meta-11)] is a disagreement.

#### spec-view-12

For each parsed item, the core package shall report the fields the view presents:

- the item's ID and its section-kind group — External Behavior or `外部行为` external, Internal Behavior or `内部行为` internal, Verification or `验证` test — keeping the fixed three-group model ([DR-015](../decisions/015-reference-content.md));
- its containing `##` section heading, and its nearest `###` topic heading for `####` items;
- its full markdown body, and a one-line plain-prose digest of the body's first paragraph — enclosed citations dropped whole, plain links reduced to their text, inline-code backtick markers stripped with the content kept, and the punctuation gaps closed — cut at the first sentence end or line break;
- its citations, extracted in order and without duplicates from the enclosed inline item citations [[meta-16](../meta.md#meta-16)] of the body;
- for an item under a section outside the package grammar [[meta-30](../meta.md#meta-30)], the external group and a file notice naming the unexpected section.

#### spec-view-13

The core package shall return the first paragraph under `## Intent` [[meta-30](../meta.md#meta-30)] for every file that has one, on that file, together with the H1 title, so the view renders a file's summary without a second fetch.

### Guards Read

#### spec-view-74

When `specs.get` names a known project [[spec-view-10](#spec-view-10)], the core package shall read the project's guards with `readGuards` of the installed `@sublang/spex/guards` [[3]] within that request and reply with them beside the parsed tree:

- each guard is carried as the library gives it — its name, guard item, rule, cited items, cases with their steps, binding, translations with their proof files, kept faults, approval state with the inputs changed, added and gone, how the parts of its check record `guards/<guard>/checked.json` stand against it with the versions the record names and why the record cannot be read [[4]], and problems;
- the binding of a guard that holds one also carries the names of the files directly in its folder, in name order;
- a project with no `guards/` folder carries no guard;
- where the library throws, the reply carries no guard and one tree notice saying that the guards could not be read, with the library's words, and the tree is still served [[spec-view-15](#spec-view-15)].

#### spec-view-75

When `guards.read` names a known project and a path, the core package shall reply with that file's text and its path only where the path resolves to a regular file inside the project's `guards/` directory:

- an absolute path, a `..` segment, a path outside `guards/` and a symlink that leaves the project's `guards/` directory are each rejected with an `invalid_request` error;
- a missing file, and a path that names a folder, reply `not_found`;
- a file over 1 MiB, and one that is not UTF-8 text, are rejected with an `invalid_request` error saying which;
- the request writes nothing.

### Degradation

#### spec-view-15

When the tree holds an unreadable or unparseable file or an entry outside the `specs/` layout, the core package shall still reply successfully, with every other file's parse intact:

- a file that cannot be read or parsed is carried with an error notice and possibly no items;
- entries directly under `specs/` outside the layout of [[meta-1](../meta.md#meta-1)] are ignored and listed in one tree-level notice.

### Confinement

#### spec-view-16

When `specs.get` walks the tree or `specs.read` or `specs.write` names a file, the core package shall confine every filesystem access to the project:

- the tree walk never follows a symlink that escapes the project directory, skipping such entries with a tree notice;
- `specs.read` and `specs.write` resolve the requested path strictly inside the project's `specs/` directory — rejecting absolute paths, `..` segments, non-`.md` targets, and symlink escapes with an `invalid_request` error, and replying `not_found` for a missing file, so a write never creates one — and on success `specs.read` replies with the file's raw markdown, its version token [[spec-view-47](#spec-view-47)], and its last-change time.

### Write

#### spec-view-47

When `specs.write` names a file with content, the core package shall replace the file's bytes atomically under a version token — a digest of the file's bytes — and reply with the token and last-change time of the bytes it wrote ([DR-043](../decisions/043-minimal-spec-editing.md)):

- `specs.read` hands out the file's current token beside its markdown; the token follows the bytes alone, so a checkout touching the file without changing it keeps the token;
- a write carrying a `baseVersion` differing from the file's current token is refused as a `conflict` with the file unchanged, and a write carrying none is unconditional;
- the content lands as sent — no trailing newline added or removed — through a staged sibling dotfile renamed over the original with its mode preserved, so no reader sees a partial file and no stage file outlives the write;
- content identical to the file's bytes writes nothing and replies with the same token.

## Verification

### Parse Coverage

#### spec-view-30

Where a fixture tree defines package files at the collection root and nested in a collection subdirectory, the test suite shall parse the tree and assert the parse contract of [[spec-view-10](#spec-view-10)]:

- files are keyed by collection-relative path, and collection subdirectories carry no semantic grouping;
- items keep document order when it differs from ID order;
- a fixture tree is flagged legacy with no files for a group directory, a retired collection, and each directory the classification adds beyond them [[spec-view-10](#spec-view-10)].

#### spec-view-31

Where a fixture file's `# <pack>: <Title>` heading and its item-ID prefixes disagree with its basename, the test suite shall assert that the basename wins as the package identifier, with a notice naming each disagreement [[spec-view-11](#spec-view-11)].

#### spec-view-32

Where fixture items sit under the package sections, under topic headings, and carry enclosed item citations and fenced code blocks, the test suite shall assert the item fields of [[spec-view-12](#spec-view-12)]: section-kind group mapping, topic attribution for `####` items, digest truncation at the first sentence end, the digest reduced to plain prose — an enclosed citation dropped whole, a plain link reduced to its text, inline-code markers stripped, and the punctuation gaps closed — ordered de-duplicated citation extraction, and that fenced `###` lines start no item and fenced links never cite.

#### spec-view-33

Where a file carries a multi-line first paragraph under `## Intent` followed by further paragraphs, the test suite shall assert that the file's intent is the first paragraph only, joined to one line [[spec-view-13](#spec-view-13)].

### Records Coverage

#### spec-view-34

Where fixture decision and intent files carry prefixed and unprefixed `#` headings, plus one `## Status` section whose first non-empty line starts with "done", one whose line does not, and one file with no Status section, the test suite shall assert record IDs formed from filename numbers, titles with any `DR-nnn:`/`IR-nnn:` prefix stripped, `specs/`-relative paths, and filename ordering [[spec-view-14](#spec-view-14)], and that each record's status is its Status section's first non-empty line verbatim — absent for the file without one — with only the "done"-led line marking its record finished [[spec-view-14](#spec-view-14)].

#### spec-view-63

Where a fixture project is a Git work tree holding a dated and an undated intent record committed more than a day ago, every file's modification time then set to the present, beside one untracked undated record, the test suite shall assert the last change of [[spec-view-14](#spec-view-14)] case by case:

- each committed record reads its commit's time, the dated status line kept verbatim;
- the untracked record reads its file's modification time;
- outside any work tree every record reads its file's modification time;
- `specs.get` serves a committed record's last change as its commit's time.

### Degradation Coverage

#### spec-view-35

Where a fixture tree contains an unreadable file and unknown entries directly under `specs/`, the test suite shall assert the degraded parse of [[spec-view-15](#spec-view-15)]:

- the parse still succeeds, carrying a per-file error for the unreadable file and one tree notice listing the unknown entries;
- every other file's parse stays intact [[spec-view-10](#spec-view-10)];
- a fixture project with no `specs/` directory yields a reply stating absence with empty lists [[spec-view-10](#spec-view-10)].

#### spec-view-58

Where the workspace serves a project whose tree states absence with empty lists [[spec-view-10](#spec-view-10)], when the Specs tab is shown, the test suite shall assert that the empty state renders with its scaffold command and that the tab stands as the shown one [[spec-view-9](#spec-view-9)]:

- the view reads the tree's lists as it renders, so a reply carrying none at all takes the surface down instead of degrading — the state this item exists to hold.

### Citation Coverage

#### spec-view-37

Where a fixture tree carries a package item citing a peer's item, an intra-file citation, a citation of an absent ID, and a test item citing the behavior items it verifies, the test suite shall assert the citation presentation of [[spec-view-19](#spec-view-19)]:

- outbound rows name each cited item in document order, and grouped inbound backlinks sit on each cited target, the intra-file entries included, the two rows standing in one block whose labels share a column [[spec-view-19](#spec-view-19)];
- an entry raises no native tooltip: a settled hover raises the card naming the cited item, its statement carried once, a pointer that leaves first raises nothing, keyboard focus raises it at once and blur drops it, Escape drops it, a second entry leaves one card standing, an ID absent from the tree reads as not in the tree, an inline body citation raises the same card while a record link raises none, and the entry's jump drops it [[spec-view-61](#spec-view-61)];
- outbound rows mark the absent-ID entry unresolved, and backlinks list every entry without a toggle [[spec-view-19](#spec-view-19)];
- every file node, collapsed included, carries the rollup counting cross-file citations only, labeled `Cites (N)` for the outbound count and `Cited by (N)` for the inbound, a direction with none left out and each named in words in its title, the absent-ID citation counted in neither direction and shown as the file's unresolved count [[spec-view-19](#spec-view-19)];
- a settled hover or keyboard focus on an item's citation summary raises the summary card listing at most five items per direction with a line counting the rest, Escape closes it with focus kept, and activating the summary expands the item and moves focus onto its citation block [[spec-view-60](#spec-view-60)];
- an in-view jump lands from an outbound row, from a backlink and from a package's intent, and the return control at the outline's head, Alt+Left and the pointer's back button each walk back one jump to the place it left, successive jumps returning in reverse order with the control stating the steps it holds, a repeated jump from one place recording it once, the record holding the latest twenty places, selecting a package, changing the search and folding a package each clearing it, and Alt+Left in the search field or with the records' list standing over the specs leaving it untouched [[spec-view-6](#spec-view-6)];
- the return control's tooltip gives the full return label and Alt+Left over the label as well as the rest of the control [[spec-view-6](#spec-view-6)];
- a return focuses the item, leaving it open if still expanded and closed if collapsed since the jump [[spec-view-6](#spec-view-6)];
- a jump target excluded by an active search is revealed and marked [[spec-view-6](#spec-view-6)].

#### spec-view-65

Where a fixture tree carries packages under every section kind with a topic heading and a group holding no item in some package, the test suite shall assert the outline's columns, filters and controls:

- each package row carries its counts in one cell as group-colored labeled counts, `Ext (3)`, a group with no items left out, each count's accessible name carrying its group's full name, and no heading row stands [[spec-view-2](#spec-view-2)];
- a collapsed package's intent is held to one line with its whole text in its title, and expanded reads once, in full [[spec-view-2](#spec-view-2)];
- an expanded package heads its items by each section's group full name and count and its topics by their own words, and no item row carries a group word [[spec-view-2](#spec-view-2)] [[spec-view-3](#spec-view-3)];
- an expanded package's items heading states its item count under a rule above it alone and holds the expand-all control and the edit control, each named for the items or the spec file it acts on [[spec-view-2](#spec-view-2)];
- the graph's toggle ends the graph's own line while the graph shows and heads the outline's filter row while it is hidden [[spec-view-20](#spec-view-20)];
- activating the refresh control turns its icon for at least 0.6 seconds and then states for 2 seconds that the tree was read again, however fast or slow the read, while a failed read stops the turn with its error and no such statement [[spec-view-8](#spec-view-8)];
- the toggles carry the full names and definitions with aria-pressed, each led by its checkbox filled when pressed and empty when not, and turning a group off removes its count from every row's cell, keeps every package standing, and raises the status line whose control turns every group back on [[spec-view-4](#spec-view-4)].

### Graph Coverage

#### spec-view-21

Where a fixture tree carries cross-file citations, the test suite shall assert the toggle round trip: the outline renders with the toggle off and the graph joins it with the toggle on, carrying one node per file and one directed edge per citing→cited pair [[spec-view-20](#spec-view-20)], the toggle's state survives a remount with the rest of the view state [[spec-view-20](#spec-view-20)], selecting a node reveals its package in the outline while the outline stays on screen [[spec-view-43](#spec-view-43)], activating a package row selects it on the graph [[spec-view-42](#spec-view-42)], the divider starts at a third of the split and moves it within its bounds [[spec-view-20](#spec-view-20)], and a canvas press released within the drag threshold clears the selection [[spec-view-42](#spec-view-42)].

#### spec-view-38

Where a fixture tree carries packages of differing item counts, pairs of light and heavy citation weight, a reciprocally citing pair, a citation of an absent ID, and a package no citation reaches, the test suite shall assert the graph's encodings:

- node areas are ordered by item count with each count stated on its node [[spec-view-22](#spec-view-22)], and the cited and uncited role treatments are distinguished without the reserved hues [[spec-view-22](#spec-view-22)];
- at rest, only the backbone's pairs draw, each as one line of uniform width with no direction glyph, and a light pair outside it draws nothing [[spec-view-23](#spec-view-23)], every node with no line carrying no cross-file citation [[spec-view-23](#spec-view-23)];
- the threshold sentence defaults to the lowest stop holding at most 1.5 pairs per linked package — the last stop for a tree whose every pair totals one; stepping down reaches 1, drawing every pair while no node moves, each step changing the lines drawn, a typed stop drawing the same lines as a lower one reads as that lower one, and a selection replaces the sentence with the count of packages sharing citations with it and its two line samples in the edges' hues until clearing restores its value [[spec-view-66](#spec-view-66)];
- with a package selected, its pairs draw as directed edges of uniform width with a constant-size glyph, its own and its citers' in their two hues, the reciprocal pair as two offset edges, and no other edge draws [[spec-view-23](#spec-view-23)] [[spec-view-25](#spec-view-25)];
- each neighbor's label carries its name alone [[spec-view-25](#spec-view-25)], the line samples word both directions against the selected package the sentence names [[spec-view-66](#spec-view-66)], and the outline's rollups leave the absent-ID citation uncounted [[spec-view-23](#spec-view-23)];
- the selection's package card stands pinned at the canvas's top-right with its counts in ink and its citation list closed; opened, the list names every neighbor by descending total under its two column heads within the card's bounded height, focusing an entry lifts its node, activating one selects that package and leaves the list open, and a list closed stays closed for the next selection [[spec-view-25](#spec-view-25)];
- the key names the two roles alone, holds no control, and reads the same under a selection [[spec-view-24](#spec-view-24)], while the fit icon stands in the canvas, disabled at the fitted frame and enabled once the camera moves [[spec-view-27](#spec-view-27)].

#### spec-view-39

Where the graph renders in the light and the dark theme, the test suite shall assert that every resting mark and every text mark clears its contrast floor as a computed composite of its own color, its opacity, and the theme's surface — the marks of [[spec-view-22](#spec-view-22)] and [[spec-view-23](#spec-view-23)], the numeral and label of [[spec-view-22](#spec-view-22)], the legend of [[spec-view-24](#spec-view-24)], and the selection sentence's two line samples [[spec-view-66](#spec-view-66)] — with only a dimmed mark [[spec-view-25](#spec-view-25)] exempt.

#### spec-view-40

Where a fixture tree renders twice in one pane and once in a pane too short for its marks, the test suite shall assert the picture contract of [[spec-view-28](#spec-view-28)] and the label placement of [[spec-view-22](#spec-view-22)]:

- both renders settle identical node positions, with every node at or above its activation-target floor [[spec-view-28](#spec-view-28)];
- at the fitted view, no shown label lies within 5px of another node's circle, overlaps another shown label, or lies within 10px of the canvas edge, and a node whose label is hidden shows it on taking keyboard focus [[spec-view-22](#spec-view-22)];
- a drag moves its node without taking the selection, and a dragged node's positions are gone after a remount [[spec-view-28](#spec-view-28)];
- a package no citation reaches stands in the foot row with no caption, below every arranged node, and its card's second line says it has no citations with other packages [[spec-view-28](#spec-view-28)] [[spec-view-26](#spec-view-26)];
- in a pane too short for its marks the positions still span half the drawing area's height [[spec-view-28](#spec-view-28)].

#### spec-view-41

Where a fixture tree renders with the graph on, the test suite shall assert the contract's axis independence: expanding a second package by chevron leaves the selection where it was and collapsing either never clears it [[spec-view-42](#spec-view-42)], a citation jump flashes its target without moving the selection [[spec-view-42](#spec-view-42)], a search typed over a selection retains the selected package at full emphasis with the shown-despite wording [[spec-view-44](#spec-view-44)], match marks hold full strength while the selection isolates [[spec-view-25](#spec-view-25)], keyboard focus lifts a dimmed mark and shows its card without isolating, and Enter selects [[spec-view-25](#spec-view-25)], the Escape ladder dismisses card then selection from either pane [[spec-view-42](#spec-view-42)], by the keyboard closing a focused node's card with focus kept and then the selection with that card staying closed until focus moves on [[spec-view-25](#spec-view-25)], a node's card states its name, its item total with citation counts, and its per-group breakdown in the pinned card's lines [[spec-view-26](#spec-view-26)], an edge's card states its citation count [[spec-view-26](#spec-view-26)], a click that selects a node shows only the pinned card once the pointer leaves, and hovering or focusing the selected node raises no second card [[spec-view-26](#spec-view-26)], another node's card under a selection stands clear of that node's circle and, where room allows, of the pinned card [[spec-view-26](#spec-view-26)], the camera's control restores the fitted frame after a pan and a pan never leaves less than half the view over that frame [[spec-view-27](#spec-view-27)], and a filter toggle leaves the graph's counts whole [[spec-view-29](#spec-view-29)], and the pinned card's accessible header cross and Escape clear the shared selection and return focus to its package node without raising a floating card [[spec-view-25](#spec-view-25)] [[spec-view-42](#spec-view-42)].

### Records Coverage (View)

#### spec-view-45

Where a fixture tree carries decision records — once alongside package files and once with none — the test suite shall assert the records access of [[spec-view-7](#spec-view-7)]: the footer's decision records entry carries the count in both fixtures and no decision record stands in the outline [[spec-view-7](#spec-view-7)], no intent record appears anywhere in the view [[spec-view-7](#spec-view-7)], the entry opens the list newest first with each row's summary from `map.md`, its filter narrowing to a matching ID [[spec-view-7](#spec-view-7)], a record row — the identifier chip, the title, named as an opener under a pointer — opens the reader whose Back returns to the list with its filter standing, and the list's Back returns to the specs with the expanded package and outline scroll as they were [[spec-view-7](#spec-view-7)], a record requested with a Dashboard origin opens behind "← Back to Dashboard" whose activation closes the reader and hands that origin to the host [[spec-view-57](#spec-view-57)], the outline pane's footer opens `map.md` and `meta.md` in the reader, a search narrowing the outline to nothing and the file-less fixture included [[spec-view-7](#spec-view-7)], a package whose intent cites a decision record carries, expanded, that record's link opening the reader while its collapsed line reads the link's text only [[spec-view-2](#spec-view-2)] [[spec-view-6](#spec-view-6)], and, inside the reader, a record link opens that record behind the same Back, another local link stays inert, and an item citation leaves the reader and the list and lands on the item [[spec-view-7](#spec-view-7)].

### Editor Coverage

#### spec-view-64

Where a fixture spec contains block and inline HTML comments, literal comment examples in code, and escaped HTML, when the view renders its item or opens its record and editor preview, the test suite shall assert that comments are absent, code examples remain visible, and HTML is not executed [[spec-view-3](#spec-view-3)] [[spec-view-7](#spec-view-7)], while editing and saving a prose change preserves the complete source comments [[spec-view-48](#spec-view-48)] [[spec-view-50](#spec-view-50)].

#### spec-view-53

Where a fixture tree renders with a write wired and fixture reads serving text with tokens, the test suite shall assert the editor: the reader's, an expanded package's, and an item row's Edit controls open the editor on their file [[spec-view-7](#spec-view-7)] [[spec-view-2](#spec-view-2)] [[spec-view-3](#spec-view-3)] [[spec-view-48](#spec-view-48)], the item's open lands the caret on its heading line [[spec-view-48](#spec-view-48)], Save is disabled until the draft changes and Preview renders the draft with links inert [[spec-view-48](#spec-view-48)], Save writes under the read's token, closes into the reader or the outline, re-reads the tree, and announces [[spec-view-50](#spec-view-50)], a `conflict` reply shows the strip whose Reload re-fetches after a confirm and whose Overwrite writes without a token [[spec-view-50](#spec-view-50)], Cancel on a changed draft asks first and a clean draft closes at once [[spec-view-49](#spec-view-49)], and a remount restores the draft from the lifted view state [[spec-view-51](#spec-view-51)].

### Guard Coverage

#### spec-view-76

Where a fixture project holds two guards the built CLI has approved, then variants of it with one guard's input edited, its approval record removed, its guard file naming a binding that is not there, its rule citing an item of `specs/meta.md` in place of the one it cited, its rule holding a heading before its last words, its guard item's heading indented, a guard folder whose guard item is missing, no `guards/` folder, and each guard's check record written of its files, the test suite shall assert over the protocol:

- `specs.get` carries each guard with its guard item, rule, cited items, cases with their steps, binding with the names of its folder's files, translations with proof files, kept faults and the state `approved` with no problem, beside the parsed tree [[spec-view-74](#spec-view-74)];
- the variants carry the state `changed` with the edited input, the state `none`, and the state `unknown` with the problem and no binding, and the project with no `guards/` folder carries no guard and no notice [[spec-view-74](#spec-view-74)];
- the variant whose rule cites another item carries that item with its path `specs/meta.md` and line, and names the input changed, the one added and the one gone [[spec-view-74](#spec-view-74)], the rule's text is carried whole [[spec-view-10](#spec-view-10)], and `specs.read` replies with the text of `meta.md` [[spec-view-16](#spec-view-16)];
- the variants whose approved rule holds a heading inside a comment, or a deeper item's heading, before its last words name the rule as changed once those words are edited, though the outline's text of the rule ends before them, and carry the rule's heading line, from which the file `specs.read` replies with holds them [[spec-view-74](#spec-view-74)] [[spec-view-16](#spec-view-16)];
- the variant whose guard item's heading is indented, which the outline does not read, carries that item with its line [[spec-view-74](#spec-view-74)];
- the guard whose guard item is missing carries its folder's name, no guard item and the library's problem [[spec-view-74](#spec-view-74)];
- each guard carries its check record's parts as `none` where it has none and `unknown` with a problem, and in the variant with the record all three parts `same` with the record's versions, then `code` and `faults` `changed` after a code file is edited, `model` and `faults` `changed` after a translation is edited, only `faults` `changed` after only a kept fault is edited, and all three `none` with the cause where the record cannot be read [[spec-view-74](#spec-view-74)];
- `guards.read` replies with the text of a translation, a proof file, the binding's declaration and the approval record [[spec-view-75](#spec-view-75)];
- `guards.read` rejects an absolute path, a `..` segment, a path under `specs/`, a symlink out of `guards/`, a file over 1 MiB and a file that is not UTF-8 with `invalid_request`, replies `not_found` for a missing file and for a folder, and leaves the project's files as they were [[spec-view-75](#spec-view-75)].

#### spec-view-77

Where fixture trees cover both roles in all four standings, rules with one or several guards, missing partners, a package with no guard and each case of the check phrase table, the test suite shall assert the view's presentation of guards:

- in each standing the rule carries an outlined shield and the guard item a solid one with the standing's word and tone, a rule with an approved and a changed guard shows the changed standing, and an item no guard names has no chip [[spec-view-68](#spec-view-68)];
- the title and accessible name give the role, paired IDs, full standings and available checks even for guards whose items are absent, ending with `Go to <id>` for one partner or `Choose a guard` for several [[spec-view-68](#spec-view-68)];
- with no rule read or with the partner absent from the tree on either side, the mark keeps its standing and offers no action or focus [[spec-view-68](#spec-view-68)];
- a chip with one partner jumps directly in either direction, even when only one of several guard items is in the tree, leaving the source row closed or open as it was [[spec-view-86](#spec-view-86)] and revealing and focusing even a filtered partner with a return to the source [[spec-view-6](#spec-view-6)];
- with several partners the menu lists each by ID in name order with its standing and available check, each reachable by pointer and keyboard without opening the rule [[spec-view-86](#spec-view-86)], and a choice records just the jump from the rule [[spec-view-6](#spec-view-6)];
- Escape dismisses the menu and restores focus to the chip [[spec-view-86](#spec-view-86)] with the package still selected [[spec-view-42](#spec-view-42)];
- a rule's citation block holds `guarded by` with each guard's link or a missing guard item's plain ID, standing, check in its tone and counts of cases, a guard item's holds `guards` with the rule's link or `no rule read`, each link jumps to its item, and the citation rows are unchanged [[spec-view-69](#spec-view-69)];
- a guard item's block holds the approval row with each problem in its own words, each case closed at first and, opened, its words and its numbered steps with params and effect or `no steps read`, and the review note, model, proofs, binding and kept-fault rows only where they hold a file, the review note listed once and before the commands, as are the covered items and the cases [[spec-view-70](#spec-view-70)];
- a guard item's block holds `check record` directly after the approval row, reading each case of the phrase table as its check in its tone with no row for a guard not read whole [[spec-view-79](#spec-view-79)], the record's versions where it names them and the cause of a record that cannot be read as code [[spec-view-70](#spec-view-70)];
- the block's `covers` row says that its text is a preview, lists each item with its part and its mark, a disclosure shows the outline's text of an item, and `source` opens the item's file, `meta.md` included, in the reader from `specs.read`, Back restoring the control's focus [[spec-view-80](#spec-view-80)] [[spec-view-71](#spec-view-71)];
- where a heading inside a comment, or a deeper heading, ends the preview early, the source stands at the item's heading with the later words present [[spec-view-80](#spec-view-80)] [[spec-view-71](#spec-view-71)];
- the reader stands at the heading line the library gives though a quoted heading precedes it, and of two items of one file opened in turn it stands at the second whichever reply comes first [[spec-view-71](#spec-view-71)];
- the `commands` row holds both `spex verify` commands whatever the check, `spex approve <guard>` only where an approval is due, and the working folder, each control copies its command and acknowledges, a copy that fails says so, and the refresh re-reads the tree [[spec-view-81](#spec-view-81)];
- the `requests` row opens onto its texts naming the guard and the project, each copied whole by its control [[spec-view-82](#spec-view-82)];
- an unguarded behavior item offers `Guard this rule` with the item's ID and file, in a tree with guards and in one with none, and a guarded, a test and a placed item offer none; under Chinese section headings the external and internal items offer it and those of the verification section, an unexpected section and no section offer none [[spec-view-83](#spec-view-83)];
- a guard with no guard item shows in the notice with its folder and problem, one whose item the library alone found shows with a source that opens at its heading, the notices stand in the outline's scrolling box, and a tree with neither shows no notice [[spec-view-84](#spec-view-84)];
- the rule and a cited item an approval records name its guard in `approval of`, and an item added since, one that is gone and the guard item itself name none [[spec-view-85](#spec-view-85)];
- activating a file's link replaces the view with the reader headed by its path and holding its text as written, a fetch in progress and a failed one with a retry show, and Back restores the specs and the link's focus [[spec-view-71](#spec-view-71)];
- `Guarded only` shows with the tree's count of guards, pressed leaves only rules and guard items in auto-expanded packages, combines with a group filter and the search, and is absent from a tree with no guard [[spec-view-72](#spec-view-72)];
- each package holding a rule or a guard item counts its guards after its rollup in the tone of the worst standing, with the standings in its accessible name, and the package with no guard shows no count [[spec-view-73](#spec-view-73)];
- every guard tone and every check tone clears its contrast floor against the surface in both themes ([DR-026](../decisions/026-data-graphics-craft.md) §3) [[spec-view-68](#spec-view-68)] [[spec-view-73](#spec-view-73)] [[spec-view-79](#spec-view-79)].

### Confinement Coverage

#### spec-view-36

Where a fixture project contains a symlink escaping the project and `specs.read` and `specs.write` requests carry `..` segments, absolute paths, non-`.md` targets, and missing files, the test suite shall assert the confinement of [[spec-view-16](#spec-view-16)]: the tree walk skips the escaping symlink with a notice, each malformed read or write is rejected as `invalid_request`, the missing-file read and write reply `not_found` with no file created, and a valid in-tree path returns the file's raw markdown with its token over the protocol.

### Write Coverage

#### spec-view-52

Where a fixture project carries a package file read over the protocol, the test suite shall assert the write of [[spec-view-47](#spec-view-47)]: a write under the read's token replaces the bytes and a following read repeats the write's token; a write under a stale token is refused as `conflict` with the bytes unchanged; a write with no token lands; content identical to the file replies with the same token; a write without a trailing newline keeps the file without one; and no stage file remains beside the written file.

### Browser Journeys

#### spec-view-46

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the Academy example seeded and current, when the journey opens the Specs tab, the test suite shall assert the spec view through the page: the outline lists the tree's packages [[spec-view-1](#spec-view-1)] and the footer names its decision records [[spec-view-7](#spec-view-7)]; expanding a package shows its items and an item's citation activates a jump that lands on the cited item [[spec-view-2](#spec-view-2)] [[spec-view-6](#spec-view-6)]; typing in the filter box narrows the outline to matching items with the match count shown, and clearing it restores the outline [[spec-view-5](#spec-view-5)]; the graph toggle adds the citation graph beside the outline and removes it again [[spec-view-20](#spec-view-20)].

#### spec-view-54

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the Academy example seeded, when the journey opens a decision record from the Specs decision records' list and activates Edit, the test suite shall assert editing through the page: the editor opens on the record with its path named and Save disabled [[spec-view-48](#spec-view-48)]; a changed line shows under Preview [[spec-view-48](#spec-view-48)]; the editor carries no serious or critical accessibility violation in either mode; Save lands the change in the file on disk, the reader shows it, and the decision records' list title follows the re-read [[spec-view-50](#spec-view-50)]; and Edit from an expanded item — the last item of the demo's longest package, below many soft-wrapped lines — opens the package file with the caret on the item's heading line and that line inside the field's visible box [[spec-view-3](#spec-view-3)] [[spec-view-48](#spec-view-48)].

#### spec-view-62

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the Academy example seeded, when the journey opens the Specs tab and expands an item carrying citations, the test suite shall assert the preview at hand through the page: a settled hover on an outbound entry raises the card naming the cited item within a fraction of a second and the pointer leaving drops it [[spec-view-61](#spec-view-61)]; keyboard focus on an item citation inside the rendered body raises it at once and Escape drops it [[spec-view-61](#spec-view-61)]; and while the card stands it lies inside the outline's scrolling box with the page scrolling in neither direction [[spec-view-61](#spec-view-61)] [[spec-view-59](#spec-view-59)].

#### spec-view-56

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the demo project registered, when the journey opens the Specs tab with the graph shown and one package expanded at the widths 320, 480, 640, 800, 1024, and 1280 pixels, each at 800 and 400 pixels tall, with the sidebar collapsed and, from 480 pixels, open ([DR-041](../decisions/041-chrome-that-fits.md)), the test suite shall assert fit through the page, naming every offending element: no element outside a sideways-scrolling canvas is wider than its box, the surface scrolls inside its own box with nothing positioned past the viewport uncontained [[spec-view-59](#spec-view-59)], within every list row no two visible siblings overlap and every child lies inside its parent [[spec-view-1](#spec-view-1)] [[spec-view-55](#spec-view-55)] [[spec-view-3](#spec-view-3)], and every control keeps its accessible name at every size [[spec-view-1](#spec-view-1)]:

- at the 320-pixel floor in a 400-pixel-tall window, the outline's package tree stands with a height a row can be read in and scrolls to the rest [[spec-view-59](#spec-view-59)];
- at every size, the graph half stands at least as tall as its floor and, beside the outline, as the split's box and at least 320px wide beside an outline at least 28rem wide, with its drawing surface filling the half less its legend [[spec-view-20](#spec-view-20)] [[spec-view-59](#spec-view-59)];
- the package rows' count cells hold a long package name and their counts without overlap, a nonzero unresolved count staying shown [[spec-view-2](#spec-view-2)] [[spec-view-1](#spec-view-1)];
- selecting a node lands its package row at the top of the outline's scroll box with its selection outline wholly inside it [[spec-view-43](#spec-view-43)] [[spec-view-42](#spec-view-42)], and scrolling partway through that expanded package keeps its header pinned at that top [[spec-view-2](#spec-view-2)];
- a package node at each edge of the graph pane answers, on taking focus, with a card lying wholly inside that pane [[spec-view-26](#spec-view-26)];
- selecting the package nearest the fitted frame's top-right corner, with packages along the foot, shows the node and its label clear of the pinned package card at every size without zooming, with the card's citation list closed and again once opened, the view overlapping the fitted frame by at least half on each axis, and clearing the selection returns the camera to the fitted frame [[spec-view-43](#spec-view-43)] [[spec-view-25](#spec-view-25)] [[spec-view-27](#spec-view-27)];
- at 320 pixels with the sidebar collapsed, only the graph's drawing scrolls sideways, the threshold sentence, the fit control, the pinned card and the key lying inside the pane's visible width, and after a selection the node and the card both lie in it [[spec-view-59](#spec-view-59)] [[spec-view-43](#spec-view-43)];
- at 320 by 400 pixels, in English and in Chinese, with a selection's citation list open, the pinned card lies wholly in the visible canvas within 45% of its height with its own lines unclipped and the selected node and its label clear of it, and another node mid-canvas taking hover or focus raises a card lying wholly in the canvas whose measured height fits the larger side above or below that node and which covers none of that node's circle [[spec-view-25](#spec-view-25)] [[spec-view-26](#spec-view-26)].

#### spec-view-67

When the data-plane suite parses a fixture tree holding `packages/tools.md` whose first line is the marker naming `acme/tools` 1.2.0, once with no placement record and once with a record holding that file's hash, it shall assert the file marked placed with its package and version [[spec-view-10](#spec-view-10)], and unmarked once its bytes differ from the recorded hash [[spec-view-10](#spec-view-10)]; and the interface suite shall assert a placed node's header reading "From acme/tools 1.2.0 · placed by Spex" with the tooltip in the Edit control's place [[spec-view-2](#spec-view-2)], no Edit control on its item rows [[spec-view-3](#spec-view-3)], the editor opening for no such file while an unmarked file's controls stand [[spec-view-48](#spec-view-48)].

#### spec-view-87

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) shows a guard item taller than the window, when the reader follows the chips from rule to guard and back [[spec-view-86](#spec-view-86)] and retraces both jumps, the journey shall verify each landing:

- the ID and first line are visible and unobscured with the outline alone, below the graph and beside it even in a short window [[spec-view-6](#spec-view-6)] [[spec-view-59](#spec-view-59)];
- each available return control is visible and usable without scrolling, including on return to the tall guard and to the same guard collapsed at the end of the outline [[spec-view-6](#spec-view-6)].

#### spec-view-78

Where the browser journey harness ([DR-039](../decisions/039-browser-acceptance-journeys.md)) boots the served shell with the Academy example seeded and a guard the built CLI has approved written into it with its check record, when the journey opens the Specs tab, the test suite shall assert guards through the page:

- `Guarded only` shows with the count and, pressed, leaves the rule and the guard item [[spec-view-72](#spec-view-72)].
- the package counts one guard [[spec-view-73](#spec-view-73)] and the rows read `Guarded` and `Guard` respectively, with the outlined and solid shields still distinct in both themes below 28rem when the words disappear [[spec-view-68](#spec-view-68)].
- activating the rule's chip leaves the rule collapsed and lands on the guard item [[spec-view-86](#spec-view-86)], and returning focuses the still-collapsed rule [[spec-view-6](#spec-view-6)].
- expanding the rule reveals `guarded by` with the guard as approved, and its link lands on the guard item [[spec-view-69](#spec-view-69)].
- the guard item's block shows `check record` as `checked` with the record's versions [[spec-view-79](#spec-view-79)] [[spec-view-70](#spec-view-70)], and its cases, an opened case showing its words and steps [[spec-view-70](#spec-view-70)], the working folder with both `spex verify` commands [[spec-view-81](#spec-view-81)], and the rule's preview among what the approval covers, its source opening in the reader with the rule's heading in view [[spec-view-80](#spec-view-80)] [[spec-view-71](#spec-view-71)].
- a model file's link opens its text in the reader and Back returns to the guard item [[spec-view-71](#spec-view-71)].
- after the journey edits the rule's text on disk and refreshes from the block [[spec-view-81](#spec-view-81)], the rule's row carries `Guard changed` [[spec-view-68](#spec-view-68)] and the guard's `check record` reads `model changed since check` [[spec-view-79](#spec-view-79)], the rule `changed` among what the approval covers [[spec-view-80](#spec-view-80)] and `spex approve <guard>` stands among the commands [[spec-view-81](#spec-view-81)].
- an unguarded behavior item offers the request to draft a guard for it [[spec-view-83](#spec-view-83)].
- the page passes the accessibility scan with the guard's block and its requests open.

## References

[1]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/scaffold.md#scaffold-26 "Spex scaffold-26"
[2]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/environments.md#environments-41 "Spex environments-41"
[3]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/guards.md#guards-73 "Spex guards-73"
[4]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/guards.md#guards-75 "Spex guards-75"
