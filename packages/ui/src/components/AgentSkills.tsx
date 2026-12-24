// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The skills standing in the agents' folders, as the core reads them
// (core-service-172, DR-274): an adapter's user-level folder closing
// its Settings card (settings-76), and the person's own skills in a
// project's agent folders beneath its packages (playbook-library-135).
// Each is an inventory of folders, never a statement of what a run
// loads, and carries no act; whose a skill is stands on its row as far
// as the core established it.

import { useEffect } from "react";
import type { AdapterName, SkillFolderInfo, SkillInfo, SkillStanding } from "@sublang/spex-core/protocol";

import { useAppStore } from "../state/store.js";
import { i18n } from "../i18n.js";
import { Rich } from "./Rich.js";

const listClass = "min-w-0 text-xs text-neutral-500 [overflow-wrap:anywhere] dark:text-neutral-400";
const unreadClass = "text-xs text-amber-800 [overflow-wrap:anywhere] dark:text-amber-300";
const errorClass = "text-xs text-red-700 [overflow-wrap:anywhere] dark:text-red-300";

/** The whole inventory's failed read, in the disclosure's place. */
function failureText(cause: string): string {
  return i18n._({
    id: "Skills not read: {cause}",
    comment: "in place of a list of the skills in an agent's folders: the core refused or failed the read; {cause} is its own words",
    values: { cause },
  });
}

/** A folder the core could not read: its path and the core's words. */
function UnreadFolder({ folder }: { folder: SkillFolderInfo }) {
  return (
    <div data-testid={`skills-unread-${folder.path}`} className={unreadClass}>
      <Rich
        text={i18n._({
          id: "<0>{folder}</0>: {cause}",
          comment: "an agent's skill folder that was not read; {folder} is its path, such as ~/.claude/skills, and {cause} says why, as could not be read: EACCES",
          values: { folder: folder.path, cause: folder.unread },
        })}
        components={[<span className="font-mono" key="folder" />]}
      />
    </div>
  );
}

/** One entry by its name in the folder, the name its file states where
 * that differs, whose it is and its description, with why it was not
 * read or whose it is was not established: all inert text. */
function SkillRow({ skill }: { skill: SkillInfo }) {
  return (
    <li data-testid={`skill-${skill.entry}`} className="flex min-w-0 flex-col">
      <span className="flex flex-wrap items-center gap-x-2">
        <span className="min-w-0 font-mono text-neutral-700 dark:text-neutral-300">{skill.entry}</span>
        {skill.name !== undefined && skill.name !== skill.entry ? (
          <span className="min-w-0">
            {i18n._({ id: "name: {name}", comment: "after a skill's folder name, the name its SKILL.md states where that is another; name is the field's own word", values: { name: skill.name } })}
          </span>
        ) : null}
        <span className="rounded bg-neutral-100 px-1.5 py-0.5 dark:bg-neutral-800">{standingWord(skill.standing)}</span>
      </span>
      {skill.unread !== undefined ? (
        <span className={unreadClass}>{skill.unread}</span>
      ) : skill.description ? (
        <span className="whitespace-pre-line">{skill.description}</span>
      ) : null}
      {skill.unestablished !== undefined ? <span className={unreadClass}>{skill.unestablished}</span> : null}
    </li>
  );
}

function standingWord(standing: SkillStanding): string {
  switch (standing) {
    case "managed":
      return i18n._({ id: "Managed by Spex", comment: "marks a skill in an agent's folder that Spex placed there, and may replace or remove" });
    case "own":
      return i18n._({ id: "Yours", comment: "marks a skill in an agent's folder that is the person's own, not managed by Spex" });
    case "unestablished":
      return i18n._({ id: "Not established", comment: "marks a skill in an agent's folder of which Spex cannot tell whether it manages it or it is the person's own; the cause stands beneath" });
  }
}

/** What either list is, its last line. */
function RunsMayDiffer() {
  return (
    <p>
      {i18n._({
        id: "A run may load more or fewer skills, or a different copy with the same name.",
        comment: "the last line of a list of the skills in an agent's folders: the list is what the folders hold, not what a run loads",
      })}
    </p>
  );
}

