// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The outline's item rows (SPECV-3/SPECV-19), lifted out of the spec
// view so a second surface can draw the same rows: a row is an ID chip
// in its group colour and the item's first line under its section's
// group heading, expanding to the body with its citations. Everything the spec view
// alone owns — group filters, search reveals, the copy tick, the Edit
// control, inbound backlinks — is optional, so the Playbooks card can
// draw a parsed Gears artifact with nothing but items, an index, and a
// jump (PBLIB-22).

import {
  useState,
  type FocusEvent as ReactFocusEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";

import type { SpecGuardInfo, SpecGuardItemRef, SpecItemInfo } from "@sublang/spex-core/protocol";

import type { CitationAnchors } from "./CitationPreview.js";

import {
  citationSummary,
  coveredItems,
  groupOf,
  guardCheck,
  guardItemId,
  guardStanding,
  guardStepText,
  itemShown,
  sectionGroup,
  worstStanding,
  GROUP_NAME,
  CHECK_PHRASE,
  CHECK_TONE,
  STANDING_PHRASE,
  type CitationModel,
  type CoveredItem,
  type GuardCheck,
  type GuardIndex,
  type GuardStanding,
  type ItemLocation,
  type SpecGroup,
  type SpecViewState,
} from "../lib/spec-view-model.js";
import { i18n } from "../i18n.js";
import {
  CopyControl,
  draftRequest,
  explainRequest,
  GuardRequests,
  resumeRequest,
  suggestRequest,
  type Clipboard,
} from "./GuardRequests.js";
import { Icon } from "./Icon.js";
import { Markdown } from "./Markdown.js";
import { MenuButton } from "./MoreMenu.js";

// Group colors keep DR-011's three hues under DR-015's section-kind
// groups: external sky, internal lime, test teal — outside the
// status palette (DR-010 §8 with DR-013: emerald, amber, red, brand
// purple keep their meanings). Color is never the only channel: every
// chip and count carries the group word and an aria-label.
export const GROUP_CHIP: Record<SpecGroup, string> = {
  external: "text-sky-700 bg-sky-50 dark:text-sky-300 dark:bg-sky-950",
  internal:
    "text-lime-700 bg-lime-100 dark:text-lime-300 dark:bg-lime-950",
  test: "text-teal-700 bg-teal-50 dark:text-teal-300 dark:bg-teal-950",
};
export const GROUP_TEXT: Record<SpecGroup, string> = {
  external: "text-sky-700 dark:text-sky-400",
  internal: "text-lime-700 dark:text-lime-400",
  test: "text-teal-700 dark:text-teal-400",
};

export const LINK_CLASS = "text-brand-600 hover:underline dark:text-brand-300";

/** A guard's standing in the status tones (DR-261, DR-010 §8): ink
 * where its inputs match its approval, the amber of a notice where it
 * waits for a person, the red of a failure where a part cannot be
 * read — text steps that clear 4.5:1 on either theme's surface
 * (spec-view-68, spec-view-77). */
export const GUARD_TONE: Record<GuardStanding, string> = {
  approved: "text-neutral-800 dark:text-neutral-200",
  changed: "text-amber-700 dark:text-amber-300",
  none: "text-amber-700 dark:text-amber-300",
  broken: "text-red-700 dark:text-red-300",
};

/** A guard's check in the status tones (spec-view-79): emerald where
 * its check record holds of model and code, the muted neutral where it
 * has none, the standing's amber otherwise — text steps that clear
 * 4.5:1 on either theme's surface (spec-view-77). */
export const CHECK_TONE_CLASS: Record<GuardCheck, string> = Object.fromEntries(
  (Object.keys(CHECK_TONE) as GuardCheck[]).map((check) => [
    check,
    CHECK_TONE[check] === "good"
      ? "text-emerald-700 dark:text-emerald-300"
      : CHECK_TONE[check] === "warn"
        ? "text-amber-700 dark:text-amber-300"
        : "text-neutral-500",
  ]),
) as Record<GuardCheck, string>;

/** A guard's standing as its phrase, then its check where one is shown
 * (spec-view-68, spec-view-79). */
function standingWithCheck(guard: SpecGuardInfo): string {
  const standing = STANDING_PHRASE[guardStanding(guard)]();
  const check = guardCheck(guard);
  return check === null
    ? standing
    : i18n._({
        id: "{standing}, {check}",
        values: { standing, check: CHECK_PHRASE[check]() },
        comment: "a guard's standing, then its check, in a chip's title",
      });
}

/** The chip's outline in its tone. */
const GUARD_CHIP_BORDER: Record<GuardStanding, string> = {
  approved: "border-neutral-700 dark:border-neutral-300",
  changed: "border-amber-700 dark:border-amber-300",
  none: "border-amber-700 dark:border-amber-300",
  broken: "border-red-700 dark:border-red-300",
};

/** The chip's word (spec-view-68): `Guarded` on a rule and `Guard` on
 * a guard item while approved, else the standing's short words. */
function chipWord(standing: GuardStanding, rule: boolean): string {
  switch (standing) {
    case "approved":
      return rule
        ? i18n._({ id: "Guarded", comment: "chip on a rule's row: a guard checks this item; keep as short as the English" })
        : i18n._({ id: "Guard", comment: "chip on a guard item's row: this test item is a guard; keep as short as the English" });
    case "changed":
      return i18n._({ id: "Guard changed", comment: "chip: the guard's inputs changed since its approval; keep as short as the English" });
    case "none":
      return i18n._({ id: "Not approved", comment: "chip: the guard has no approval record; keep as short as the English" });
    case "broken":
      return i18n._({ id: "Guard broken", comment: "chip: a part of the guard cannot be read; keep as short as the English" });
  }
}

/** A guard's entry in a chip's name: its ID, its standing and its
 * check. */
function guardNamed(guard: SpecGuardInfo): string {
  return i18n._({
    id: "{guard} — {standing}",
    values: { guard: guard.name, standing: standingWithCheck(guard) },
    comment: "a guard named in a chip's title: its ID, then its standing and any check",
  });
}

/** The last segment of a path from the project's root. */
function fileName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** The DOM id of a link to a guard's file, where focus returns from
 * its reader (spec-view-71). */
export function guardFileDomId(
  id: string,
  slot: string,
  path: string,
  prefix = "specv",
): string {
  return `${prefix}-guardfile-${id}-${slot}-${path}`;
}

/** Open a file in the reader: its path from the project's root, the DOM
 * id focus returns to, and the 1-based line to stand at. */
export type OpenGuardFile = (path: string, returnFocusId?: string, line?: number) => void;

/** A link to an item's own words: its file in the reader, at the
 * heading line the library read (spec-view-80, spec-view-84). */
export function SourceLink({
  from,
  source,
  onOpen,
  idPrefix,
}: {
  /** The guard item, or the guard, the link stands under. */
  from: string;
  source: SpecGuardItemRef;
  onOpen: OpenGuardFile;
  idPrefix?: string;
}) {
  const domId = guardFileDomId(from, source.id, source.path, idPrefix);
  return (
    <button
      id={domId}
      type="button"
      data-testid={`guard-file-${from}-${source.id}-${source.path}`}
      aria-label={i18n._({
        id: "source of {id}",
        values: { id: source.id },
        comment: "accessible name of the control that opens a spec item's file at its heading; it must contain the translation of 'source'",
      })}
      onClick={() => onOpen(source.path, domId, source.line)}
      className={`-mx-1 -my-1 rounded px-1 py-1 ${LINK_CLASS}`}
    >
      {i18n._({ id: "source", comment: "control that opens a spec item's file at its heading, beside the item's ID" })}
    </button>
  );
}

/** A row's DOM id, scoped by its host: the spec view owns one outline
 * per surface, while two Playbooks cards can hold open item lists at
 * once, so each list names its own rows. */
export function itemDomId(id: string, prefix = "specv"): string {
  return `${prefix}-item-${id}`;
}

/** The DOM id of an expanded item's citation block, where its summary
 * hands focus (spec-view-60). */
export function citationsDomId(id: string, prefix = "specv"): string {
  return `${prefix}-cites-${id}`;
}

/** The link key a summary's card rides, so the one card machine tells
 * a summary from an entry (spec-view-60). */
export function summaryKey(id: string): string {
  return `summary:${id}`;
}

/** What the guard block and the requests need of the host (DR-273). */
export interface GuardHost {
  /** The project's name, for a request that names the project. */
  project: string;
  /** The working folder the commands are run in. */
  folder?: string;
  /** The host's one re-read, and where it stands (spec-view-8). */
  refresh: "idle" | "reading" | "done";
  onRefresh: () => void;
}

// ---------------------------------------------------------------------------
// One expanded file's items in document order, grouped under their
// verbatim `##` section headings with `###` topics as nested labels
// whenever they change between consecutive items (DR-011/DR-015 —
// never sorted by ID; META-12 makes numbering non-positional).
// ---------------------------------------------------------------------------

export function SpecItemRows({
  items,
  idPrefix,
  expandedItems,
  filters,
  search,
  revealed,
  citations,
  itemIndex,
  copiedId,
  copyFailedId,
  flashId,
  notFoundKey,
  onToggleItem,
  onCopy,
  onJump,
  onBodyLinkClick,
  onBodyLinkPreview,
  preview,
  onEditItem,
  editFailure,
  onOpenCitations,
  guards,
  guardedOnly,
  onOpenGuardFile,
  guardHost,
  draftable,
}: {
  items: SpecItemInfo[];
  /** DOM-id scope for the rows; the spec view keeps the default. */
  idPrefix?: string;
  expandedItems: ReadonlySet<string>;
  /** Group filters, where the host has them; without them no row is
   * ever shown despite a filter. */
  filters?: SpecViewState["filters"];
  search?: string;
  revealed?: ReadonlySet<string>;
  /** Inbound backlinks, where the host computes them (SPECV-19). */
  citations?: CitationModel;
  itemIndex: Map<string, ItemLocation>;
  copiedId?: string;
  copyFailedId?: string;
  flashId?: string;
  notFoundKey?: string;
  onToggleItem: (id: string) => void;
  /** Copy an item ID, where the host offers it; without it the chip
   * is a plain chip. */
  onCopy?: (text: string, said?: string) => void;
  onJump: (linkKey: string, targetId: string, originId: string) => void;
  onBodyLinkClick?: (itemId: string, event: ReactMouseEvent) => void;
  /** Raise the preview for an inline citation, where the host renders
   * the body's links live (spec-view-61). */
  onBodyLinkPreview?: (
    itemId: string,
    event: ReactMouseEvent | ReactFocusEvent,
    immediate: boolean,
  ) => void;
  /** The card a citation entry raises, where the host holds one
   * (spec-view-61); without it an entry only jumps. */
  preview?: CitationAnchors;
  /** Open an item's file in the editor (spec-view-48); absent where
   * the host wires no write or the tree marks the file placed
   * (spec-view-3). */
  onEditItem?: (item: SpecItemInfo) => void;
  /** The last failed open, keyed by the control that asked. */
  editFailure?: { anchor: string; message: string } | null;
  /** Open an item onto its citation block, where the host offers the
   * summary card (spec-view-60); without it the summary is a hint. */
  onOpenCitations?: (id: string) => void;
  /** The tree's guards, where the host reads them (spec-view-68);
   * without them no row carries a chip or a guard row. */
  guards?: GuardIndex;
  /** The `Guarded only` lens, for the "shown despite filter" mark
   * (spec-view-72). */
  guardedOnly?: boolean;
  /** Open a guard's file in the reader, focus returning to the link
   * with the DOM id given (spec-view-71), or a spec file at the line
   * given; without it file names are plain text. */
  onOpenGuardFile?: OpenGuardFile;
  /** What guard commands and requests need of the host; without it a
   * row offers no request. */
  guardHost?: GuardHost;
  /** Whether a guard can be drafted for this file's rules: a placed
   * spec is changed where it comes from (spec-view-83). */
  draftable?: boolean;
}) {
  if (items.length === 0) return null;
  const query = search ?? "";
  const guardedOf = (id: string) =>
    guards ? guards.asRule.has(id) || guards.asItem.has(id) : false;
  const rows: ReactNode[] = [];
  let previousSection: string | undefined;
  let previousTopic: string | undefined;
  // A section heads its items by its group's name and count, a
  // section outside the package grammar by its own words; a topic is
  // the author's own sub-heading beneath it (spec-view-2).
  const sectionCounts = new Map<string, number>();
  for (const item of items) {
    if (item.section) {
      sectionCounts.set(item.section, (sectionCounts.get(item.section) ?? 0) + 1);
    }
  }
  for (const item of items) {
    if (item.section && item.section !== previousSection) {
      const group = sectionGroup(item.section);
      rows.push(
        <li
          key={`section-${item.id}`}
          data-testid={`section-${item.id}`}
          className={`mt-2 text-xs font-semibold ${
            group ? GROUP_TEXT[group] : "text-neutral-500"
          }`}
        >
          {group ? GROUP_NAME[group]() : item.section}
          <span className="font-normal text-neutral-500">
            {" · "}
            {sectionCounts.get(item.section)}
          </span>
        </li>,
      );
      previousTopic = undefined;
    }
    previousSection = item.section || previousSection;
    if (item.topic && item.topic !== previousTopic) {
      rows.push(
        <li
          key={`topic-${item.id}`}
          data-testid={`topic-${item.id}`}
          className="ml-1 mt-1.5 text-sm font-medium text-neutral-700 dark:text-neutral-300"
        >
          {item.topic}
        </li>,
      );
    }
    previousTopic = item.topic;
    rows.push(
      <ItemRow
        key={item.id}
        item={item}
        idPrefix={idPrefix}
        expanded={expandedItems.has(item.id)}
        despiteFilter={
          filters !== undefined &&
          (revealed?.has(item.id) ?? false) &&
          !itemShown(item, { filters, search: query, guardedOnly }, guardedOf)
        }
        inbound={citations?.inbound.get(item.id) ?? []}
        itemIndex={itemIndex}
        copied={copiedId === item.id}
        copyFailed={copyFailedId === item.id}
        flashed={flashId === item.id}
        notFoundKey={notFoundKey}
        onToggle={() => onToggleItem(item.id)}
        onCopy={onCopy ? () => onCopy(item.id) : undefined}
        onJump={onJump}
        onBodyLinkClick={onBodyLinkClick}
        onBodyLinkPreview={onBodyLinkPreview}
        preview={preview}
        onEdit={onEditItem ? () => onEditItem(item) : undefined}
        editFailure={
          editFailure?.anchor === `item:${item.id}`
            ? editFailure.message
            : undefined
        }
        onOpenCitations={
          onOpenCitations ? () => onOpenCitations(item.id) : undefined
        }
        guards={guards}
        guardHost={guardHost}
        draftable={draftable}
        copiedText={copiedId}
        copyFailedText={copyFailedId}
        onCopyText={onCopy}
        onOpenGuardFile={onOpenGuardFile}
      />,
    );
  }
  return <ul className="flex flex-col">{rows}</ul>;
}

function ItemRow({
  item,
  idPrefix,
  expanded,
  despiteFilter,
  inbound,
  itemIndex,
  copied,
  copyFailed,
  flashed,
  notFoundKey,
  onToggle,
  onCopy,
  onJump,
  onBodyLinkClick,
  onBodyLinkPreview,
  preview,
  onEdit,
  editFailure,
  onOpenCitations,
  guards,
  copiedText,
  copyFailedText,
  onCopyText,
  onOpenGuardFile,
  guardHost,
  draftable,
}: {
  item: SpecItemInfo;
  idPrefix?: string;
  expanded: boolean;
  despiteFilter: boolean;
  /** Citing item IDs in encounter order (SPECV-19 backlinks). */
  inbound: string[];
  itemIndex: Map<string, ItemLocation>;
  copied: boolean;
  copyFailed: boolean;
  flashed: boolean;
  notFoundKey?: string;
  onToggle: () => void;
  /** Copy this item's ID; absent where the host offers no clipboard. */
  onCopy?: () => void;
  onJump: (linkKey: string, targetId: string, originId: string) => void;
  onBodyLinkClick?: (itemId: string, event: ReactMouseEvent) => void;
  onBodyLinkPreview?: (
    itemId: string,
    event: ReactMouseEvent | ReactFocusEvent,
    immediate: boolean,
  ) => void;
  preview?: CitationAnchors;
  /** Open the item's file in the editor with the caret on its heading
   * (spec-view-48); absent where the host wires no write. */
  onEdit?: () => void;
  /** Why the last Edit from this row could not open (DR-010 §5). */
  editFailure?: string;
  /** Expand onto the citation block (spec-view-60). */
  onOpenCitations?: () => void;
  guards?: GuardIndex;
  /** The text the host last copied or failed to copy, for the guard
   * block's command (spec-view-70). */
  copiedText?: string;
  copyFailedText?: string;
  onCopyText?: (text: string, said?: string) => void;
  onOpenGuardFile?: OpenGuardFile;
  guardHost?: GuardHost;
  draftable?: boolean;
}) {
  const group = item.group;
  // The guards naming this item as their rule, and the guard whose
  // guard item it is (spec-view-68).
  const ruleGuards = guards?.asRule.get(item.id) ?? [];
  const ownGuard = guards?.asItem.get(item.id);
  const naming = ownGuard ? [...ruleGuards, ownGuard] : ruleGuards;
  // The guards whose approval an edit of this item would undo, apart
  // from which guard protects it; a guard item's own guard says so in
  // its block (spec-view-85).
  const recording = (guards?.recording.get(item.id) ?? []).filter(
    (guard) => guard !== ownGuard,
  );
  const hasGuardRows = naming.length > 0 || recording.length > 0;
  const clipboard: Clipboard = {
    copied: copiedText,
    copyFailed: copyFailedText,
    onCopy: onCopyText,
  };
  // A behavior item no guard protects can be a guard's rule; one under
  // an unexpected section is external at a guess only (spec-view-83).
  const unguardedRule =
    draftable === true &&
    guardHost !== undefined &&
    naming.length === 0 &&
    item.group !== "test" &&
    sectionGroup(item.section) !== undefined;
  // The row keeps a muted citation summary, collapsed or expanded
  // (spec-view-3) — complete in both directions, unlike the cross-file
  // file rollup — and where the host holds the card it is the
  // summary card's control (spec-view-60).
  const hint = citationSummary(item.cites.length, inbound.length);
  const summaryLinkKey = summaryKey(item.id);

  // Citation entries color by the TARGET's group and raise the card at
  // hand instead of the browser's slow native tooltip (spec-view-61);
  // a dead target keeps the neutral link style. The
  // padding/negative-margin pair grows the hit target past 24px
  // without changing the row's visual density (DR-010 §7).
  const citation = (target: string) => {
    const linkKey = `${item.id}:${target}`;
    const targetGroup = groupOf(itemIndex, target);
    return (
      <span key={target} className="inline-flex items-center gap-1">
        <button
          type="button"
          data-testid={`link-${item.id}-${target}`}
          onClick={() => onJump(linkKey, target, item.id)}
          onMouseEnter={
            preview && ((event) => preview.hover(event.currentTarget, target, linkKey))
          }
          onMouseLeave={preview?.close}
          onFocus={
            preview && ((event) => preview.focus(event.currentTarget, target, linkKey))
          }
          onBlur={preview?.close}
          className={`-mx-1 -my-1 rounded px-1 py-1 font-mono text-xs hover:underline ${
            targetGroup ? GROUP_TEXT[targetGroup] : LINK_CLASS
          }`}
        >
          {target}
        </button>
        {notFoundKey === linkKey ? (
          <span className="text-xs text-neutral-500">
            {i18n._({ id: "not found", comment: "the cited item is not in this tree" })}
          </span>
        ) : targetGroup === undefined && itemIndex.size > 0 ? (
          // A citation the tree cannot resolve says so where it
          // stands (spec-view-19).
          <span
            data-testid={`unresolved-${item.id}-${target}`}
            className="text-xs text-neutral-500"
          >
            {i18n._({ id: "unresolved", comment: "this citation names an item absent from the tree" })}
          </span>
        ) : null}
      </span>
    );
  };

  const jumpToPartner = (target: string) => onJump(`${item.id}:guard:${target}`, target, item.id);

  // An in-view link to an item from a guard row, in the item's group
  // colour, or its ID as plain text where the tree lacks it
  // (spec-view-69, spec-view-70).
  const itemLink = (target: string, key: string, slot: string) => {
    const targetGroup = groupOf(itemIndex, target);
    if (!targetGroup) {
      return (
        <span key={key} className="font-mono text-xs text-neutral-500">
          {target}
        </span>
      );
    }
    return (
      <button
        key={key}
        type="button"
        data-testid={`guard-link-${item.id}-${slot}-${target}`}
        onClick={() => jumpToPartner(target)}
        className={`-mx-1 -my-1 rounded px-1 py-1 font-mono text-xs hover:underline ${GROUP_TEXT[targetGroup]}`}
      >
        {target}
      </button>
    );
  };

  // A link to a guard's file, opening its reader (spec-view-71).
  const fileLink = (path: string, label: string, slot: string) =>
    onOpenGuardFile ? (
      <button
        key={path}
        id={guardFileDomId(item.id, slot, path, idPrefix)}
        type="button"
        data-testid={`guard-file-${item.id}-${slot}-${path}`}
        onClick={() => onOpenGuardFile(path, guardFileDomId(item.id, slot, path, idPrefix))}
        className={`-mx-1 -my-1 rounded px-1 py-1 text-left font-mono text-xs [overflow-wrap:anywhere] ${LINK_CLASS}`}
      >
        {label}
      </button>
    ) : (
      <span key={path} className="font-mono text-xs">
        {label}
      </span>
    );

  const chipClass = `min-w-0 max-w-40 truncate rounded px-1.5 py-0.5 font-mono text-xs font-semibold ${GROUP_CHIP[group]}`;

  return (
    <li
      id={itemDomId(item.id, idPrefix)}
      data-testid={`item-${item.id}`}
      // Jump landings move focus here (DR-010 §6).
      tabIndex={-1}
      className={`rounded ${
        flashed ? "ring-2 ring-brand-400 dark:ring-brand-500" : ""
      }`}
    >
      {/* The row wraps before anything leaves it (DR-041's ladder):
          the first line owns the slack, and the row's action drops to
          a line of its own where the ID chip leaves it no room. */}
      <div className="group/item relative flex flex-wrap items-center gap-2 py-0.5">
        {onCopy ? (
          <button
            type="button"
            aria-label={i18n._("Copy {id}", { id: item.id })}
            title={i18n._("Copy {id}", { id: item.id })}
            onClick={onCopy}
            className={`cursor-pointer hover:ring-1 hover:ring-neutral-400 dark:hover:ring-neutral-500 ${chipClass}`}
          >
            {item.id}
          </button>
        ) : (
          <span className={chipClass}>{item.id}</span>
        )}
        {copied ? (
          <span
            data-testid={`copied-${item.id}`}
            className="shrink-0 text-xs text-neutral-500 dark:text-neutral-400"
          >
            {i18n._({ id: "copied", comment: "the item's ID went to the clipboard" })}
          </span>
        ) : null}
        {copyFailed ? (
          <span className="shrink-0 text-xs text-red-600 dark:text-red-400">
            {i18n._({ id: "copy failed", comment: "the item's ID could not be copied" })}
          </span>
        ) : null}
        <button
          type="button"
          data-testid={`item-toggle-${item.id}`}
          aria-expanded={expanded}
          aria-label={`${item.id}: ${item.firstLine}`}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 rounded text-left text-sm hover:bg-neutral-50 dark:hover:bg-neutral-900"
        >
          <span className="truncate" title={item.firstLine}>
            {item.firstLine}
          </span>
          {hint && !(onOpenCitations && preview) ? (
            // An at-a-glance extra (spec-view-55): the expanded row's
            // citation rows carry the counts, so it hides first.
            <span className="hidden shrink-0 text-xs text-neutral-500 @md:inline">
              {hint}
            </span>
          ) : null}
        </button>
        {naming.length > 0 ? (
          <GuardChip
            id={item.id}
            guards={naming}
            isRule={ruleGuards.length > 0}
            itemIndex={itemIndex}
            onJump={jumpToPartner}
          />
        ) : null}
        {hint && onOpenCitations && preview ? (
          // Its own control, so it can raise the summary card and open
          // the citation block; an at-a-glance extra that hides first
          // in a narrow row (spec-view-55, spec-view-60).
          <button
            type="button"
            data-testid={`cite-summary-${item.id}`}
            onClick={() => {
              preview.close();
              onOpenCitations();
            }}
            onMouseEnter={(event) =>
              preview.hover(event.currentTarget, summaryLinkKey, summaryLinkKey)
            }
            onMouseLeave={preview.close}
            onFocus={(event) =>
              preview.focus(event.currentTarget, summaryLinkKey, summaryLinkKey)
            }
            onBlur={preview.close}
            className="-my-1 hidden shrink-0 rounded px-1 py-1 text-xs text-neutral-500 hover:text-neutral-700 hover:underline @md:inline dark:hover:text-neutral-300"
          >
            {hint}
          </button>
        ) : null}
        {despiteFilter ? (
          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            {i18n._("shown despite filter")}
          </span>
        ) : null}
        {/* The row's own action, at its end: the row's hover or a
            focus within it reveals the control, and the keyboard
            always reaches it (spec-view-3, DR-010 §6). */}
        {onEdit ? (
          <button
            type="button"
            data-testid={`item-edit-${item.id}`}
            aria-label={i18n._("Edit {id} in its file", { id: item.id })}
            onClick={onEdit}
            className={`ml-auto shrink-0 rounded px-1 text-xs opacity-0 focus:opacity-100 group-hover/item:opacity-100 group-focus-within/item:opacity-100 ${LINK_CLASS}`}
          >
            {i18n._({ id: "Edit", comment: "open this file in the editor" })}
          </button>
        ) : null}
        {editFailure ? (
          <span
            role="alert"
            title={editFailure}
            className="max-w-40 shrink truncate text-xs text-red-600 dark:text-red-400"
          >
            {editFailure}
          </span>
        ) : null}
      </div>
      {expanded ? (
        <div className="mb-1 ml-2 flex flex-col gap-1 border-l border-neutral-200 pl-3 dark:border-neutral-800">
          {/* The rendered body's citations are the markdown's own
              anchors: the row delegates their hover and focus to the
              same card the citation rows raise (spec-view-61). */}
          <div
            className="relative overflow-x-auto"
            onClick={
              onBodyLinkClick
                ? (event) => onBodyLinkClick(item.id, event)
                : undefined
            }
            onMouseOver={
              onBodyLinkPreview &&
              ((event) => onBodyLinkPreview(item.id, event, false))
            }
            onMouseOut={onBodyLinkPreview && preview?.close}
            onFocus={
              onBodyLinkPreview &&
              ((event) => onBodyLinkPreview(item.id, event, true))
            }
            onBlur={onBodyLinkPreview && preview?.close}
          >
            <Markdown text={item.text} hideComments />
          </div>
          {notFoundKey?.startsWith(`body:${item.id}:`) ? (
            <div className="flex items-center gap-1 text-xs">
              <span className="font-mono text-neutral-500">
                {notFoundKey.slice(`body:${item.id}:`.length)}
              </span>
              <span className="text-xs text-neutral-500">
                {i18n._({ id: "not found", comment: "the cited item is not in this tree" })}
              </span>
            </div>
          ) : null}
          {/* One citations block: the outbound row and the backlink
              row read down a single label column, their entries
              wrapping in the slack beside it (spec-view-19). */}
          {item.cites.length > 0 || inbound.length > 0 || hasGuardRows ? (
            <div
              id={citationsDomId(item.id, idPrefix)}
              data-testid={`citations-${item.id}`}
              // The summary hands focus here (spec-view-60).
              tabIndex={-1}
              aria-label={i18n._("Citations of {id}", { id: item.id })}
              className="flex flex-col gap-1 rounded text-xs outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
            >
              {item.cites.length > 0 ? (
                <div
                  data-testid={`cites-${item.id}`}
                  className="flex items-start gap-2"
                >
                  <span className="w-20 shrink-0 text-neutral-500">
                    {i18n._({ id: "cites", comment: "row label over the items this one cites" })}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                    {item.cites.map(citation)}
                  </span>
                </div>
              ) : null}
              {inbound.length > 0 ? (
                // Every backlink listed, never behind a toggle
                // (spec-view-19).
                <div
                  data-testid={`inbound-${item.id}`}
                  className="flex items-start gap-2"
                >
                  <span className="w-20 shrink-0 text-neutral-500">
                    {i18n._({
                      id: "cited by {in}",
                      values: { in: inbound.length },
                      comment: "how many items cite this one",
                    })}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                    {inbound.map(citation)}
                  </span>
                </div>
              ) : null}
              {hasGuardRows ? (
                // The guard relationship is its own rows beside the
                // citations, in the same label column (spec-view-69).
                <div
                  data-testid={`guard-rows-${item.id}`}
                  className="flex flex-col gap-1"
                >
                  {ruleGuards.length > 0 ? (
                    <div
                      data-testid={`guarded-by-${item.id}`}
                      className="flex items-start gap-2"
                    >
                      <span className="w-20 shrink-0 text-neutral-500">
                        {i18n._({ id: "guarded by", comment: "row label over the guards checking this rule" })}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        {ruleGuards.map((guard) => (
                          <GuardEntry
                            key={guard.name}
                            guard={guard}
                            link={itemLink(guardItemId(guard), guard.name, "guarded-by")}
                          />
                        ))}
                      </span>
                    </div>
                  ) : null}
                  {ownGuard ? (
                    <div
                      data-testid={`guards-row-${item.id}`}
                      className="flex items-start gap-2"
                    >
                      <span className="w-20 shrink-0 text-neutral-500">
                        {i18n._({ id: "guards", comment: "row label over the rule this guard item checks" })}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                        {ownGuard.rule ? (
                          itemLink(ownGuard.rule.id, ownGuard.rule.id, "guards")
                        ) : (
                          <span className="text-neutral-500">
                            {i18n._({ id: "no rule read", comment: "a guard whose rule could not be read" })}
                          </span>
                        )}
                      </span>
                    </div>
                  ) : null}
                  {recording.length > 0 ? (
                    <div
                      data-testid={`guard-approvals-${item.id}`}
                      className="flex items-start gap-2"
                    >
                      <span className="w-20 shrink-0 text-neutral-500">
                        {i18n._({ id: "approval of", comment: "row label over the guards whose approval records this item" })}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                        {recording.map((guard) => itemLink(guardItemId(guard), guard.name, "approval-of"))}
                        <span className="text-neutral-500">
                          {i18n._({ id: "records this item: an edit here needs a new approval", comment: "follows the IDs of the guards whose approval records the item being read" })}
                        </span>
                      </span>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
          {unguardedRule ? (
            <GuardRequests
              title={i18n._({ id: "Guard this rule", comment: "quiet control on a behavior item no guard checks: shows requests to copy to an agent" })}
              requests={[
                draftRequest(item.id, `specs/${itemIndex.get(item.id)?.sourcePath ?? ""}`),
                suggestRequest(guardHost.project),
              ]}
              testId={`guard-start-${item.id}`}
              clipboard={clipboard}
            />
          ) : null}
          {ownGuard ? (
            <GuardBlock
              guard={ownGuard}
              itemId={item.id}
              itemText={(id) => itemIndex.get(id)?.item.text}
              itemLink={itemLink}
              fileLink={fileLink}
              sourceLink={(source) =>
                onOpenGuardFile ? (
                  <SourceLink from={item.id} source={source} onOpen={onOpenGuardFile} idPrefix={idPrefix} />
                ) : null
              }
              host={guardHost}
              clipboard={clipboard}
            />
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** All guards contribute to the standing. Only partners in the full
 * tree contribute to the action (spec-view-68, spec-view-86). */
function GuardChip({
  id,
  guards,
  isRule,
  itemIndex,
  onJump,
}: {
  id: string;
  guards: SpecGuardInfo[];
  isRule: boolean;
  itemIndex: Map<string, ItemLocation>;
  onJump: (target: string) => void;
}) {
  const standing = worstStanding(guards);
  if (!standing) return null;
  const own = guards[0];
  const description = isRule
    ? i18n._({
        id: "Guarded by {guards}",
        values: {
          guards: guards.map(guardNamed).join(i18n._({ id: ", ", comment: "list separator" })),
        },
        comment: "a rule's guard chip: each guard naming it, with its standing",
      })
    : own.rule
      ? i18n._({
          id: "Guard of {rule} — {standing}",
          values: { rule: own.rule.id, standing: standingWithCheck(own) },
          comment: "a guard item's chip: the rule it guards, then its standing",
        })
      : i18n._({
          id: "Guard, no rule read — {standing}",
          values: { standing: standingWithCheck(own) },
          comment: "a guard item's chip where the guard names no rule that could be read",
        });
  const partners = guards.flatMap((guard) => {
    const target = isRule ? guardItemId(guard) : guard.rule?.id;
    return target && itemIndex.has(target) ? [{ target, guard }] : [];
  });
  const name = partners.length === 0
    ? description
    : partners.length === 1
      ? i18n._("{description}. Go to {id}", { description, id: partners[0].target })
      : i18n._("{description}. Choose a guard", { description });
  const chip = {
    "data-testid": `guard-chip-${id}`,
    "data-standing": standing,
    "aria-label": name,
    title: name,
    className: `-my-0.5 flex min-h-6 min-w-6 shrink-0 items-center justify-center gap-1 rounded border px-1 py-0.5 text-xs font-medium ${GUARD_TONE[standing]} ${GUARD_CHIP_BORDER[standing]}`,
  };
  const mark = (
    <>
      <Icon name="shield" className={`h-3.5 w-3.5 shrink-0 ${isRule ? "" : "fill-current"}`} />
      <span data-testid={`guard-chip-word-${id}`} className="hidden @md:inline">
        {chipWord(standing, isRule)}
      </span>
    </>
  );
  if (partners.length === 0) return <span {...chip} role="img">{mark}</span>;
  if (partners.length === 1) {
    return <button {...chip} type="button" onClick={() => onJump(partners[0].target)}>{mark}</button>;
  }
  return (
    <MenuButton
      {...chip}
      menuWidth="w-64 max-w-full"
      entries={partners.map(({ target, guard }) => ({
        testId: `guard-choice-${id}-${target}`,
        label: target,
        hint: standingWithCheck(guard),
        name: guardNamed(guard),
        onSelect: () => onJump(target),
      }))}
    >
      {mark}
    </MenuButton>
  );
}

/** One guard in a rule's `guarded by` row: its link, its standing, its
 * check and its counts of cases (spec-view-69). */
function GuardEntry({ guard, link }: { guard: SpecGuardInfo; link: ReactNode }) {
  const standing = guardStanding(guard);
  const check = guardCheck(guard);
  const permitted = guard.cases.filter((entry) => entry.kind === "permitted").length;
  const forbidden = guard.cases.length - permitted;
  return (
    <span
      data-testid={`guard-entry-${guard.name}`}
      className="flex flex-wrap items-center gap-x-2"
    >
      {link}
      <span className={GUARD_TONE[standing]}>{STANDING_PHRASE[standing]()}</span>
      {check !== null ? (
        <span data-testid={`guard-entry-check-${guard.name}`} data-check={check} className={CHECK_TONE_CLASS[check]}>
          {CHECK_PHRASE[check]()}
        </span>
      ) : null}
      {guard.cases.length > 0 ? (
        <span className="text-neutral-500">
          {i18n._({
            id: "{permitted} permitted · {forbidden} forbidden",
            values: { permitted, forbidden },
            comment: "a guard's counts of permitted and forbidden cases",
          })}
        </span>
      ) : null}
    </span>
  );
}

/** A labeled row of the guard block, in the citation block's label
 * column (spec-view-70). */
function GuardRow({
  testId,
  label,
  children,
}: {
  testId: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div data-testid={testId} className="flex items-start gap-2">
      <span className="w-20 shrink-0 text-neutral-500">{label}</span>
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        {children}
      </span>
    </div>
  );
}

/** A command as code with a control that copies it and acknowledges
 * in words (spec-view-70). */
function CommandCopy({
  command,
  testId,
  copyTestId,
  clipboard,
}: {
  command: string;
  testId: string;
  copyTestId: string;
  clipboard: Clipboard;
}) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
      <code data-testid={testId} className="whitespace-nowrap font-mono">
        {command}
      </code>
      <CopyControl
        text={command}
        label={i18n._("Copy command {command}", { command })}
        testId={copyTestId}
        clipboard={clipboard}
      />
    </span>
  );
}

/** One disclosure of the guard block: its caret and its words, closed
 * at first (spec-view-70). */
function Disclosure({
  testId,
  label,
  open,
  onToggle,
  children,
}: {
  testId: string;
  label?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-expanded={open}
      aria-label={label}
      onClick={onToggle}
      className="flex items-start gap-1 self-start rounded text-left hover:bg-neutral-50 dark:hover:bg-neutral-900"
    >
      <Icon
        name="caretDown"
        className={`mt-0.5 h-3 w-3 shrink-0 text-neutral-500 transition-transform ${open ? "" : "-rotate-90"}`}
      />
      {children}
    </button>
  );
}

/** The file of a binding's folder that says what its tests exercise and
 * miss. */
const REVIEW_NOTE = "review.md";

const ROLE_WORD: Record<CoveredItem["role"], () => string> = {
  guard: () => i18n._({ id: "guard item", comment: "an item a guard's approval covers: the test item that is the guard" }),
  rule: () => i18n._({ id: "rule", comment: "an item a guard's approval covers: the behavior item the guard checks" }),
  cited: () => i18n._({ id: "cited", comment: "an item a guard's approval covers: one its guard item or rule cites" }),
  gone: () => "",
};

const CHANGE_WORD: Record<NonNullable<CoveredItem["change"]>, () => string> = {
  changed: () => i18n._({ id: "changed", comment: "an input of a guard changed since its approval" }),
  added: () => i18n._({ id: "added", comment: "an input of a guard was added since its approval" }),
  gone: () => i18n._({ id: "gone", comment: "an input of a guard is gone since its approval" }),
};

/** The guard's own block under its guard item (spec-view-70): how it
 * stands, what its approval covers, its cases with their steps and its
 * review note, then the commands to run in a terminal, its other files
 * and the requests for an agent; it runs and edits nothing (DR-273). */
function GuardBlock({
  guard,
  itemId,
  itemText,
  itemLink,
  fileLink,
  sourceLink,
  host,
  clipboard,
}: {
  guard: SpecGuardInfo;
  itemId: string;
  /** An item's text as the outline reads it; none for one it lacks. */
  itemText: (id: string) => string | undefined;
  itemLink: (target: string, key: string, slot: string) => ReactNode;
  fileLink: (path: string, label: string, slot: string) => ReactNode;
  sourceLink: (source: SpecGuardItemRef) => ReactNode;
  host?: GuardHost;
  clipboard: Clipboard;
}) {
  // The open disclosures: a case by its place, an item by its ID.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const toggle = (key: string) =>
    setOpened((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const standing = guardStanding(guard);
  const check = guardCheck(guard);
  const covered = coveredItems(guard);
  const proofs = guard.translations.flatMap((entry) =>
    entry.proof ? [entry.proof] : [],
  );
  const bindingDir = guard.binding?.path;
  // The review note has its own row, so the binding's does not repeat it.
  const reviewNote = guard.binding?.files.includes(REVIEW_NOTE)
    ? `${guard.binding.path}/${REVIEW_NOTE}`
    : undefined;
  return (
    <div
      data-testid={`guard-block-${itemId}`}
      aria-label={i18n._("Guard {id}", { id: guard.name })}
      role="group"
      className="flex flex-col gap-1 text-xs"
    >
      <GuardRow
        testId={`guard-approval-${itemId}`}
        label={i18n._({ id: "approval", comment: "guard block row label: how the guard stands against its approval record" })}
      >
        <span className={`font-medium ${GUARD_TONE[standing]}`}>
          {STANDING_PHRASE[standing]()}
        </span>
        {standing === "broken"
          ? guard.problems.map((problem) => (
              <code
                key={problem}
                data-testid={`guard-problem-${itemId}`}
                className="whitespace-pre-wrap break-words font-mono text-red-700 dark:text-red-300"
              >
                {problem}
              </code>
            ))
          : null}
      </GuardRow>
      {check !== null ? (
        // What the committed check record holds of the guard as it
        // stands, directly after its approval (spec-view-70,
        // spec-view-79); the view runs no check.
        <GuardRow
          testId={`guard-check-${itemId}`}
          label={i18n._({ id: "check record", comment: "guard block row label: what the guard's committed check record holds of it as it stands" })}
        >
          <span
            data-testid={`guard-check-phrase-${itemId}`}
            data-check={check}
            className={`font-medium ${CHECK_TONE_CLASS[check]}`}
          >
            {CHECK_PHRASE[check]()}
          </span>
          {guard.checked.versions ? (
            <span data-testid={`guard-check-versions-${itemId}`} className="text-neutral-500">
              {i18n._({
                id: "Spex {spex} · TLC {tlc} · proofs {proofs}",
                values: guard.checked.versions,
                comment: "the versions of Spex, the TLC model checker and the proof system that checked the guard's model; keep the product names",
              })}
            </span>
          ) : null}
          {guard.checked.unreadable !== null ? (
            <span data-testid={`guard-check-unreadable-${itemId}`} className="inline-flex min-w-0 flex-wrap items-center gap-1">
              <span className="text-neutral-500">
                {i18n._({ id: "checked.json cannot be read:", comment: "the guard's check record file cannot be read; its cause follows; keep the file name" })}
              </span>
              <code className="whitespace-pre-wrap break-words font-mono">{guard.checked.unreadable}</code>
            </span>
          ) : null}
        </GuardRow>
      ) : null}
      {covered.length > 0 ? (
        <GuardRow
          testId={`guard-covers-${itemId}`}
          label={i18n._({ id: "covers", comment: "guard block row label: the items the guard's approval covers" })}
        >
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-neutral-500">
              {i18n._("An approval records these items' words alone, as their files hold them when it runs. Text opened here is a preview: the outline's reading, which can differ. The source is what the approval records.")}
            </span>
            {covered.map((entry) => {
              const text = entry.role === "gone" ? undefined : itemText(entry.id);
              const key = `item:${entry.id}`;
              const open = text !== undefined && opened.has(key);
              return (
                <span
                  key={entry.id}
                  data-testid={`guard-covered-${itemId}-${entry.id}`}
                  className="flex flex-col"
                >
                  <span className="flex flex-wrap items-center gap-x-2">
                    {text !== undefined ? (
                      <Disclosure
                        testId={`guard-covered-toggle-${itemId}-${entry.id}`}
                        label={`${ROLE_WORD[entry.role]()} ${entry.id}`}
                        open={open}
                        onToggle={() => toggle(key)}
                      >
                        <span className="text-neutral-500">{ROLE_WORD[entry.role]()}</span>
                      </Disclosure>
                    ) : entry.role !== "gone" ? (
                      <span className="ml-4 text-neutral-500">{ROLE_WORD[entry.role]()}</span>
                    ) : (
                      <span className="ml-4" />
                    )}
                    {itemLink(entry.id, entry.id, "covers")}
                    {entry.change ? (
                      <span
                        data-testid={`guard-change-${itemId}-${entry.id}`}
                        className={`font-medium ${GUARD_TONE.changed}`}
                      >
                        {CHANGE_WORD[entry.change]()}
                      </span>
                    ) : null}
                    {entry.source ? sourceLink(entry.source) : null}
                  </span>
                  {open ? (
                    <span
                      data-testid={`guard-covered-text-${itemId}-${entry.id}`}
                      className="ml-4 select-text whitespace-pre-wrap py-0.5 [overflow-wrap:anywhere]"
                    >
                      {text}
                    </span>
                  ) : null}
                </span>
              );
            })}
          </span>
        </GuardRow>
      ) : null}
      {guard.cases.length > 0 ? (
        <GuardRow
          testId={`guard-cases-${itemId}`}
          label={i18n._({ id: "cases", comment: "guard block row label: the guard's permitted and forbidden cases" })}
        >
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            {guard.cases.map((entry, index) => {
              const key = `case:${index}`;
              const open = opened.has(key);
              return (
                <span key={index} className="flex flex-col">
                  <Disclosure
                    testId={`guard-case-${itemId}-${index}`}
                    open={open}
                    onToggle={() => toggle(key)}
                  >
                    {/* The kind and the label flow as one line of text,
                        wrapping together in a narrow pane. */}
                    <span className="min-w-0">
                      <span className="text-neutral-500">
                        {entry.kind === "permitted"
                          ? i18n._({ id: "permitted", comment: "a guard case's kind: the behavior is allowed" })
                          : i18n._({ id: "forbidden", comment: "a guard case's kind: the behavior must not happen" })}
                      </span>{" "}
                      <span>{entry.label}</span>
                    </span>
                  </Disclosure>
                  {open ? (
                    // The case's own words, then the steps read for it.
                    <span className="ml-4 flex flex-col gap-0.5 py-0.5">
                      <span
                        data-testid={`guard-words-${itemId}-${index}`}
                        className="select-text [overflow-wrap:anywhere]"
                      >
                        {entry.words}
                      </span>
                      <span
                        data-testid={`guard-steps-${itemId}-${index}`}
                        className="flex flex-col gap-0.5"
                      >
                        {entry.steps ? (
                          entry.steps.map((step, number) => (
                            <code key={number} className="font-mono">
                              {`${number + 1}. ${guardStepText(step)}`}
                            </code>
                          ))
                        ) : (
                          <span className="text-neutral-500">
                            {i18n._({ id: "no steps read", comment: "a guard case whose steps could not be read" })}
                          </span>
                        )}
                      </span>
                    </span>
                  ) : null}
                </span>
              );
            })}
          </span>
        </GuardRow>
      ) : null}
      {reviewNote ? (
        <GuardRow
          testId={`guard-review-${itemId}`}
          label={i18n._({ id: "review note", comment: "guard block row label: the note beside the binding saying what the tests exercise and miss" })}
        >
          {fileLink(reviewNote, REVIEW_NOTE, "review")}
        </GuardRow>
      ) : null}
      <GuardRow
        testId={`guard-commands-${itemId}`}
        label={i18n._({ id: "commands", comment: "guard block row label: the commands a person copies to a terminal" })}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          {host?.folder ? (
            <span className="text-neutral-500">
              {i18n._({ id: "Run in", comment: "before the folder the commands below are run in" })}{" "}
              <code data-testid={`guard-folder-${itemId}`} className="select-text font-mono text-neutral-800 [overflow-wrap:anywhere] dark:text-neutral-200">
                {host.folder}
              </code>
            </span>
          ) : null}
          {standing === "changed" || standing === "none" ? (
            <span className="flex flex-wrap items-center gap-x-2">
              <CommandCopy
                command={`spex approve ${guard.name}`}
                testId={`guard-command-${itemId}`}
                copyTestId={`guard-copy-${itemId}`}
                clipboard={clipboard}
              />
              <span className="text-neutral-500">
                {i18n._({ id: "writes the approval record at once", comment: "beside the command spex approve" })}
              </span>
            </span>
          ) : null}
          <span className="flex flex-wrap items-center gap-x-2">
            <CommandCopy
              command={`spex verify ${guard.name}`}
              testId={`guard-verify-${itemId}`}
              copyTestId={`guard-verify-copy-${itemId}`}
              clipboard={clipboard}
            />
            <span className="text-neutral-500">
              {i18n._({ id: "may change the check record", comment: "beside the command spex verify" })}
            </span>
          </span>
          <span className="flex flex-wrap items-center gap-x-2">
            <CommandCopy
              command="spex verify"
              testId={`guard-verify-all-${itemId}`}
              copyTestId={`guard-verify-all-copy-${itemId}`}
              clipboard={clipboard}
            />
            <span className="text-neutral-500">
              {i18n._({ id: "every guard of the project", comment: "beside the command spex verify with no guard named" })}
            </span>
          </span>
          <span className="text-neutral-500">
            {i18n._("Review and commit what changed.")}{" "}
            {host ? (
              <button
                type="button"
                data-testid={`guard-refresh-${itemId}`}
                disabled={host.refresh !== "idle"}
                onClick={host.onRefresh}
                className={`disabled:opacity-60 ${LINK_CLASS}`}
              >
                {host.refresh === "reading"
                  ? i18n._({ id: "reading…", comment: "the specs tree is being re-read" })
                  : host.refresh === "done"
                    ? i18n._({ id: "read again", comment: "the specs tree was just re-read on request" })
                    : i18n._("Refresh specs")}
              </button>
            ) : null}
          </span>
        </span>
      </GuardRow>
      {guard.translations.length > 0 ? (
        <GuardRow
          testId={`guard-model-${itemId}`}
          label={i18n._({ id: "model", comment: "guard block row label: the guard's translations into TLA+" })}
        >
          {guard.translations.map((entry) => fileLink(entry.path, fileName(entry.path), "model"))}
        </GuardRow>
      ) : null}
      {proofs.length > 0 ? (
        <GuardRow
          testId={`guard-proofs-${itemId}`}
          label={i18n._({ id: "proofs", comment: "guard block row label: the guard's proof files" })}
        >
          {proofs.map((path) => fileLink(path, fileName(path), "proofs"))}
        </GuardRow>
      ) : null}
      {guard.binding && bindingDir ? (
        <GuardRow
          testId={`guard-binding-${itemId}`}
          label={i18n._({ id: "binding", comment: "guard block row label: the binding through which the code is tested" })}
        >
          <span className="font-mono">{guard.binding.name}</span>
          {guard.binding.files.filter((name) => name !== REVIEW_NOTE).map((name) => fileLink(`${bindingDir}/${name}`, name, "binding"))}
        </GuardRow>
      ) : null}
      {guard.faults.length > 0 ? (
        <GuardRow
          testId={`guard-faults-${itemId}`}
          label={i18n._({ id: "kept faults", comment: "guard block row label: the defects kept as patches the guard must catch" })}
        >
          {guard.faults.map((entry) => fileLink(entry.path, fileName(entry.path), "faults"))}
        </GuardRow>
      ) : null}
      {host ? (
        <GuardRow
          testId={`guard-requests-row-${itemId}`}
          label={i18n._({ id: "requests", comment: "guard block row label: texts a person copies to an agent" })}
        >
          <GuardRequests
            title={i18n._({ id: "Copy a request for an agent", comment: "opens the texts a person can copy to an agent" })}
            requests={[
              explainRequest(guard.name),
              resumeRequest(guard.name),
              suggestRequest(host.project),
            ]}
            testId={`guard-requests-${itemId}`}
            clipboard={clipboard}
          />
        </GuardRow>
      ) : null}
    </div>
  );
}
