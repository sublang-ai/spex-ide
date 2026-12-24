// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The Records surface's rows (DR-275): the global records first, then
// every project here, each with its one phrase and its one next act, a
// first sync's branch asked beneath its row; and the projects the
// records repository holds that this computer lacks, each with Open.

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { RecordsState, RepositoryState } from "@sublang/spex-core/protocol";

import { i18n } from "../i18n.js";
import { needsReader, pickDirectoryBridge, rowName, rowPhrase, type RowAct } from "../lib/records.js";
import { useAppStore, type RecordsSyncInput } from "../state/store.js";
import { Icon } from "./Icon.js";
import { MoreMenu, type MenuEntry } from "./MoreMenu.js";
import {
  ALERT_INK,
  ATTACHED_OWNER,
  ATTACHED_PANEL,
  ATTENTION_INK,
  CommandLine,
  FIELD,
  FailureNote,
  PRIMARY,
  SECONDARY,
  failureOf,
  type Failure,
  type Note,
} from "./RecordsControls.js";
import type { RecordsTab } from "./RecordsPanel.js";

interface ListProps {
  records: RecordsState;
  now: number;
  connected: boolean;
  /** The opened row, and what stands beneath it. */
  selected?: string;
  panel?: ReactNode;
  /** Open a row's panel at a tab; its name closes it again. */
  onOpen(key: string, tab: RecordsTab, opener: HTMLElement): void;
  onToggle(key: string, opener: HTMLElement): void;
  onOpenProject(projectId: string): void;
  onNote: Note;
}

