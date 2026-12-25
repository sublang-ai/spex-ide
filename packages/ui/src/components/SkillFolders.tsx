// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The skills stored in the agents' skill folders (settings-76,
// playbook-library-135, DR-274): one disclosure, over the user's folders
// in Settings and over a project's on its Packages tab. It reads as it
// opens and on Refresh, keeps what it read only while open, and informs:
// nothing waits on it and no skill changes through it.

import { useId, useRef, useState } from "react";
import type { CommandResults, ProjectInfo, SkillFolder, SkillReadCause } from "@sublang/spex-core/protocol";

import { useAppStore } from "../state/store.js";
import { agentName } from "../lib/agent-cards.js";
import { listOf } from "../lib/environments.js";
import { i18n } from "../i18n.js";
import { Icon } from "./Icon.js";

const MUTED = "text-xs text-neutral-500 dark:text-neutral-400";
const WARNING = "text-xs text-amber-800 dark:text-amber-300";

/** Why a folder or an entry was not read. */
function causeText(cause: SkillReadCause): string {
  switch (cause) {
    case "denied":
      return i18n._({ id: "No permission to read it", comment: "why a skill folder, or one entry of it, was not read" });
    case "broken_link":
      return i18n._({ id: "A link that leads nowhere", comment: "why a skill folder, or one entry of it, was not read" });
    case "outside":
      return i18n._({ id: "A link that leads out of the project's folder", comment: "why a project's skill folder, or one entry of it, was not read" });
    case "not_folder":
      return i18n._({ id: "Not a folder", comment: "why a skill folder was not read: a file stands in its place or on the way to it" });
    case "failed":
      return i18n._({ id: "Could not be read", comment: "why a skill folder, or one entry of it, was not read, with no better cause known" });
  }
}

function Folder({ folder }: { folder: SkillFolder }) {
  const { state } = folder;
  return (
    <li data-testid={`skill-folder-${folder.label}`} className="flex min-w-0 flex-col gap-0.5">
      <div className="flex flex-wrap items-baseline gap-x-2 [overflow-wrap:anywhere]">
        <span className="font-mono text-xs" title={folder.path}>{folder.label}</span>
        <span className={MUTED}>{listOf(folder.adapters.map(agentName))}</span>
      </div>
      {state === "absent" ? <span className={MUTED}>{i18n._({ id: "No such folder", comment: "a skill folder that does not exist" })}</span> : null}
      {state === "unread" ? <span className={WARNING}>{causeText(folder.cause)}</span> : null}
      {state === "read" ? (
        <>
          {folder.skills.length > 0 ? (
            <ul className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm [overflow-wrap:anywhere]">
              {folder.skills.map((name) => <li key={name}>{name}</li>)}
            </ul>
          ) : folder.unread.length === 0 && folder.limit === undefined ? (
            <span className={MUTED}>{i18n._({ id: "No skills", comment: "a skill folder that holds no skill" })}</span>
          ) : null}
          {folder.unread.length > 0 ? (
            <div data-testid="skill-entries-unread" className={`${WARNING} [overflow-wrap:anywhere]`}>
              {i18n._({ id: "Not read:", comment: "heads the entries of a skill folder that could not be looked at, each with its cause; whether they are skills is not known" })}
              <ul>
                {folder.unread.map(({ name, cause }) => <li key={name}><span className="font-mono">{name}</span> · {causeText(cause)}</li>)}
              </ul>
            </div>
          ) : null}
          {folder.limit !== undefined ? (
            <span className={WARNING}>
              {i18n._({
                id: "Only the first {limit, number} entries by name were looked at",
                comment: "a skill folder with more entries than Spex looks at; {limit} is how many it looks at",
                values: { limit: folder.limit },
              })}
            </span>
          ) : null}
        </>
      ) : null}
    </li>
  );
}

function Disclosure({ project }: { project?: ProjectInfo }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [read, setRead] = useState<CommandResults["skills.get"] | { error: string }>();
  /** The newest request, or the closing after it: an earlier one's reply
   * is dropped. */
  const latest = useRef(0);
  const bodyId = useId();

  async function refresh(): Promise<void> {
    const request = (latest.current += 1);
    setPending(true);
    let result: typeof read;
    try {
      result = await useAppStore.getClient().command("skills.get", project ? { projectId: project.id } : {});
    } catch (cause) {
      result = { error: (cause as Error).message };
    }
    if (request !== latest.current) return;
    // The project may be paired with another folder than the page lists
    // yet, and what was read there, or shown before it, is not this one's.
    setRead("folders" in result && result.projectPath !== project?.path ? undefined : result);
    setPending(false);
  }

  function toggle(): void {
    setOpen(!open);
    if (!open) {
      void refresh();
      return;
    }
    latest.current += 1;
    setRead(undefined);
    setPending(false);
  }

  return (
    <div data-testid="skill-folders" className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? bodyId : undefined}
        onClick={toggle}
        className={`${MUTED} inline-flex min-h-6 items-center gap-1 self-start rounded hover:text-neutral-700 dark:hover:text-neutral-200`}
      >
        <Icon name={open ? "caretDown" : "caretRight"} className="h-3 w-3 shrink-0" />
        {i18n._({ id: "Skill folders", comment: "opens the list of the skills stored in the agents' skill folders" })}
      </button>
      {open ? (
        <div id={bodyId} aria-busy={pending} className="flex flex-col items-start gap-2 pl-4">
          {read === undefined && pending ? <span role="status" className={MUTED}>{i18n._({ id: "Reading…", comment: "the skill folders are being read" })}</span> : null}
          {read && "error" in read ? <p role="alert" className="text-xs text-red-700 [overflow-wrap:anywhere] dark:text-red-300">{read.error}</p> : null}
          {read && "folders" in read ? (
            <ul className="flex w-full flex-col gap-2">
              {read.folders.map((folder) => <Folder key={folder.path} folder={folder} />)}
            </ul>
          ) : null}
          <p className={MUTED}>{i18n._("Spex reads only these folders. An agent may load skills from elsewhere, skip some of those listed, or use a different copy with the same name.")}</p>
          {project ? null : <p className={MUTED}>{i18n._("A project's skill folders are on its Packages tab.")}</p>}
          <button
            type="button"
            disabled={pending}
            onClick={() => void refresh()}
            className="rounded-md border border-neutral-300 px-2 py-0.5 text-xs hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            {i18n._({ id: "Refresh", comment: "read the skill folders again" })}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** The user's skill folders, or with a project those of its working
 * folder. Another connection, project or paired folder is another
 * disclosure: closed, holding nothing, and out of an earlier reply's
 * reach. */
export function SkillFolders({ project }: { project?: ProjectInfo }) {
  const connection = useAppStore((state) => state.connection);
  return <Disclosure key={JSON.stringify([connection, project?.id, project?.path])} project={project} />;
}