/** Read the user-level folders when Settings opens (settings-76). */
export function useUserSkills(): void {
  const connected = useAppStore((state) => state.connection === "open");
  const loadSkills = useAppStore((state) => state.loadSkills);
  useEffect(() => {
    if (connected) void loadSkills();
  }, [connected, loadSkills]);
}

/** The skills in an adapter's user-level folder, closing its card or
 * entry whatever its readiness (settings-76). */
export function AgentSkills({ adapter }: { adapter: AdapterName }) {
  const read = useAppStore((state) => state.userSkills);
  if (!read) return null;
  if ("error" in read) return <div data-testid={`agent-skills-error-${adapter}`} className={errorClass}>{failureText(read.error)}</div>;
  const folder = read.folders.find((entry) => entry.agents.includes(adapter));
  if (!folder) return null;
  if (folder.unread !== undefined) return <UnreadFolder folder={folder} />;
  return (
    <details data-testid={`agent-skills-${adapter}`} className={listClass}>
      <summary className="cursor-pointer">
        {i18n._({
          id: "{count, plural, =0 {No skills in {folder}} one {# skill in {folder}} other {# skills in {folder}}}",
          comment: "an agent card's closed list of the skills in its folder; {folder} is the path, such as ~/.claude/skills",
          values: { count: folder.skills.length, folder: folder.path },
        })}
      </summary>
      <div className="mt-1 flex flex-col gap-1.5">
        {folder.skills.length > 0 ? (
          <ul className="flex flex-col gap-1.5">
            {folder.skills.map((skill) => <SkillRow key={skill.entry} skill={skill} />)}
          </ul>
        ) : null}
        <RunsMayDiffer />
      </div>
    </details>
  );
}

/** The person's own skills in a project's agent folders, and those not
 * established to be, beneath its packages and under no heading of its
 * own; what Spex manages is the package rows' to say
 * (playbook-library-135). */
export function OwnSkills({ projectId }: { projectId: string }) {
  const connected = useAppStore((state) => state.connection === "open");
  const loadSkills = useAppStore((state) => state.loadSkills);
  const read = useAppStore((state) => state.projectSkills[projectId]);
  // Each read or broadcast of the environment's state is a new object:
  // the folders are read again with it.
  const environment = useAppStore((state) => state.environments[projectId]);
  // And with the folder the project is paired with.
  const path = useAppStore((state) => state.projects.find((project) => project.id === projectId)?.path);
  useEffect(() => {
    if (connected) void loadSkills(projectId);
  }, [connected, projectId, path, environment, loadSkills]);

  if (!read) return null;
  if ("error" in read) return <div role="alert" data-testid="own-skills-error" className={errorClass}>{failureText(read.error)}</div>;
  const folders = read.folders
    .map((folder) => ({ ...folder, skills: folder.skills.filter((skill) => skill.standing !== "managed") }))
    .filter((folder) => folder.unread !== undefined || folder.skills.length > 0);
  if (folders.length === 0) return null;
  // Entries not read among them; a folder not read is none.
  const listed = folders.flatMap((folder) => folder.skills);
  const own = listed.filter((skill) => skill.standing === "own").length;
  return (
    <details data-testid="own-skills" className={listClass}>
      <summary className="cursor-pointer">
        {i18n._({
          id: "Your own skills ({count}){others, plural, =0 {} other { · # not established}}",
          comment: "beneath a project's packages, the closed list of the skills in the project's agent folders that are the person's own; {others} counts those listed with them of which Spex cannot tell",
          values: { count: own, others: listed.length - own },
        })}
      </summary>
      <div className="mt-1 flex flex-col gap-2">
        {folders.map((folder) => folder.unread !== undefined ? (
          <UnreadFolder key={folder.path} folder={folder} />
        ) : (
          <div key={folder.path} data-testid={`own-skills-${folder.path}`} className="flex min-w-0 flex-col gap-1">
            <span className="font-mono">{folder.path}</span>
            <ul className="flex flex-col gap-1.5 pl-3">
              {folder.skills.map((skill) => <SkillRow key={skill.entry} skill={skill} />)}
            </ul>
          </div>
        ))}
        <p>
          {i18n._({
            id: "Spex changes only the skills it manages.",
            comment: "beneath a project's packages, near the end of the list of the skills there that are the person's own or of which Spex cannot tell",
          })}
        </p>
        <RunsMayDiffer />
      </div>
    </details>
  );
}