export function RecordsProjects(props: ListProps) {
  const { records, connected, onNote } = props;
  // One whose opening stopped has its row above, saying why.
  const elsewhere = records.elsewhere.filter((entry) => !records.repositories.some((repo) => repo.branch === entry.branch));
  return (
    <div data-testid="records-projects" className="flex min-w-0 flex-col gap-4">
      <ul className="flex min-w-0 flex-col gap-1" aria-label={i18n._({ id: "Records on this computer", comment: "accessible name of the list of the global records and every project here" })}>
        {records.repositories.map((repo) => <ProjectRow key={repo.key} {...props} repo={repo} />)}
      </ul>
      {elsewhere.length > 0 ? (
        <section aria-labelledby="records-elsewhere-heading" className="flex min-w-0 flex-col gap-1">
          <h2 id="records-elsewhere-heading" className="px-2 text-sm font-medium">
            {i18n._({ id: "Not on this computer", comment: "heading over the projects the records repository holds that this computer lacks" })}
          </h2>
          <ul data-testid="records-elsewhere" className="flex min-w-0 flex-col gap-1">
            {elsewhere.map((entry) => <ElsewhereRow key={entry.branch} records={records} entry={entry} connected={connected} onNote={onNote} />)}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

const ACT_LABELS: Record<RowAct, () => string> = {
  sync: () => i18n._({ id: "Sync", comment: "tab and control: send and bring back changes" }),
  first: () => i18n._({ id: "Sync…", comment: "a project's first sync: asks for its branch before it starts" }),
  retry: () => i18n._({ id: "Retry", comment: "run the stopped step again" }),
  resolve: () => i18n._({ id: "Resolve", comment: "a row's control: open what waits for the reader's choice" }),
  details: () => i18n._({ id: "Details", comment: "a row's control: open what stopped, stayed behind or waits to be deleted" }),
};

const TONES = {
  idle: "text-neutral-500",
  running: "text-emerald-700 dark:text-emerald-300",
  attention: ATTENTION_INK,
  stopped: ALERT_INK,
};

type Editor = "first" | "folder" | "open";

function ProjectRow({ records, repo, now, connected, selected, panel, onOpen, onToggle, onOpenProject, onNote }: ListProps & { repo: RepositoryState }) {
  const state = useAppStore.getState();
  const projectId = useAppStore((store) => store.projects.find((project) => project.repository.key === repo.key)?.id);
  const [editor, setEditor] = useState<Editor>();
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState<string>();
  const [failure, setFailure] = useState<Failure>();
  const opener = useRef<HTMLElement>(null);
  const nameRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const sync = repo.sync;
  const phase = JSON.stringify(sync);
  useEffect(() => {
    if (accepted !== undefined && accepted !== phase) setAccepted(undefined);
  }, [accepted, phase]);
  useEffect(() => setFailure(undefined), [phase]);

  const name = rowName(repo);
  const syncs = records.repository !== null;
  const status = syncs ? rowPhrase(repo, now) : undefined;
  const running = sync.phase === "running" && !sync.quiet;
  const waiting = busy || accepted === phase;
  const disabled = !connected || running || waiting;
  const opening = (sync.phase === "running" || sync.phase === "stopped") && sync.op === "open";
  const canPair = !repo.own && repo.folder === null && projectId === undefined && !(opening && (sync.phase === "running" || sync.step !== "code"));
  // An unpaired project's next act is its folder; its sync waits in the
  // menu, unless it needs the reader.
  const shown = canPair && (status?.act === "sync" || status?.act === "first") ? undefined : status?.act;
  const isSelected = selected === repo.key;

  const close = () => {
    setEditor(undefined);
    requestAnimationFrame(() => {
      const target = opener.current;
      if (target?.isConnected && !(target instanceof HTMLButtonElement && target.disabled)) target.focus();
      else nameRef.current?.focus();
    });
  };
  /** Run a row's own act; a refusal stands in the row, or is thrown to
   * the editor that asked. */
  const run = async (action: () => Promise<unknown>, waits = true): Promise<void> => {
    setBusy(true);
    setFailure(undefined);
    try {
      await action();
      // An accepted sync keeps its control busy until the state moves.
      if (waits) setAccepted(phase);
    } finally {
      setBusy(false);
    }
  };
  const act = (action: () => Promise<unknown>, waits = true) => void run(action, waits).catch((cause) => setFailure(failureOf(cause)));
  const syncWith = (input: RecordsSyncInput) => act(() => state.recordsSync(repo.key, input));
  const edit = (which: Editor, from: HTMLElement | null) => {
    opener.current = from;
    setFailure(undefined);
    setEditor(which);
  };
  // Records with a branch open: a folder holding the code is paired, and an
  // empty or new one receives it. Records on this computer only are paired.
  const pairing: Editor = syncs && repo.branch !== null ? "open" : "folder";
  const useFolder = async (which: Editor, folder: string): Promise<void> => {
    setBusy(true);
    try {
      if (which === "open") await state.recordsOpen(repo.branch!, folder);
      else await state.rebindProject(repo.key, folder, []);
    } finally {
      setBusy(false);
    }
  };
  const chooseFolder = async (which: Editor, from: HTMLElement) => {
    const pick = pickDirectoryBridge();
    if (!pick) return edit(which, from);
    const folder = await pick();
    if (folder) await useFolder(which, folder).catch((cause) => setFailure(failureOf(cause)));
  };
  const onAct = (which: RowAct, from: HTMLElement) => {
    if (which === "resolve" || which === "details") return onOpen(repo.key, "sync", from);
    if (which === "first") return edit("first", from);
    if (which === "sync") return syncWith({});
    if (opening) return void chooseFolder("open", from);
    const last = state.recordsLastSync(repo.key);
    if (repo.branch === null && !repo.own && !last?.branch) return edit("first", from);
    syncWith(last ?? {});
  };

  const more: MenuEntry[] = [
    ...(syncs && (repo.branch !== null || repo.own) && shown !== "sync" && !needsReader(sync) ? [{
      label: ACT_LABELS.sync(),
      title: i18n._({ id: "Sends what is here and brings back anything new", comment: "title of a row's Sync" }),
      testId: `records-row-sync-${repo.key}`,
      disabled: disabled || repo.mergePending,
      ...(repo.mergePending ? { hint: i18n._({ id: "Finish or abort the merge in your terminal", comment: "a Git merge started in a terminal is pending in a project's records" }) } : {}),
      onSelect: () => syncWith({}),
    }] : []),
    {
      label: i18n._({ id: "Explore records", comment: "a row's menu: browse the files of its records" }),
      testId: `records-row-explore-${repo.key}`,
      onSelect: () => onOpen(repo.key, "explore", menuRef.current!),
    },
    ...(syncs && !repo.own && repo.branch !== null && !opening ? [{
      label: i18n._({ id: "Stop syncing", comment: "keep a project's records on this computer only from now on; both copies stay" }),
      title: i18n._({ id: "Both copies stay; new records stay on this computer", comment: "title of a project's Stop syncing" }),
      testId: `records-row-stop-${repo.key}`,
      disabled,
      onSelect: () => act(() => state.recordsStop(repo.key), false),
    }] : []),
  ];

  return (
    <li className={`min-w-0 rounded px-2 py-1 ${isSelected ? ATTACHED_OWNER : ""}`} data-testid={`records-row-${repo.key}`}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <div className="flex min-w-0 flex-1 basis-16 items-center gap-2">
          <button ref={nameRef} type="button" data-testid={`records-repo-${repo.key}`} aria-expanded={isSelected}
            aria-controls={isSelected ? "records-repository" : undefined} title={name}
            className="h-7 min-w-0 truncate text-left text-sm font-medium hover:underline"
            onClick={(event) => onToggle(repo.key, event.currentTarget)}>{name}</button>
          {sync.phase === "running" && sync.quiet ? (
            <span role="img" data-testid={`records-quiet-${repo.key}`}
              aria-label={i18n._({ id: "Syncing in the background", comment: "the small mark on a row while a quiet sync runs" })}
              title={i18n._({ id: "Syncing in the background", comment: "the small mark on a row while a quiet sync runs" })}
              className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-emerald-500" />
          ) : null}
        </div>
        {shown ? (
          <button type="button" data-testid={`records-row-act-${repo.key}`} data-act={shown} className={`${SECONDARY} h-7`}
            disabled={disabled || (shown === "sync" && repo.mergePending)}
            onClick={(event) => onAct(shown, event.currentTarget)}>
            {waiting
              ? i18n._({ id: "Syncing…", comment: "the Sync control, while the sync it asked for starts" })
              : ACT_LABELS[shown]()}
          </button>
        ) : null}
        {projectId ? (
          <button type="button" data-testid={`records-row-open-${repo.key}`} className={`${SECONDARY} h-7 shrink-0`} disabled={!connected}
            aria-label={i18n._("Open project")} title={i18n._("Open project")} onClick={() => onOpenProject(projectId)}>
            <span className="hidden @md:inline">{i18n._("Open project")}</span>
            <Icon name="open" className="h-3.5 w-3.5 @md:hidden" />
          </button>
        ) : canPair ? (
          <button type="button" data-testid={`records-row-pair-${repo.key}`} className={`${SECONDARY} h-7`} disabled={disabled}
            onClick={(event) => void chooseFolder(pairing, event.currentTarget)}>
            {i18n._({ id: "Choose folder…", comment: "a project whose records are here and whose files are not paired: name the folder" })}
          </button>
        ) : null}
        <MoreMenu of={name} testId={`records-row-more-${repo.key}`} buttonRef={menuRef} disabled={!connected} entries={more} />
      </div>
      {status || repo.code ? (
        <p className="flex min-w-0 flex-wrap gap-x-3 text-xs">
          {status ? <span data-testid={`records-row-state-${repo.key}`} data-tone={status.tone} title={status.title} className={`min-w-0 [overflow-wrap:anywhere] ${TONES[status.tone]}`}>{status.text}</span> : null}
          {repo.code ? <span data-testid={`records-row-code-${repo.key}`} title={repo.code} className="hidden min-w-0 truncate text-neutral-500 @md:block">
              {i18n._({ id: "Code: {where}", values: { where: repo.code }, comment: "a project's row: the Git address its code is at" })}
            </span> : null}
        </p>
      ) : null}
      {opening && sync.phase === "stopped" && sync.command ? <CommandLine command={sync.command} testId={`records-row-command-${repo.key}`} onNote={onNote} /> : null}
      {failure ? <FailureNote failure={failure} testId={`records-row-refused-${repo.key}`} onNote={onNote} /> : null}
      {editor === "first" ? (
        <FirstSync repo={repo} elsewhere={records.elsewhere} connected={connected} onNote={onNote} onCancel={close}
          onSubmit={async (branch) => {
            await run(() => state.recordsSync(repo.key, { branch }));
            close();
          }} />
      ) : null}
      {editor === "folder" || editor === "open" ? (
        <ProjectFolderEditor testId={`records-folder-${repo.key}`} label={folderLabel()}
          submitLabel={editor === "open" ? openLabel() : i18n._({ id: "Use this folder", comment: "confirm the existing folder for this saved work" })}
          busyLabel={openingLabel()} onNote={onNote} onCancel={close}
          onSubmit={async (folder) => {
            await useFolder(editor, folder);
            close();
          }} />
      ) : null}
      {isSelected ? panel : null}
    </li>
  );
}

const folderLabel = (): string => i18n._({ id: "Project folder on this computer", comment: "the local folder containing the project files, separate from saved conversation history" });
const openLabel = (): string => i18n._({ id: "Open", comment: "open a project from the records repository on this computer" });
const openingLabel = (): string => i18n._({ id: "Opening…", comment: "a project's row while it is opened here: its records are downloaded" });

/** A project's first sync (DR-275): the branch it will use, the
 * reader's to change, and — where the repository holds projects this
 * computer lacks — the choice between a new branch and one of those,
 * the one of its own name chosen already. */
function FirstSync({ repo, elsewhere, connected, onSubmit, onCancel, onNote }: {
  repo: RepositoryState;
  elsewhere: RecordsState["elsewhere"];
  connected: boolean;
  onSubmit(branch: { name: string; existing: boolean }): Promise<void>;
  onCancel(): void;
  onNote: Note;
}) {
  const same = elsewhere.find((entry) => entry.branch === repo.suggestedBranch)?.branch;
  const [existing, setExisting] = useState(same !== undefined);
  const [name, setName] = useState(repo.suggestedBranch ?? "");
  const [picked, setPicked] = useState(same ?? "");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Failure>();
  const formRef = useRef<HTMLFormElement>(null);
  const id = `records-first-${repo.key}`;
  useEffect(() => {
    if (!busy) formRef.current?.querySelector<HTMLElement>("input[type=text], select")?.focus();
  }, [busy]);
  // The chosen branch may have left the repository since.
  const pick = elsewhere.some((entry) => entry.branch === picked) ? picked : "";
  const branch = existing ? pick : name.trim();
  const submit = async () => {
    if (busy || !connected || !branch) return;
    setBusy(true);
    setRefusal(undefined);
    try {
      await onSubmit({ name: branch, existing });
    } catch (cause) {
      setRefusal(failureOf(cause));
      setBusy(false);
    }
  };
  const radio = (value: boolean, label: string) => (
    <label className="flex min-h-6 items-center gap-2">
      <input type="radio" name={id} data-testid={value ? "records-branch-existing" : "records-branch-new"} checked={existing === value} disabled={busy}
        onChange={() => { setExisting(value); setRefusal(undefined); }} className="accent-brand-600" />
      {label}
    </label>
  );
  return (
    <form ref={formRef} data-testid={id} aria-label={i18n._({ id: "First sync of {name}", values: { name: rowName(repo) }, comment: "accessible name of the form asking which branch a project's records use" })}
      className={`${ATTACHED_PANEL} flex min-w-0 flex-col gap-2 text-sm`}
      onSubmit={(event) => { event.preventDefault(); void submit(); }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        if (!busy) onCancel();
      }}>
      {elsewhere.length > 0 ? (
        <div role="radiogroup" aria-label={i18n._({ id: "Sync with", comment: "a first sync's choice between a new branch and one the repository already holds" })} className="flex flex-wrap gap-x-4">
          {radio(false, i18n._({ id: "A new branch", comment: "a first sync's choice: make a branch for this project" }))}
          {radio(true, i18n._({ id: "One already there", comment: "a first sync's choice: use a branch the records repository already holds" }))}
        </div>
      ) : null}
      <label className="flex min-w-0 flex-col gap-1">
        <span className="text-xs text-neutral-500">{i18n._({ id: "Branch in the records repository", comment: "field: the Git branch a project's records will use" })}</span>
        {existing ? (
          <select data-testid="records-branch-pick" value={pick} disabled={busy} className={`${FIELD} max-w-full`} onChange={(event) => { setPicked(event.target.value); setRefusal(undefined); }}>
            {pick ? null : <option value="" disabled>{i18n._({ id: "Choose a branch", comment: "a first sync's list of branches before one is chosen" })}</option>}
            {elsewhere.map((entry) => <option key={entry.branch} value={entry.branch}>{entry.branch}</option>)}
          </select>
        ) : (
          <input type="text" data-testid="records-branch-name" value={name} disabled={busy} spellCheck={false} autoComplete="off"
            className={`${FIELD} w-full font-mono text-xs`} onChange={(event) => { setName(event.target.value); setRefusal(undefined); }} />
        )}
      </label>
      {refusal ? <FailureNote failure={refusal} testId="records-first-refused" onNote={onNote} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" data-testid="records-first-sync" className={PRIMARY} disabled={!connected || busy || !branch}>
          {busy ? i18n._({ id: "Syncing…", comment: "the Sync control, while the sync it asked for starts" }) : ACT_LABELS.sync()}
        </button>
        <button type="button" className={SECONDARY} disabled={busy} onClick={onCancel}>
          {i18n._({ id: "Cancel", comment: "leave the editor without changing anything" })}
        </button>
      </div>
    </form>
  );
}

/** A project the records repository holds and this computer lacks. */
function ElsewhereRow({ records, entry, connected, onNote }: {
  records: RecordsState;
  entry: RecordsState["elsewhere"][number];
  connected: boolean;
  onNote: Note;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  const openRef = useRef<HTMLButtonElement>(null);
  // An accepted open keeps its control busy until the state moves.
  useEffect(() => setBusy(false), [records]);
  const open = async (folder: string): Promise<void> => {
    setBusy(true);
    setFailure(undefined);
    try {
      await useAppStore.getState().recordsOpen(entry.branch, folder);
    } catch (cause) {
      setBusy(false);
      throw cause;
    }
  };
  const start = async () => {
    const pick = pickDirectoryBridge();
    if (!pick) return setEditing(true);
    const folder = await pick();
    if (folder) await open(folder).catch((cause) => setFailure(failureOf(cause)));
  };
  const close = () => {
    setEditing(false);
    requestAnimationFrame(() => openRef.current?.focus());
  };
  return (
    <li data-testid={`records-elsewhere-${entry.branch}`} className="min-w-0 rounded px-2 py-1">
      <div className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium" title={entry.branch}>{entry.name}</span>
        <button ref={openRef} type="button" className={`${SECONDARY} h-7`} disabled={!connected || busy} aria-label={i18n._({ id: "Open {name}", values: { name: entry.name }, comment: "accessible name of Open on a project the records repository holds" })} onClick={() => void start()}>
          {busy ? openingLabel() : openLabel()}
        </button>
      </div>
      {failure ? <FailureNote failure={failure} testId={`records-elsewhere-refused-${entry.branch}`} onNote={onNote} /> : null}
      {editing ? (
        <ProjectFolderEditor testId={`records-open-${entry.branch}`} label={folderLabel()} submitLabel={openLabel()} busyLabel={openingLabel()} onNote={onNote} onCancel={close}
          onSubmit={async (folder) => {
            await open(folder);
            close();
          }} />
      ) : null}
    </li>
  );
}

/** The folder a project opens in, typed where no native picker is
 * (space-63). */
function ProjectFolderEditor({
  testId,
  label,
  submitLabel,
  busyLabel,
  onSubmit,
  onCancel,
  onNote,
}: {
  testId: string;
  label: string;
  submitLabel: string;
  busyLabel: string;
  onSubmit(folder: string): Promise<void>;
  onCancel(): void;
  onNote: Note;
}) {
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Failure>();
  const fieldRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!busy) fieldRef.current?.focus();
  }, [busy]);

  const submit = async () => {
    const folder = path.trim();
    if (!folder) {
      setRefusal({ message: i18n._({ id: "Name a folder", comment: "the folder field's refusal of an empty path" }) });
      fieldRef.current?.focus();
      return;
    }
    setBusy(true);
    setRefusal(undefined);
    try {
      await onSubmit(folder);
    } catch (cause) {
      setRefusal(failureOf(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid={testId}
      className={`${ATTACHED_PANEL} flex min-w-0 flex-col gap-2`}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          if (!busy) onCancel();
        }
      }}
    >
      <label className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
        <span className="shrink-0 text-neutral-500">{label}</span>
        <input
          ref={fieldRef}
          data-testid={`${testId}-path`}
          value={path}
          onChange={(event) => setPath(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void submit();
          }}
          spellCheck={false}
          disabled={busy}
          className="min-w-0 flex-1 basis-40 rounded border border-neutral-300 bg-white px-1.5 py-0.5 font-mono text-xs dark:border-neutral-700 dark:bg-neutral-900"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={SECONDARY} disabled={busy} onClick={() => void submit()}>
          {busy ? busyLabel : submitLabel}
        </button>
        <button type="button" className={SECONDARY} disabled={busy} onClick={onCancel}>
          {i18n._({ id: "Cancel", comment: "leave the editor without changing anything" })}
        </button>
      </div>
      {refusal ? <FailureNote failure={refusal} testId={`${testId}-refused`} onNote={onNote} /> : null}
    </div>
  );
}
