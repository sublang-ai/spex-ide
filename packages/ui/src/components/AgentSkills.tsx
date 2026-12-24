// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The skills standing in the agents' folders, as the core reads them
// (core-service-172, DR-274): an adapter's user-level folder closing
// its Settings card (settings-76), and the person's own skills in a
// project's agent folders beneath its packages (playbook-library-135).
// Each is an inventory of folders, never a statement of what a run
// loads, and carries no act.

import { useEffect } from "react";
import type { AdapterName, SkillFolderInfo, SkillInfo } from "@sublang/spex-core/protocol";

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

/** One entry by its name in the folder, whose it is where the list
 * mixes them, and its description or why it was not read: both inert
 * text. */
function SkillRow({ skill, mark }: { skill: SkillInfo; mark?: string }) {
  return (
    <li data-testid={`skill-${skill.entry}`} className="flex min-w-0 flex-col">
      <span className="flex flex-wrap items-center gap-x-2">
        <span className="min-w-0 font-mono text-neutral-700 dark:text-neutral-300">{skill.entry}</span>
        {mark ? <span className="rounded bg-neutral-100 px-1.5 py-0.5 dark:bg-neutral-800">{mark}</span> : null}
      </span>
      {skill.unread !== undefined ? (
        <span className={unreadClass}>{skill.unread}</span>
      ) : skill.description ? (
        <span className="whitespace-pre-line">{skill.description}</span>
      ) : null}
    </li>
  );
}

/** Whose a skill is: the person's, or Spex's with the package that
 * provides it where the core knows one. */
function skillMark(skill: SkillInfo): string {
  if (!skill.placed) return i18n._({ id: "Yours", comment: "marks a skill in an agent's folder that the person put there, not Spex" });
  if (skill.package === undefined) return i18n._({ id: "Placed by Spex", comment: "marks a skill in an agent's folder that Spex put there, where its package is not known" });
  return i18n._({ id: "From {package}", comment: "marks a skill in an agent's folder that Spex put there; {package} is the spec package providing it, such as acme/triage", values: { package: skill.package } });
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
            {folder.skills.map((skill) => <SkillRow key={skill.entry} skill={skill} mark={skillMark(skill)} />)}
          </ul>
        ) : null}
        <p>
          {i18n._({
            id: "These are the skills in this folder. A run may load more, such as the agent's built-in skills and plugins, fewer, or another copy of the same name.",
            comment: "the last line of an agent card's list of the skills in its folder: the list is what the folder holds, not what a run loads",
          })}
        </p>
      </div>
    </details>
  );
}

/** The person's own skills in a project's agent folders, beneath its
 * packages and under no heading of its own; what Spex placed is the
 * package rows' to say (playbook-library-135). */
export function OwnSkills({ projectId }: { projectId: string }) {
  const connected = useAppStore((state) => state.connection === "open");
  const loadSkills = useAppStore((state) => state.loadSkills);
  const read = useAppStore((state) => state.projectSkills[projectId]);
  // Each read or broadcast of the environment's state is a new object:
  // the folders are read again with it.
  const environment = useAppStore((state) => state.environments[projectId]);
  useEffect(() => {
    if (connected) void loadSkills(projectId);
  }, [connected, projectId, environment, loadSkills]);

  if (!read) return null;
  if ("error" in read) return <div role="alert" data-testid="own-skills-error" className={errorClass}>{failureText(read.error)}</div>;
  const folders = read.folders
    .map((folder) => ({ ...folder, skills: folder.skills.filter((skill) => !skill.placed) }))
    .filter((folder) => folder.unread !== undefined || folder.skills.length > 0);
  if (folders.length === 0) return null;
  // The skills listed, those not read among them; a folder not read is
  // none.
  const count = folders.reduce((sum, folder) => sum + folder.skills.length, 0);
  return (
    <details data-testid="own-skills" className={listClass}>
      <summary className="cursor-pointer">
        {i18n._({
          id: "Your own skills ({count})",
          comment: "beneath a project's packages, the closed list of the skills the person, not Spex, put in the project's agent folders",
          values: { count },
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
            id: "These are skills you put in this project's agent folders. Spex did not place them and does not change them.",
            comment: "the last line of the list of the person's own skills beneath a project's packages",
          })}
        </p>
      </div>
    </details>
  );
}
