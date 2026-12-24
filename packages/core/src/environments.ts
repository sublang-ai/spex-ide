// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Environments in the service (environments-8..17, DR-104, DR-165): one
// per spex repository on this device — the global environment and each
// project's — read from its files: requests, lock, staleness and what
// is installed under its root's `.spex/` — the global records repository, a
// project's working folder, none for a project whose working folder this
// device does not hold — beside the last operation's report. Operations start at
// once and run side by side, each write versioned on the file it writes
// and each install checked against the lock and requests at its swap,
// so one overtaken meanwhile publishes nothing (DR-111); they report
// through `environment.state`. Every install is exported into
// the paired working folder's agent folders and, for the global environment,
// into your agents' home folders, as is a folder once paired, and what
// the last export left out is listed; a session's playbooks are found in
// the project's environment before the global environment. A request by path
// is relative to the paired working folder or the global records
// repository, where it is confined to what that repository syncs
// (environments-2, environments-32, DR-125). A new home's global
// environment requests the default playbooks once, ordinary packages of
// the public registry (DR-271), and a project's at its pairing requests
// nothing (DR-176). An
// environment's explicit registry is independent of its Space. Legacy
// manifests retain their former routing, while independent installations
// use only the selected registry and its registry grant (DR-168).

import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve as resolvePath, sep } from "node:path";

import { fileVersion, isObject, makePrivateDirectory, readVersioned, removeTree, writeVersionedBytes, sha256, VersionConflictError, type FileVersion } from "@sublang/spex/files";
import {
  AGENT_FOLDERS,
  BUILTIN_PACKAGE_NAME,
  ContentStore,
  environmentInstance,
  environmentRegistry,
  setRegistryIn,
  setSpaceIn,
  installRegistryOrder,
  exportEnvironment,
  FormatError,
  gitSource,
  GitSourceError,
  ResolveError,
  isGitRequest,
  install,
  InstallError,
  installedDir,
  installedPackages,
  isGitSource,
  isInsidePath,
  isPackageName,
  isPathRequest,
  isPathSource,
  isRegistryRequest,
  isRegistrySource,
  listReleaseFiles,
  LegacyLockError,
  LegacyRequestsError,
  LockError,
  lockStaleness,
  lockStoreKeys,
  MissingDependencyError,
  moduleLocations,
  ownFolderIssue,
  packageRoot,
  ownPathIssue,
  parseLock,
  parseManifestText,
  parseRequests,
  prepareEnvironment,
  prepareProjectEnvironment,
  publicEntries,
  publishIssues,
  preparePublication,
  PUBLIC_REGISTRY_ORIGIN,
  publicNameConflicts,
  readRelease,
  readSpecPlacements,
  RegistryClient,
  RegistryError,
  removeExports,
  requestCandidate,
  requestIssues,
  requestsDigest,
  RequestsError,
  resolutionVersion,
  resolve,
  serializeLock,
  setRequest,
  StaleLockError,
  unaskedRegistry,
  unpackRelease,
  writeLock,
  type Conflict,
  type CredentialArgs,
  type ExportReport,
  type GitCredential,
  type GitRun,
  type GitSource,
  type Lock,
  type Manifest,
  type ModuleLocation,
  type OwnPathIssue,
  type PublicationFields,
  type RegistryOrg,
  type RegistrySource,
  type RegistrySourceLock,
  type Request,
  type Requests,
  type SpecPlacement,
} from "@sublang/spex/environment";
import { Document, parseDocument, type Scalar } from "yaml";
import { installEngine } from "./compile.js";
import { i18n } from "./i18n.js";
import { CredentialChanged, HostError } from "@sublang/spex/git-host";
import { relayHostError } from "./space-catalog.js";
import { migrateEnvironments, type MigratedRepository } from "./migrate-environment.js";
import { leadsWithin } from "./skills.js";
import { gitEnvironment } from "./storage-git.js";
import { splitKey } from "./home.js";
import { canonicalOrigin } from "@sublang/spex/instance";
import type { PlacedPlaybook, PlaybookModule, PlaybookModules } from "./config.js";
import type { EnvironmentPackage, EnvironmentRequest, EnvironmentRequestSummary, EnvironmentState, PublishedPackage, PublishPreview } from "./protocol.js";
import { CoreError } from "./session.js";
import type { Store } from "./store.js";

/** A session cannot choose its playbooks from the available placements. */
export class EnvironmentLookupError extends CoreError {}

/** An applet an environment installs, as `applet.open` and its
 * serving read it (applets-3, applets-4). */
export interface InstalledApplet {
  /** The spec package it comes from, `<org>/<pkg>`. */
  package: string;
  version: string | null;
  /** Its folder on this device; null where a path source has no path
   * root here. */
  dir: string | null;
  /** Its files stand on this device (environments-14). */
  present: boolean;
}

export interface EnvironmentManagerOptions {
  store: Store;
  /** Your agents' home folders' root for the global environment's exports, or
   * null where none are written (environments-8). */
  userHome: string | null;
  /** This user's home, where each agent's own folder tells whether the
   * device has that agent. */
  deviceHome: string;
  /** Where installed playbook artifacts' engine links point. */
  modulePaths?: string[];
  /** The registry's fetch, for tests. */
  fetch?: typeof fetch;
  /** How long a start waits to replace `sublang/playbooks`
   * (environments-102), for tests; ten seconds by default. */
  replacementWaitMs?: number;
  /** How long until an attempt that reached no registry is repeated
   * (environments-101); 30 seconds by default. A test seam. */
  repeatMs?: number;
  /** The origin of the instance a spex repository is placed at
   * (storage-31): a project's by its key or remote, the global records
   * repository's by its remote, and null for a local-only repository
   * (DR-127). Read only to name it as `space` where the core writes a new
   * environment (environments-11); the environment's
   * instance itself is the `space` its `spex.yaml` names, else the home's
   * default instance (environments-2, DR-165). */
  placedAt: (key: string) => string | null;
  /** The registry grant's access secret and a refusal bound to the
   * pair that supplied it (environments-12, git-host-4). */
  tokenFor: (origin: string) => Promise<{ access: string; refused: () => Promise<void> } | null>;
  /** A registry's name in what the core says of it: the display name
   * its descriptor gave when last read, else its host name, never a
   * Space's — the registry every package phrase and a publish's
   * preview name (environments-10, playbook-library-93, core-service-145,
   * DR-172). */
  instanceName: (origin: string) => string;
  /** The brokered credential for a Git source (environments-13): the
   * one an instance the home is signed in to brokers at whose Git origin
   * the source lies, the environment's own instance — `preferred` —
   * asked first where it is one; undefined at the Git origin of none,
   * where this device's own Git fetches it. */
  gitCredential: (repo: string, preferred: string | null) => Promise<GitCredential | undefined>;
  /** How that credential reaches Git: the app's own credential helper
   * (git-host-9). */
  credentialArgs: CredentialArgs;
  /** Read-only labels and reports from the instance facts already read
   * (environments-29): a source under an instance's reported Git origin
   * reads as that instance's name, the environment's own — `preferred` —
   * where it is one. */
  gitLabel: (repo: string, preferred: string | null) => string;
  gitFailure: (repo: string, run: GitRun, preferred: string | null) => string;
  broadcast: (repository: string, state: EnvironmentState) => void;
  /** An environment's installed files or exports changed. */
  changed?: (repository: string) => void;
}

type Busy = NonNullable<EnvironmentState["busy"]>;

/** One operation running on a clone: its step, for progress alone. */
interface Operation {
  busy: Busy | null;
}

/** What the files cannot say: the operations running now, and the last
 * one's report. */
interface CloneState {
  /** The address an operation announces at and places skills for: a
   * move updates it, so one that began at the old ends at the new. */
  key: string;
  running: Set<Operation>;
  /** The last failed resolution, with the versions of `spex.yaml` and
   * `spex.lock` it read: it stands until a resolution succeeds, or
   * until either file changed since and the lock answers the requests
   * (environments-14). `conflicts` is what one finding no solution
   * found, shown while `spex.yaml` still stands as read. */
  unresolved: { requests: FileVersion; lock: FileVersion; conflicts: Conflict[] | null; error: string | null; refused: string[] | null } | null;
  /** The last installation's failure, or the unfinished migration's. */
  error: string | null;
  /** The registry packages the failure in `error` found its registry
   * refusing, as for want of a grant (environments-14); null with any
   * other failure, and with none. */
  refused: string[] | null;
  /** The next repeated attempt (environments-101). */
  repeat?: NodeJS.Timeout;
  /** The last publication's failure, until one or an installation
   * succeeds. */
  publishError: string | null;
  published?: { name: string; version: string; url: string };
  /** The version of `spex.lock` the last install, by any operation,
   * was attempted from (environments-26), so a use's read installs only
   * a lock other than it and retries no failure until the lock changed. */
  usedLock?: FileVersion;
  /** What the last export left out, with the working folder it exported
   * into: listed only while that folder is the one paired
   * (environments-14), and standing until the next export, whatever
   * overtakes the operation after it. */
  unexported: (NonNullable<EnvironmentState["unexported"]> & { folder: string | null }) | null;
}

/** What a strict settle wrote before it stopped, for the caller's report. */
export interface SettleProgress {
  lockWritten: boolean;
  installed: boolean;
}

/** What one settle does: resolve where needed, or always, then install
 * and export. The one at start is as needed too, and announces a change
 * only where it made one, the configuration being read already. */
type SettleMode = "start" | "auto" | "resolve" | "install";

/** An environment's Git sources as the core fetches and shows them
 * (environments-13, environments-29), by the environment's instance. */
interface EnvironmentGit {
  /** The environment's instance (environments-2), read at its first use. */
  instance: () => string;
  credential: (repo: string) => Promise<GitCredential | undefined>;
  label: (repo: string) => string;
  failure: (repo: string, run: GitRun) => string;
}

/** A project's name as every surface shows it: its key's last segment
 * without the records' `-spex` suffix (DR-172). */
const shownName = (key: string): string => splitKey(key).name.replace(/-spex$/, "");

const listed = (items: readonly string[]): string =>
  items.join(i18n._({ id: "; ", comment: "Separates reasons listed in one message" }));

/** A file's issues as one cause, in the library's own words. Only the
 * message of an earlier requests refusal names its file. */
function issuesCause(error: RequestsError | LockError): string {
  if (error instanceof LegacyRequestsError) return error.message;
  return listed(error.issues.map((issue) => issue.message));
}

function earlierInput(error: unknown): error is LegacyRequestsError | LegacyLockError {
  return error instanceof LegacyRequestsError || error instanceof LegacyLockError;
}

function projectGuidance(error: unknown, cause: string): string {
  if (error instanceof LegacyRequestsError) return i18n._({
    id: "{cause} — Use spex migrate for format 2 package folders. Correct the requests, then run spex update.",
    comment: "Project requests need review. Both spex commands are literal CLI commands.",
    values: { cause },
  });
  if (error instanceof LegacyLockError || error instanceof StaleLockError) return i18n._({
    id: "{cause} — Check the project requests, then run spex update.",
    comment: "A project lock needs an explicit update. Keep the command in English.",
    values: { cause },
  });
  return cause;
}

/** What every surface says while the global environment can be reset
 * (environments-9, playbook-library-129). */
function resetExplanation(): string {
  return i18n._({
    id: "Your global playbooks were set up by an earlier version of Spex. “Reset to default playbooks” on the Playbooks page restores the default playbooks and replaces every other global package request.",
    comment: "Shown on every page and as the reason a session cannot start. Quote the button's label and the Playbooks page's name as the interface shows them.",
  });
}

/** Earlier formats have their own way out. In particular, keep the
 * old lock until a replacement resolves (playbook-library-129). */
function unreadablePhrase(file: "spex.yaml" | "spex.lock", error: unknown): string {
  const known = error instanceof RequestsError || error instanceof LockError ? error : null;
  const cause = known ? issuesCause(known) : error instanceof Error ? error.message : String(error);
  if (earlierInput(error)) return cause;
  const format = known?.newerFormat ?? null;
  if (file === "spex.yaml") {
    return format !== null
      ? i18n._({ id: "spex.yaml is from a newer Spex (format {format}) — update Spex", comment: "spex.yaml names a format a newer Spex writes; {format} is its number. 'update Spex' means install the newer Spex", values: { format: String(format) } })
      : i18n._({ id: "spex.yaml cannot be read: {cause} — fix the file, then Retry", comment: "spex.yaml does not parse or holds a value Spex refuses; {cause} is the library's own words", values: { cause } });
  }
  return format !== null
    ? i18n._({ id: "spex.lock is from a newer Spex (format {format}) — update Spex", comment: "spex.lock names a format a newer Spex writes; {format} is its number. 'update Spex' means install the newer Spex", values: { format: String(format) } })
    : i18n._({ id: "spex.lock cannot be read: {cause} — remove it, then Update", comment: "spex.lock does not parse; {cause} is the library's own words. Update is the Packages tab's control that writes spex.lock again", values: { cause } });
}

/** The reader's words for why an operation stopped (environments-12):
 * the library's own words carried as the cause, the step to take
 * closing it, a `spex.yaml` or a `spex.lock` that does not read said as
 * such. */
function failurePhrase(stage: "resolve" | "install" | "publish", error: unknown): string {
  if (error instanceof RequestsError) return unreadablePhrase("spex.yaml", error);
  if (error instanceof LockError) return unreadablePhrase("spex.lock", error);
  const cause = error instanceof FormatError
    ? listed(error.issues.map((issue) => (issue.path ? `${issue.path}: ${issue.message}` : issue.message)))
    : error instanceof RegistryError && error.details?.length
      ? `${error.message}: ${listed(error.details.map((detail) => typeof detail === "object" && detail !== null && "message" in detail ? String((detail as { message: unknown }).message) : JSON.stringify(detail)))}`
      : error instanceof Error ? error.message : String(error);
  switch (stage) {
    case "resolve":
      return i18n._({ id: "Updating stopped: {cause} — Retry", comment: "Choosing the versions spex.yaml allows and writing spex.lock failed, after Add, Remove or Update; {cause} is the library's or the registry's own words. Retry is the control that runs it again", values: { cause } });
    case "install":
      return i18n._({ id: "Installing stopped; the last files stay: {cause} — Retry", comment: "Installing a project's packages failed and kept the files installed before; {cause} is the library's or the registry's own words. Retry is the control that runs it again", values: { cause } });
    case "publish":
      return i18n._({ id: "Publishing stopped: {cause} — Retry", comment: "A publish to the registry failed; {cause} is the core's checks' or the registry's own words. Retry is the control that runs it again", values: { cause } });
  }
}

/** The one stale phrase of playbook-library-92, and one per path
 * source whose manifest moved where its path resolves under
 * `pathRoot`: what the Packages tab's chip reads. */
function stalePhrases(lock: Lock, requestsText: string | null, pathRoot: string | null): string[] | null {
  const phrases: string[] = [];
  if (requestsText === null || requestsDigest(requestsText) !== lock.requests) {
    phrases.push(i18n._({ id: "spex.yaml changed", comment: "The stale report: spex.yaml no longer matches spex.lock, the last installed files staying in use until Update; the Packages tab's chip reads it" }));
  }
  for (const name of Object.keys(lock.packages).sort()) {
    const resolution = lock.packages[name]!;
    if (!isPathSource(resolution.source)) continue;
    const single: Lock = { format: 2, requests: requestsText === null ? "" : requestsDigest(requestsText), packages: { [name]: resolution } };
    const verdict = lockStaleness(single, requestsText, (path) => {
      if (pathRoot === null) return null;
      const file = join(pathRoot, ...path.split("/"), "meta.yaml");
      if (!existsSync(file)) return null;
      const parsed = parseManifestText(readFileSync(file, "utf8"));
      if (!parsed.manifest) throw new Error(parsed.issues.map((issue) => issue.message).join("; "));
      return parsed.manifest;
    });
    if (verdict.stale) {
      phrases.push(i18n._({
        id: "{name} changed in {path}",
        comment: "The stale report: a package added from a folder changed its meta.yaml since spex.lock was written; {path} is that folder. Shown as the tooltip of the Packages tab's chip spex.yaml changed",
        values: { name, path: resolution.source.path },
      }));
    }
  }
  return phrases.length > 0 ? phrases : null;
}

/** Whether the code's `HEAD` in a working folder holds both `spex.yaml`
 * and `spex.lock` at the folder's root (environments-26), read from its
 * Git at each call: a folder that is no repository, has no commit, or
 * lacks either file in `HEAD` — one added but not committed included —
 * reads not committed. */
function committedWithCode(root: string): boolean {
  const run = spawnSync("git", ["-C", root, "ls-tree", "--name-only", "HEAD", "--", "spex.yaml", "spex.lock"], {
    env: gitEnvironment(), stdio: ["ignore", "pipe", "ignore"], timeout: 10_000,
  });
  if (run.error || run.status !== 0) return false;
  const names = new Set(run.stdout.toString("utf8").split("\n").map((line) => line.trim()).filter(Boolean));
  return names.has("spex.yaml") && names.has("spex.lock");
}

/** Whether a folder stands at `path`, a link to one counted. */
function isDirectory(path: string): boolean {
  try { return statSync(path).isDirectory(); } catch { return false; }
}

/** The registry's answer behind a failure, where one is: the error
 * itself, or the first an install met (environments-7). */
function registryAnswer(error: unknown): RegistryError | null {
  return error instanceof RegistryError ? error
    : error instanceof InstallError && error.cause instanceof RegistryError ? error.cause : null;
}

/** Whether a registry's answer refused a spec package as it refuses
 * one for want of a grant: not found — a private package reads so to a
 * reader without one —, unauthenticated or forbidden (environments-12).
 * A withdrawn release is refused to every reader. */
function grantRefusal(error: RegistryError | null): error is RegistryError {
  return error !== null && error.code !== "suppressed" && (error.kind === "not_found" || error.kind === "unauthenticated" || error.kind === "forbidden");
}

/** Whether the registry does not hold the retired `sublang/playbooks`,
 * which no sign-in changes (environments-14). */
const lacksRetired = (error: RegistryError | null): boolean =>
  grantRefusal(error) && error.kind === "not_found" && error.packageName === BUILTIN_PACKAGE_NAME;

/** The spec package a failure's registry refused for want of a grant,
 * as the state lists it (environments-14), else null. */
function refusedBy(error: unknown): string[] | null {
  const answer = registryAnswer(error);
  return grantRefusal(answer) && answer.packageName && !lacksRetired(answer) ? [answer.packageName] : null;
}

/** A registry source reporting each refusal of a read, whose cause
 * neither a resolution finding no version nor an install leaving
 * `sublang/playbooks` out carries (environments-5, environments-14). */
function noteRefusals(source: RegistrySource, note: (name: string, error: RegistryError) => void): RegistrySource {
  const noted = <A extends unknown[], T>(read: (name: string, ...rest: A) => Promise<T>) => (name: string, ...rest: A): Promise<T> =>
    read.call(source, name, ...rest).catch((error: unknown) => {
      if (error instanceof RegistryError) note(name, error);
      throw error;
    });
  return Object.assign(Object.create(source) as RegistrySource, {
    index: noted(source.index), version: noted(source.version), file: noted(source.file), archive: noted(source.archive),
  });
}

/** A registry source that asks for each thing once, so resolutions run
 * side by side and after one another share its answers, and that offers
 * of each package in `kept` its locked version alone, yanked or not. */
function sharedSource(source: RegistrySource, kept: Lock["packages"]): RegistrySource {
  const asked = new Map<string, Promise<unknown>>();
  const once = <T>(what: string, ask: () => Promise<T>): Promise<T> => {
    if (!asked.has(what)) asked.set(what, ask());
    return asked.get(what) as Promise<T>;
  };
  const holds = (name: string, version: string): boolean => kept[name] !== undefined && resolutionVersion(kept[name]) === version;
  return {
    get url() { return source.url; },
    index: (name) => once(name, async () => {
      const index = await source.index(name);
      return kept[name] ? { ...index, versions: index.versions.filter((entry) => holds(name, entry.version)).map((entry) => ({ ...entry, yanked: false })) } : index;
    }),
    version: (name, version) => once(`${name}@${version}`, async () => {
      const release = await source.version(name, version);
      return holds(name, version) ? { ...release, yanked: false } : release;
    }),
    file: (name, version, path) => once(`${name}@${version}/${path}`, () => source.file(name, version, path)),
    archive: (name, version) => source.archive(name, version),
    publish: (name, version, tgz) => source.publish(name, version, tgz),
    search: (query) => source.search(query),
  };
}

/** The name and version a folder's `meta.yaml` gives (environments-15),
 * each null where it gives none: read for what a request by path takes,
 * whatever else that manifest holds. */
function folderManifest(folder: string): { name: string | null; version: string | null } {
  let raw: unknown;
  try { raw = parseDocument(readFileSync(join(folder, "meta.yaml"), "utf8")).toJS(); }
  catch { return { name: null, version: null }; }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { name: null, version: null };
  const { org, name, version } = raw as Record<string, unknown>;
  const full = typeof org === "string" && typeof name === "string" ? `${org}/${name}` : null;
  return {
    name: full !== null && isPackageName(full) ? full : null,
    version: typeof version === "string" && version.length > 0 ? version : null,
  };
}

/** Guidance when the global records repository refuses a package folder
 * during Add, Update or Install (environments-32). */
function confinedPhrase(path: string, issue: OwnPathIssue): string {
  switch (issue.reason) {
    case "root":
      return i18n._({ id: "{path} is not a folder inside your Personal records — pick a folder inside them", comment: "Refusal: a Personal package's folder is the Personal records' own top folder; 'Personal records' are what Spex keeps for you alone", values: { path } });
    case "spex":
      return i18n._({ id: "{path} is a folder Spex keeps in your Personal records — pick another folder", comment: "Refusal: a Personal package's folder is one Spex itself keeps, such as sessions/ or skills/", values: { path } });
    case "ignored":
      return i18n._({ id: "{path} is ignored by Git in your Personal records, so it would not sync — pick another folder", comment: "Refusal: a Personal package's folder is one the records' Git ignores, such as one named *.tmp", values: { path } });
    case "link":
      return i18n._({ id: "{path} is reached through a link, which your Personal records do not sync — pick the folder itself", comment: "Refusal: a Personal package's folder is, or lies under, a link", values: { path } });
    case "repository":
      return i18n._({ id: "{path}: {entry} is a Git repository of its own, which your Personal records do not sync — move it out, or pick another folder", comment: "Refusal: a Personal package's folder is, lies in or holds a folder holding .git; {entry} is that folder's path in the records", values: { path, entry: issue.entry } });
    case "ignored_file":
      return i18n._({ id: "{path} holds {file}, which Git ignores in your Personal records, so it would not sync — remove it, or pick another folder", comment: "Refusal: a Personal package's folder holds a file the records' Git ignores; {file} is that file's path in the records", values: { path, file: issue.file } });
    case "unshared_file":
      return i18n._({ id: "{path} holds {file}, which your Personal records never share — remove it, or pick another folder", comment: "Refusal: a Personal package's folder holds a tracked file of a kind that stays on this computer, such as a *.tmp file forced into Git; {file} is that file's path in the records", values: { path, file: issue.file } });
    case "link_entry":
      return i18n._({ id: "{path}: {entry} is a link, which your Personal records do not sync — replace it with what it links to, or pick another folder", comment: "Refusal: a Personal package's folder holds a link Git does not ignore; {entry} is the link's path in the records", values: { path, entry: issue.entry } });
    case "special":
      return i18n._({ id: "{path}: {entry} is no regular file or folder, so your Personal records do not sync it — remove it, or pick another folder", comment: "Refusal: a Personal package's folder holds a special file, such as a pipe or a socket; {entry} is its path in the records", values: { path, entry: issue.entry } });
    case "unreadable":
      return i18n._({ id: "{path}: {entry} cannot be read to confirm it syncs with your Personal records — check its permissions, then Retry", comment: "Refusal: a folder inside a Personal package's folder, which Git does not ignore, cannot be read; {entry} is its path in the records", values: { path, entry: issue.entry } });
  }
}

/** The reader's words for a package added from a folder of this computer
 * whose folder holds no package of that name (environments-5), each
 * with what to do; null for any other refusal of a resolution. */
function folderPhrase(error: ResolveError): string | null {
  const name = error.packageName;
  const { path, git, folderMissing, found, issues } = error.detail;
  if (name === undefined || path === undefined || git !== undefined) return null;
  switch (error.kind) {
    case "path_missing":
      return folderMissing
        ? i18n._({ id: "{name}: no folder at {path} — put the folder back, or Remove {name}", comment: "A package added from a folder whose folder is gone; {path} is that folder in the project. Remove is the package row's control", values: { name, path } })
        : i18n._({ id: "{name}: {path} has no meta.yaml, so it is no package — fix the folder, or Remove {name}", comment: "A package added from a folder that holds no meta.yaml; {path} is that folder in the project. Remove is the package row's control", values: { name, path } });
    case "not_a_package":
      return i18n._({ id: "{name}: {path} is not a package: {issues} — fix its meta.yaml, then Retry", comment: "A package added from a folder whose meta.yaml does not pass the checks; {issues} are the checks' own words", values: { name, path, issues: issues ?? "" } });
    case "name_mismatch":
      return i18n._({ id: "{name}: {path} holds {found} — fix the name in spex.yaml or in its meta.yaml, then Retry", comment: "A package added from a folder whose meta.yaml names another package, {found}", values: { name, path, found: found ?? "" } });
    default:
      return null;
  }
}

function requestOf(request: Request, label: (repo: string) => string): EnvironmentRequestSummary {
  const extras = request.alias ? { alias: { ...request.alias } } : {};
  if (isRegistryRequest(request)) return { kind: "registry", version: request.version, ...extras };
  if (isPathRequest(request)) return { kind: "path", path: request.path, ...extras };
  return { kind: "git", repository: label(request.git), rev: request.rev, ...(request.path !== undefined ? { path: request.path } : {}), ...extras };
}

/** A protocol request as `spex.yaml` holds it (environments-2). */
export function toRequest(request: EnvironmentRequest): Request {
  const extras = request.alias ? { alias: { ...request.alias } } : {};
  if (request.kind === "registry") return { version: request.version, ...extras };
  if (request.kind === "path") return { path: request.path, ...extras };
  return { git: request.git, rev: request.rev, ...(request.path !== undefined ? { path: request.path } : {}), ...extras };
}

function readLockSync(file: string): Lock | null {
  if (!existsSync(file)) return null;
  return parseLock(readFileSync(file, "utf8"));
}

/** `spex.yaml` with its text and version; null where absent. */
function readRequestsAt(file: string): { requests: Requests; text: string; version: FileVersion } | null {
  const { bytes, version } = readVersioned(file);
  if (bytes === null) return null;
  const text = bytes.toString("utf8");
  return { requests: parseRequests(text), text, version };
}

/** `spex.lock` with its text and version; null where absent. */
function readLockAt(file: string): { lock: Lock; text: string; version: FileVersion } | null {
  const { bytes, version } = readVersioned(file);
  if (bytes === null) return null;
  const text = bytes.toString("utf8");
  return { lock: parseLock(text), text, version };
}

/** Publish an existing file first so a failed second write can be
 * undone under the exact version written, even in a lock-only home. */
function writePair(root: string,
  before: { text: string; version: FileVersion } | null, requests: string,
  held: { text: string; version: FileVersion } | null, lock: string): void {
  const yaml = { path: join(root, "spex.yaml"), prior: before, next: requests };
  const selected = { path: join(root, "spex.lock"), prior: held, next: lock };
  const first = before ? yaml : selected;
  const second = before ? selected : yaml;
  const expected = second.prior?.version ?? null;
  if (fileVersion(second.path) !== expected) throw new VersionConflictError(second.path);
  if (first.prior?.text !== first.next) writeVersionedBytes(first.path, first.next, first.prior?.version ?? null);
  const written = sha256(Buffer.from(first.next));
  if (fileVersion(first.path) !== written) throw new VersionConflictError(first.path);
  try { writeVersionedBytes(second.path, second.next, expected); }
  catch (error) {
    if (first.prior && first.prior.text !== first.next) {
      try { writeVersionedBytes(first.path, first.prior.text, written); }
      catch (restore) {
        const causes = [error, restore].map((cause) => cause instanceof Error ? cause.message : String(cause));
        throw new CoreError(error instanceof VersionConflictError || restore instanceof VersionConflictError ? "conflict" : "invalid_request", listed(causes));
      }
    }
    throw error;
  }
}

/** Bring a project's environment that asks for nothing to format 2 (environments-107):
 * an earlier Spex wrote one into every project it paired, and with no
 * request there is nothing for the reader to review. Only the format's
 * own value changes in `spex.yaml`. Anything else that an earlier format
 * holds, and a link, stays as it is. */
function reformatEmpty(root: string): boolean {
  if (["spex.yaml", "spex.lock"].some((file) => lstatSync(join(root, file), { throwIfNoEntry: false })?.isSymbolicLink())) return false;
  const requests = readVersioned(join(root, "spex.yaml"));
  if (requests.bytes === null) return false;
  const text = requests.bytes.toString("utf8");
  const formatOf = (doc: Document): unknown => {
    const value = doc.errors.length === 0 ? doc.toJS() as unknown : null;
    if (!isObject(value) || !isObject(value.packages) || Object.keys(value.packages).length > 0) return null;
    return value.format;
  };
  const doc = parseDocument(text);
  const format = formatOf(doc);
  if (format !== 1 && format !== 2) return false;
  const lock = readVersioned(join(root, "spex.lock"));
  const held = lock.bytes?.toString("utf8") ?? null;
  const lockFormat = held === null ? undefined : formatOf(parseDocument(held));
  if (format === 2 && lockFormat !== 1) return false;
  if (lockFormat !== undefined && lockFormat !== 1 && lockFormat !== 2) return false;
  let next = text;
  if (format === 1) {
    const [start, end] = (doc.get("format", true) as Scalar).range!;
    next = `${text.slice(0, start)}2${text.slice(end)}`;
  }
  parseRequests(next);
  writePair(root, { text, version: requests.version }, next, held === null ? null : { text: held, version: lock.version },
    serializeLock({ format: 2, requests: requestsDigest(next), packages: {} }));
  return true;
}

/** Neither origin changes package requests. Advance only a lock that
 * was current before this edit (core-service-143, space-117). */
function editOrigin(root: string, field: "space" | "registry", origin: string): boolean {
  const path = join(root, "spex.yaml");
  const read = readRequestsAt(path);
  if (field === "space" && (!read || read.requests.space === origin)) return false;
  const doc = read ? parseDocument(read.text) : new Document({ format: 2, packages: {} });
  if (field === "space") setSpaceIn(doc, origin);
  else setRegistryIn(doc, origin);
  const next = doc.toString({ lineWidth: 0 });
  parseRequests(next);
  const digest = requestsDigest(next);

  const lockPath = join(root, "spex.lock");
  let held: ReturnType<typeof readLockAt> | undefined;
  try { held = readLockAt(lockPath); }
  catch (error) {
    // A damaged or unreadable package lock cannot block collaboration.
    if (field === "registry") throw error;
    if (error instanceof LockError && error.incompatibleFormat !== undefined) return false;
  }
  if (held && read && !stalePhrases(held.lock, read.text, root)) {
    const lockDoc = parseDocument(held.text);
    lockDoc.set("requests", digest);
    const nextLock = lockDoc.toString({ lineWidth: 0 });
    parseLock(nextLock);
    writePair(root, read, next, held, nextLock);
  } else {
    if (held !== undefined && fileVersion(lockPath) !== (held?.version ?? null)) throw new VersionConflictError(lockPath);
    writeVersionedBytes(path, next, read?.version ?? null);
  }
  return true;
}

/** The refusal of work asked of a stopped manager. */
const stoppingError = (): CoreError => new CoreError("aborted", i18n._({ id: "Spex is stopping", comment: "Refusal: package work asked while Spex shuts down" }));

/** A conflict the reader retries, as a command's reply (DR-111). */
const conflictError = (error: VersionConflictError): CoreError => new CoreError("conflict", error.message);

/** What a new home's global environment requests, in `spex.yaml`'s own
 * text (environments-11, DR-271): the default playbooks, each by a caret
 * on its first release at the public registry, `space` naming the Space
 * the records are placed at, if any. */
function defaultRequests(space: string | null): string {
  return new Document({
    format: 2,
    ...(space !== null ? { space } : {}),
    registry: PUBLIC_REGISTRY_ORIGIN,
    packages: Object.fromEntries(DEFAULT_PLAYBOOKS.map((name) => [name, { ...DEFAULT_REQUEST }])),
  }).toString({ lineWidth: 0 });
}

const DEFAULT_PLAYBOOKS = ["branch", "code", "decide", "dev", "inspect", "pr", "review"].map((id) => `sublang/${id}`);
const DEFAULT_REQUEST = { version: "^1.0.0" };

/** Requests with the default playbooks they lack in place of a registry
 * request for `sublang/playbooks`, each alias of its passing to the
 * package now providing that entry, and the names added
 * (environments-99); null where they hold no such request. */
function replacedRequests(read: { requests: Requests; text: string }): { requests: Requests; text: string; added: string[] } | null {
  const old = read.requests.packages[BUILTIN_PACKAGE_NAME];
  if (!old || !isRegistryRequest(old)) return null;
  let next = requestCandidate(read.text, BUILTIN_PACKAGE_NAME, null);
  const added: string[] = [];
  for (const name of DEFAULT_PLAYBOOKS) {
    if (read.requests.packages[name]) continue;
    const entry = name.replace("sublang", "playbooks");
    const alias = old.alias?.[entry];
    next = requestCandidate(next.text, name, { ...DEFAULT_REQUEST, ...(alias ? { alias: { [entry]: alias } } : {}) });
    added.push(name);
  }
  return { ...next, added };
}

/** The replacement of a request for `sublang/playbooks` beside a current
 * lock: the files read, and the requests to take their place. */
interface Replacement {
  read: NonNullable<ReturnType<typeof readRequestsAt>>;
  locked: NonNullable<ReturnType<typeof readLockAt>>;
  next: NonNullable<ReturnType<typeof replacedRequests>>;
}

/** The default playbooks do not fit beside packages kept as locked: only
 * a resolution free to change those can put them in place
 * (environments-102). */
class KeptPackageError extends Error {
  constructor(names: string[]) {
    super(i18n._({
      id: "The default playbooks do not fit beside {packages}",
      comment: "Why the retired package sublang/playbooks could not be replaced by the seven default playbooks: the named installed packages require it or conflict with them",
      values: { packages: [...new Set(names)].sort().join(", ") },
    }));
  }
}

/** Write a new home's requests at `root` where it holds neither file; an
 * environment that stands gains none, so a removal stands
 * (environments-11). The first resolution writes the lock. */
export function prepareGlobalEnvironment(root: string, space: string | null): void {
  if (existsSync(join(root, "spex.yaml")) || existsSync(join(root, "spex.lock"))) return;
  writeVersionedBytes(join(root, "spex.yaml"), defaultRequests(space), null);
}

export class EnvironmentManager {
  readonly contentStore: ContentStore;
  readonly cacheDir: string;
  readonly git: GitSource;
  private readonly clones = new Map<string, CloneState>();
  /** Every operation running, for stop to wait on. */
  private readonly operations = new Set<Promise<void>>();
  private readonly stopping = new AbortController();
  private get stopped(): boolean { return this.stopping.signal.aborted; }

  constructor(private readonly options: EnvironmentManagerOptions) {
    this.contentStore = new ContentStore(options.store.dir);
    this.cacheDir = join(options.store.dir, "cache");
    // A source at a signed-in instance's Git origin is fetched with the
    // credential that instance brokers through the app's helper; any
    // other with this device's own Git (environments-13).
    this.git = gitSource(this.cacheDir, { credentialArgs: options.credentialArgs });
  }

  /** An environment's Git sources (environments-13, environments-29):
   * each fetched with the credential an instance the home is signed in
   * to brokers at its Git origin, and read as an instance's name, the
   * environment's own instance preferred — read at the first source
   * asking for it from the requests given, else from `spex.yaml`. */
  private gitOf(key: string, requests?: Requests | null): EnvironmentGit {
    let own: string | undefined;
    const instance = (): string => (own === undefined ? (own = requests !== undefined ? this.instanceOfRequests(requests) : this.labelInstanceOf(key)) : own);
    return {
      instance,
      credential: (repo) => this.options.gitCredential(repo, instance()),
      label: (repo) => this.options.gitLabel(repo, instance()),
      failure: (repo, run) => this.options.gitFailure(repo, run, instance()),
    };
  }

  /** Only generated source fields are projected; authored documents and
   * request/lock bytes never pass through this presentation boundary. */
  private sourceText(text: string, repo: string, git: EnvironmentGit): string {
    return text.split(repo).join(git.label(repo));
  }

  /** A registry by its name (core-service-145, DR-172): the display
   * name its descriptor gave when last read, else its host. */
  private registryName(origin: string): string {
    return this.options.instanceName(origin);
  }

  /** Whether this computer holds a registry grant at `origin`, the
   * access secret kept current by its client; null where that cannot be
   * told now. */
  private async signedInAtRegistry(origin: string): Promise<boolean | null> {
    try { return (await this.tokenAt(origin)) !== null; } catch { return null; }
  }

  /** The reader's words for why an Update or an install stopped
   * (environments-12, core-service-145): a Git source's failure in the
   * safe words of environments-29; a registry's refusal — the error
   * itself, or the first an install met (environments-7) — said whole
   * with what to do: a package private, or not shared, where the
   * environment names its registry, a sign-in that expired, a registry
   * not reached or down; else the stage's phrase carrying the library's
   * words. */
  private async failure(stage: "resolve" | "install", error: unknown, git: EnvironmentGit, requests: Requests | undefined, origin: string, repeats = false): Promise<string> {
    // A Personal package's folder your Personal records refuse, said as
    // when it was added (environments-32).
    const confined = error instanceof ResolveError && error.detail.confined && error.detail.path !== undefined
      ? { path: error.detail.path, issue: error.detail.confined }
      : error instanceof InstallError ? error.confined : undefined;
    if (confined) return confinedPhrase(confined.path, confined.issue);
    const folder = error instanceof ResolveError ? folderPhrase(error) : null;
    if (folder !== null) return folder;
    if (error instanceof GitSourceError) {
      error = new Error(error.run ? git.failure(error.repo, error.run) : this.sourceText(error.message, error.repo, git));
    } else if (error instanceof ResolveError && error.packageName) {
      const request = requests?.packages[error.packageName];
      if (request && isGitRequest(request)) error = new Error(this.sourceText(error.message, request.git, git));
    }
    const refusal = registryAnswer(error);
    if (refusal === null) return failurePhrase(stage, error);
    const at = this.refusedAt(refusal, origin);
    const registry = this.registryName(at);
    // Only a project's own request reaches a resolution's registry: the
    // global environment's is replaced before (environments-99).
    if (lacksRetired(refusal)) return this.retired(refusal instanceof MissingDependencyError ? refusal.requiredBy.map(({ by }) => by) : [], false, registry);
    const name = refusal.packageName ?? (error instanceof InstallError ? error.packageName : undefined);
    if (name !== undefined && refusal.code === "suppressed") {
      return i18n._({ id: "{name} is withdrawn at {registry} — Update picks another version", comment: "The registry's operator withdrew the version spex.lock records; {registry} is the registry's display name. Update is the Packages tab's control that picks the versions again", values: { name, registry } });
    }
    if (name !== undefined && (refusal.kind === "forbidden" || refusal.kind === "not_found")) {
      const signedIn = await this.signedInAtRegistry(at);
      if (signedIn === false) {
        return refusal.kind === "forbidden"
          ? i18n._({ id: "{name} is private — Sign in to {registry}", comment: "A package the registry keeps private, asked while signed out there; {registry} is the registry's display name. 'Sign in to' names the Packages tab's sign-in control", values: { name, registry } })
          : i18n._({ id: "{name} is private or not at {registry} — Sign in to {registry}", comment: "A package the registry does not show while signed out there, either private or never published; {registry} is the registry's display name. 'Sign in to' names the Packages tab's sign-in control", values: { name, registry } });
      }
      if (signedIn === true || refusal.kind === "forbidden") {
        return refusal.kind === "forbidden"
          ? i18n._({ id: "{name} is not shared with you at {registry} — ask its owner", comment: "A private package this account may not read at the registry; {registry} is the registry's display name", values: { name, registry } })
          : i18n._({ id: "{name} is not at {registry}, or not shared with you — check the name, or ask its owner", comment: "A package the registry does not show this signed-in account, either never published or private to others; {registry} is the registry's display name", values: { name, registry } });
      }
      return i18n._({ id: "{name} is not at {registry}, or private — check the name and your sign-in, then Retry", comment: "A package the registry does not show, when whether this computer is signed in there cannot be read now; {registry} is the registry's display name", values: { name, registry } });
    }
    if (repeats) {
      return i18n._({ id: "{registry} could not be reached — Spex keeps trying", comment: "The registry did not answer, and Spex asks it again by itself until the packages are installed; {registry} is the registry's display name as last read, else its host", values: { registry } });
    }
    return this.registryPhrase(refusal, registry, name) ?? failurePhrase(stage, error);
  }

  /** What to do about `sublang/playbooks`, `release` with its version
   * where one is locked, at a registry that does not hold it: change
   * what requires it, else drop the request — a project's by the reader,
   * the global environment's by an Update (environments-14, DR-271). */
  private retired(requiredBy: readonly string[], own: boolean, registry: string, release = BUILTIN_PACKAGE_NAME): string {
    if (requiredBy.length > 0) {
      return i18n._({
        id: "{release}, required by {packages}, is not at {registry} — remove or change {packages}",
        comment: "The named packages require the retired package sublang/playbooks, {release}, with its version where known; {registry} is the registry's display name",
        values: { release, packages: [...new Set(requiredBy)].sort().join(", "), registry },
      });
    }
    return own
      ? i18n._({
        id: "{release} is not at {registry} — Update installs the packages that replace it",
        comment: "{release} is the retired package sublang/playbooks with its version; {registry} is the registry's display name. Update is the control beside Add… in the heading above this message",
        values: { release, registry },
      })
      : i18n._({
        id: "{release} is not at {registry} — remove it from spex.yaml",
        comment: "A project asks for the retired package sublang/playbooks, {release}, with its version where known; {registry} is the registry's display name. Keep the file name spex.yaml",
        values: { release, registry },
      });
  }

  /** Whether an attempt failed because a registry could not be reached:
   * the registry itself, or the sign-in there it needed renewed. */
  private unreached(error: unknown, origin: string): boolean {
    const answer = registryAnswer(error);
    return answer !== null && answer.kind === "unavailable"
      && (answer.code === "unreachable" || (answer.code === undefined && answer.status === undefined && this.unrenewed.has(this.refusedAt(answer, origin))));
  }

  /** Repeat an attempt that reached no registry (environments-101)
   * until one that nothing overtook ends otherwise. It asks only while
   * the environment lacks a lock or files: with a lock it installs, so
   * it never replaces one. */
  private repeat(state: CloneState, unreached: boolean): void {
    clearTimeout(state.repeat);
    if (!unreached || this.stopped) return;
    state.repeat = setTimeout(() => {
      if (!this.store.repository(state.key)) return;
      this.repeat(state, true);
      if (state.running.size === 0 && this.needsSettle(state.key)) void this.settle(state.key, "auto", false).catch(() => {});
    }, this.options.repeatMs ?? 30_000);
    state.repeat.unref();
  }

  /** The registry a refusal came from: the one it names, else the one
   * the operation asked. */
  private refusedAt(refusal: RegistryError, origin: string): string {
    const named = (refusal as { registry?: unknown }).registry;
    if (typeof named !== "string") return origin;
    try { return canonicalOrigin(named); } catch { return origin; }
  }

  /** A registry's refusal any operation says alike (core-service-145):
   * a sign-in it no longer accepts, where the grant is the registry's
   * own; a registry not reached; one down, each after the package it was
   * asked for where it was asked for one; null for any other. */
  private registryPhrase(refusal: RegistryError, registry: string, name = refusal.packageName): string | null {
    if (refusal.cause instanceof CredentialChanged) return relayHostError(refusal.cause, registry);
    const status = (refusal as { status?: unknown }).status;
    if (refusal.kind === "unauthenticated") {
      return i18n._({ id: "Sign-in to {registry} expired — Sign in again", comment: "The registry no longer accepts this computer's sign-in, so Spex signed out there; {registry} is the registry's display name", values: { registry } });
    }
    if (refusal.kind !== "unavailable") return null;
    // A registry spex.lock names by no address is never asked.
    if (refusal.code === "unasked") {
      return name === undefined
        ? i18n._({ id: "spex.lock names no registry address — Update writes spex.lock again", comment: "spex.lock records a registry by a value that is not an address, so Spex asks it nothing; Update is the Packages tab's control that writes spex.lock again" })
        : i18n._({ id: "{name}: spex.lock names no registry address for it — Update writes spex.lock again", comment: "spex.lock records the package's registry by a value that is not an address, so Spex asks it nothing; Update is the Packages tab's control that writes spex.lock again", values: { name } });
    }
    if (refusal.code === "unreachable") {
      return name === undefined
        ? i18n._({ id: "{registry} could not be reached — check the connection, then Retry", comment: "The registry did not answer; {registry} is the registry's display name as last read, else its host", values: { registry } })
        : i18n._({ id: "{name}: {registry} could not be reached — check the connection, then Retry", comment: "The registry did not answer when asked for the package {name}; {registry} is the registry's display name as last read, else its host", values: { name, registry } });
    }
    if (typeof status === "number" && status >= 500) {
      return name === undefined
        ? i18n._({ id: "{registry} is down ({status}) — Retry later", comment: "The registry answered that it cannot serve now; {registry} is its display name, {status} the HTTP status it answered, such as 503", values: { registry, status: String(status) } })
        : i18n._({ id: "{name}: {registry} is down ({status}) — Retry later", comment: "The registry answered that it cannot serve the package {name} now; {registry} is its display name, {status} the HTTP status it answered, such as 503", values: { name, registry, status: String(status) } });
    }
    if (typeof status === "number") {
      return name === undefined
        ? i18n._({ id: "{registry} answered {status} — Retry later", comment: "The registry answered with an HTTP status Spex does not expect; {registry} is its display name, {status} the status, such as 429", values: { registry, status: String(status) } })
        : i18n._({ id: "{name}: {registry} answered {status} — Retry later", comment: "The registry answered with an HTTP status Spex does not expect when asked for the package {name}; {registry} is its display name, {status} the status, such as 429", values: { name, registry, status: String(status) } });
    }
    return null;
  }

  /** The reader's words for why a publish stopped (environments-10),
   * each with what to do where the registry's answer tells it. */
  private publishFailure(error: unknown, origin: string, name: string, version: string): string {
    if (!(error instanceof RegistryError)) return failurePhrase("publish", error);
    const registry = this.registryName(this.refusedAt(error, origin));
    const status = (error as { status?: unknown }).status;
    if (error.code === "orgs_unavailable") {
      return i18n._({ id: "Your orgs at {registry} could not be read — check the connection, then Retry", comment: "Refusal: the registry gave no answer listing the orgs this account may publish to; {registry} is its display name", values: { registry } });
    }
    if (error.kind === "forbidden") {
      return i18n._({ id: "{org} is not yours to publish to at {registry} — claim it at {url}, or publish under one of your orgs", comment: "Refusal of Publish: the registry refuses this account the package's org, a package name's first half; {registry} is the registry's display name", values: { org: name.split("/")[0]!, registry, url: `${this.refusedAt(error, origin)}/account/orgs?scope=registry` } });
    }
    if (error.kind === "rejected" && status === 409) {
      return i18n._({ id: "{name} {version} is already at {registry} — raise its version in meta.yaml, then Retry", comment: "Refusal of Publish: the registry holds this version already and never takes it twice; {registry} is the registry's display name", values: { name, version, registry } });
    }
    if (error.kind === "rejected" && status === 413) {
      return i18n._({ id: "{name} {version} is too large for {registry} — leave out what it does not need, then Retry", comment: "Refusal of Publish: the package is larger than the registry takes; {registry} is the registry's display name", values: { name, version, registry } });
    }
    return this.registryPhrase(error, registry) ?? failurePhrase("publish", error);
  }

  private shownConflicts(conflicts: readonly Conflict[], requests: Requests | null, git: EnvironmentGit): Conflict[] {
    return conflicts.map((conflict) => {
      const request = requests?.packages[conflict.name];
      return { ...conflict, requirements: conflict.requirements.map((entry) => ({ ...entry,
        requirement: request && isGitRequest(request) && entry.by === "spex.yaml" && entry.requirement.startsWith(`git ${request.git} at `)
          ? this.sourceText(entry.requirement, request.git, git) : entry.requirement,
      })) };
    });
  }

  private get store(): Store {
    return this.options.store;
  }

  /** The agents this device has, whose user-level folders receive global
   * exports (environments-16): each agent the folder table
   * names one of whose home folders stands in the user's home — such as
   * `~/.claude` for claude. An agent never used here gets no folder made
   * for it. */
  agents(): string[] {
    return Object.entries(AGENT_FOLDERS)
      .filter(([, folders]) => folders.homes.some((home) => existsSync(join(this.options.deviceHome, ...home.replace(/^~\//, "").split("/")))))
      .map(([agent]) => agent);
  }

  /** Every namespace the selected registry account may publish to,
   * independent of Space membership (DR-168); null without its registry
   * grant or where the registry gives no answer. */
  async publishableOrgs(key: string): Promise<RegistryOrg[] | null> {
    // A damaged manifest names no trusted registry; no service is asked.
    let target: ReturnType<typeof environmentRegistry>;
    try { target = this.registryOf(key); } catch { return null; }
    const { origin, remote } = this.registryAt(target.origin);
    if ((await this.tokenAt(origin)) === null) return null;
    return remote.orgs();
  }

  /** An explicit namespace selection is authoritative, unlike the
   * short best-effort authoring suggestion (environments-27). */
  async registryOrgs(key: string): Promise<RegistryOrg[]> {
    const target = this.registryOf(key);
    const { origin, remote } = this.registryAt(target.origin);
    if ((await this.tokenAt(origin)) === null) {
      throw new CoreError("invalid_request", i18n._({ id: "Sign in to {registry} to see your orgs", comment: "Refusal: listing the orgs this account may publish to needs a sign-in at the registry; {registry} is its display name. An org is a package name's first half", values: { registry: this.registryName(origin) } }));
    }
    const orgs = await remote.orgs(30_000);
    if (orgs === null) {
      throw new CoreError("invalid_request", i18n._({ id: "Your orgs at {registry} could not be read — check the connection, then Retry", comment: "Refusal: the registry gave no answer listing the orgs this account may publish to; {registry} is its display name", values: { registry: this.registryName(origin) } }));
    }
    return orgs;
  }

  /** The instance of an environment of these requests (environments-2,
   * DR-165): the `space` they name, else the home's default instance. */
  private instanceOfRequests(requests: Requests | null): string {
    return environmentInstance(requests, { origin: this.store.home.defaultInstance().origin, instances: this.store.home.instances() });
  }

  /** The instance a spex repository's environment shows its Git
   * sources' labels by (environments-29), read from `spex.yaml` as it
   * stands — the default instance where it names none or does not read,
   * for presentation alone: no registry, credential or publish follows
   * it. */
  private labelInstanceOf(key: string): string {
    const root = this.rootOf(key);
    let requests: Requests | null = null;
    try { requests = root !== null ? readRequestsAt(join(root, "spex.yaml"))?.requests ?? null : null; } catch { requests = null; }
    return this.instanceOfRequests(requests);
  }

  /** The requests of a spex repository's environment as `spex.yaml`
   * stands, null where absent; one that does not read — a `space` that
   * is no instance origin among its reasons (environments-2) — refuses
   * the command asking, never read as naming no instance; none while
   * this device holds no root for it (environments-26). */
  private requestsOf(key: string): Requests | null {
    this.assertMigrated(key);
    this.cloneDir(key);
    const root = this.rootOf(key);
    if (root === null) return null;
    try { return readRequestsAt(join(root, "spex.yaml"))?.requests ?? null; }
    catch (error) {
      // A search or publish needs the registry spex.yaml names.
      throw new CoreError("invalid_request", unreadablePhrase("spex.yaml", error));
    }
  }

  registryOf(key: string): ReturnType<typeof environmentRegistry> {
    return environmentRegistry(this.requestsOf(key), { origin: this.store.home.defaultInstance().origin, instances: this.store.home.instances() });
  }

  async setRegistry(key: string, origin: string): Promise<EnvironmentState> {
    origin = canonicalOrigin(origin);
    const { root } = this.environmentOf(key);
    await this.run(key, async () => {
      this.reformat(key);
      try { editOrigin(root, "registry", origin); }
      catch (error) {
        if (error instanceof RequestsError) throw new CoreError("invalid_request", unreadablePhrase("spex.yaml", error));
        if (error instanceof LockError) throw new CoreError("invalid_request", unreadablePhrase("spex.lock", error));
        if (error instanceof VersionConflictError) throw conflictError(error);
        throw error;
      }
    });
    this.announce(key);
    return this.state(key);
  }

  /** The `space` a new environment names where the core writes it
   * (environments-11): its placed instance's origin, independent
   * of each device's default; null for a local-only environment. */
  private spaceOf(placed: string | null): string | null {
    if (placed === null) return null;
    return canonicalOrigin(placed);
  }

  /** The library's client sets no time limit, so a stop ends every read
   * a registry is holding; an upload is left to finish within the stop's
   * bound (core-service-39). An answer is read whole, so one that breaks
   * off reads as a registry not reached (environments-101). */
  private readonly fetch: typeof fetch = async (input, init) => {
    const ask = this.options.fetch ?? fetch;
    if (init?.method === "PUT") return ask(input, init);
    const answer = await ask(input, { ...init, signal: init?.signal ? AbortSignal.any([this.stopping.signal, init.signal]) : this.stopping.signal });
    const body = await answer.arrayBuffer();
    return new Response(body.byteLength > 0 ? body : null, { status: answer.status, statusText: answer.statusText, headers: answer.headers });
  };

  /** The package registry: one client per origin for the run, each
   * using registry authority (environments-12). */
  private registryAt(origin: string): { origin: string; remote: RegistryClient } {
    const at = canonicalOrigin(origin);
    let registry = this.registries.get(at);
    if (!registry) {
      const remote = new RegistryClient({
        url: at,
        token: () => this.tokenAt(at),
        fetch: this.fetch,
      });
      registry = { origin: at, remote };
      this.registries.set(at, registry);
    }
    return registry;
  }

  private readonly registries = new Map<string, { origin: string; remote: RegistryClient }>();

  /** The registry account's access secret, kept current by its scoped
   * client (environments-12), independent of Space membership. */
  private async tokenAt(origin: string) {
    try {
      const token = await this.options.tokenFor(origin);
      this.unrenewed.delete(origin);
      return token;
    } catch (error) {
      const cause = (error as Error).cause;
      // Without a status there was no answer at all.
      if (cause instanceof HostError && cause.kind === "unreachable" && cause.status === null) this.unrenewed.add(origin);
      else this.unrenewed.delete(origin);
      throw error;
    }
  }

  /** The registries whose last sign-in renewal reached no registry: the
   * client reports the call it was for without that cause. */
  private readonly unrenewed = new Set<string>();

  /** Install from the lock's exact registry provenance, never from
   * collaboration membership (environments-7). */
  private installRegistries(target: ReturnType<typeof environmentRegistry>, source: RegistrySourceLock): RegistrySource[] {
    const order = installRegistryOrder(target.origin, source.registry, []);
    return order.map((entry) => "origin" in entry ? this.registryAt(entry.origin).remote : unaskedRegistry(entry.unasked));
  }

  private cloneState(key: string): CloneState {
    let state = this.clones.get(key);
    if (!state) {
      state = { key, running: new Set(), unresolved: null, error: null, refused: null, publishError: null, unexported: null };
      this.clones.set(key, state);
    }
    return state;
  }

  private cloneDir(key: string): string {
    const repository = this.store.repository(key);
    if (!repository) throw this.unavailable(key);
    return repository.dir;
  }

  private unavailable(key: string): CoreError {
    return new CoreError("not_found", i18n._({
      id: "The records of {name} are not on this computer — Open here first",
      comment: "Refusal: package work asked of a project whose records Spex does not hold here; {name} is the project's name. 'Open here' is the project's control on the Space surface",
      values: { name: shownName(key) },
    }));
  }

  /** The working folder paired with a spex repository on this device. */
  workingFolder(key: string): string | null {
    return this.store.home.folderOf(key)?.path ?? null;
  }

  private isOwn(key: string): boolean {
    return key === this.store.home.own();
  }

  /** The folder a request's `path` is relative to on this device
   * (environments-2): the global records repository, where its `spex.yaml` is
   * and which syncs to every device; else the paired working folder;
   * null where none is paired. */
  pathRoot(key: string): string | null {
    if (this.isOwn(key)) return this.store.repository(key)?.dir ?? null;
    return this.workingFolder(key);
  }

  /** The environment's root on this device (environments-26), holding
   * its `spex.yaml` and `spex.lock` and, under `.spex/`, what is
   * installed: the global records repository, else the paired working folder
   * while it stands; null where this device holds none, so a project
   * whose working folder is missing here has no environment here. */
  rootOf(key: string): string | null {
    const root = this.pathRoot(key);
    return root !== null && isDirectory(root) ? root : null;
  }

  /** The refusal of a command on an environment with no root here
   * (environments-15). */
  private noRoot(key: string): CoreError {
    return new CoreError("not_found", this.noFolderPhrase(key));
  }

  /** The reader's words for a project whose folder this computer does
   * not hold (core-service-145): the folder it had, gone, chosen again;
   * none yet, the project opened here first. */
  private noFolderPhrase(key: string): string {
    const name = shownName(key);
    const path = this.workingFolder(key);
    return path !== null
      ? i18n._({ id: "The folder of {name} is missing at {path} — choose its folder, then Retry", comment: "Refusal: package work in a project whose project folder is gone from where Spex last found it; {name} is the project's name, {path} that folder", values: { name, path } })
      : i18n._({ id: "{name} has no project folder on this computer — Open here first", comment: "Refusal: package work in a project not opened on this computer, so its spex.yaml has no folder here; 'Open here' is the project's control on the Space surface", values: { name } });
  }

  /** A command's environment: its clone, refused `not_found` where the
   * key names none on this device, and its root, refused the same way
   * where this device holds none (environments-15). */
  private environmentOf(key: string): { root: string } {
    this.assertMigrated(key);
    this.cloneDir(key);
    const root = this.rootOf(key);
    if (root === null) throw this.noRoot(key);
    return { root };
  }

  /** The former installed trees of a clone (DR-165): `packages/` and
   * `skills/`, which an install under the root's `.spex/` replaces and
   * removes as garbage collection once `.spex/` stands, its failure
   * reported and never failing the install (environments-7). */
  private removeFormerTrees(dir: string, root: string): void {
    if (!existsSync(installedDir(root))) return;
    for (const name of ["packages", "skills"]) {
      const former = join(dir, name);
      if (!existsSync(former)) continue;
      try { removeTree(former); }
      catch (error) { console.error(`spex: installed files stand; the former tree ${former} could not be removed: ${error instanceof Error ? error.message : String(error)}`); }
    }
  }

  // -- a new environment (environments-11) ------------------------------------

  /** A project's environment at its pairing where the working folder
   * holds no `spex.yaml` (storage-6): one naming the instance the spex
   * repository is placed at as `space`, wherever it has one, and
   * requesting nothing — the default playbooks are global, requested
   * once when the home is made (environments-11, environments-2,
   * DR-170, DR-176). */
  prepareProject(root: string, key: string): boolean {
    return prepareProjectEnvironment(root, this.spaceOf(this.options.placedAt(key)));
  }

  /** A legacy input permits reset only if the other file is absent,
   * readable or itself legacy. Keep the versions of the bytes checked. */
  private resetVersions(key: string, root: string) {
    if (!this.isOwn(key) || this.migrationBlocked.has(key)) return null;
    let earlier = false;
    const inspect = (file: string, parse: (text: string) => unknown) => {
      const { bytes, version } = readVersioned(join(root, file));
      if (bytes === null) return null;
      const text = bytes.toString("utf8");
      try { parse(text); }
      catch (error) {
        if (!earlierInput(error)) throw error;
        earlier = true;
      }
      return { text, version };
    };
    try {
      const requests = inspect("spex.yaml", parseRequests);
      const lock = inspect("spex.lock", parseLock);
      return earlier ? { requests, lock } : null;
    } catch { return null; }
  }

  /** The reset explanation while the global environment can be reset,
   * else null (environments-9). */
  globalReset(): string | null {
    const key = this.store.home.own();
    const root = this.rootOf(key);
    return root !== null && this.resetVersions(key, root) ? resetExplanation() : null;
  }

  /** Resolve a new home's requests alone before replacing either input,
   * then use the ordinary installer (playbook-library-129). */
  async reset(key: string): Promise<void> {
    if (this.stopped) throw stoppingError();
    const { root } = this.environmentOf(key);
    const versions = this.resetVersions(key, root);
    if (!versions) throw new CoreError("invalid_request", i18n._({
      id: "Only an earlier-format global environment can be reset.",
      comment: "The reader requested a reset after the global environment changed, or for a project.",
    }));
    const text = defaultRequests(this.spaceOf(this.options.placedAt(key)));
    const requests = parseRequests(text);
    await this.run(key, async (step) => {
      step("resolving");
      try {
        const result = await resolve({ requests, requestsText: text, registry: this.registryAt(PUBLIC_REGISTRY_ORIGIN).remote, pathRoot: root, confined: true, git: this.git });
        if (!result.ok) throw new Error(this.conflictPhrase(result.conflicts));
        if (this.stopped) throw stoppingError();
        this.keepReplaced(versions);
        writePair(root, versions.requests, text, versions.lock, serializeLock(result.lock));
      } catch (error) {
        if (this.stopped) throw stoppingError();
        if (error instanceof VersionConflictError) throw conflictError(error);
        if (error instanceof CoreError) throw error;
        throw new CoreError("invalid_request", i18n._({
          id: "Could not reset to default playbooks: {cause}",
          comment: "The global reset failed before installation. The cause comes from the library or filesystem.",
          values: { cause: error instanceof RegistryError ? await this.failure("resolve", error, this.gitOf(key, requests), requests, PUBLIC_REGISTRY_ORIGIN) : error instanceof Error ? error.message : String(error) },
        }));
      }
    });
    void this.settle(key, "install", false).catch(() => {});
  }

  /** Keep the inputs a reset replaces, which may name the reader's own
   * packages and stand nowhere else (playbook-library-129). */
  private keepReplaced(files: { requests: { text: string } | null; lock: { text: string } | null }): void {
    const dir = join(this.store.dir, "local", "environment-reset", String(Date.now()));
    makePrivateDirectory(dir);
    if (files.requests) writeVersionedBytes(join(dir, "spex.yaml"), files.requests.text, null);
    if (files.lock) writeVersionedBytes(join(dir, "spex.lock"), files.lock.text, null);
  }

  /** At start, before the core admits clients: move every project's
   * environment its clone still holds into its working folder
   * (storage-24), make the global environment where the home holds none,
   * collect the store over the locks then standing and replace a global
   * request for `sublang/playbooks`, so no conversation of a client's
   * loses the tree it runs from (environments-102). The global
   * environment requests the default playbooks once, when the home is
   * made, and never again once it stands, so a removal stands; a
   * project's working folder holding no `spex.yaml` holds no environment
   * until its pairing writes one (environments-11, storage-6). */
  async prepare(): Promise<void> {
    this.migrate(null);
    for (const { key } of this.store.listRepositories()) this.reformat(key);
    const own = this.store.home.own();
    const root = this.rootOf(own);
    if (root !== null && !this.migrationBlocked.has(own)) {
      try { prepareGlobalEnvironment(root, this.spaceOf(this.options.placedAt(own))); }
      catch (error) {
        this.cloneState(own).unresolved = {
          requests: fileVersion(join(root, "spex.yaml")), lock: fileVersion(join(root, "spex.lock")),
          conflicts: null, error: failurePhrase("resolve", error), refused: null,
        };
      }
    }
    // Collecting the store is garbage collection: its failure is
    // reported and never fails the start (environments-52).
    try { this.collect(); }
    catch (error) { console.error(`spex: the store was not collected: ${error instanceof Error ? error.message : String(error)}`); }
    if (root !== null && !this.migrationBlocked.has(own)) await this.replaceAtStart(own, root);
  }

  /** Bring a project's environment to format 2 where it requests
   * nothing (environments-107); the global one waits for its reset. A
   * file that cannot be read or written keeps its refusal, which the
   * state reports. Whether it wrote. */
  private reformat(key: string): boolean {
    const root = this.rootOf(key);
    if (root === null || this.isOwn(key) || this.migrationBlocked.has(key)) return false;
    try { return reformatEmpty(root); }
    catch (error) {
      console.error(`spex: the empty environment of ${key} stays in its earlier format: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  /** The replacement a start makes (environments-102), waited for ten
   * seconds at most: past them it writes nothing, while an installation
   * of what it wrote goes on. */
  private async replaceAtStart(key: string, root: string): Promise<void> {
    let replacement: Replacement | null;
    // The state reads the files itself and reports one that does not read.
    try { replacement = this.replacementOf(key, readRequestsAt(join(root, "spex.yaml")), readLockAt(join(root, "spex.lock"))); }
    catch { return; }
    if (replacement === null) return;
    const { origin } = this.registryOf(key);
    const limit = new AbortController();
    const timer = setTimeout(() => limit.abort(), this.options.replacementWaitMs ?? 10_000);
    const ended = new Promise<false>((resolve) => { limit.signal.addEventListener("abort", () => resolve(false), { once: true }); });
    const late = (): string => i18n._({ id: "{registry} did not answer in time", comment: "A start of Spex waits only some seconds for the registry; {registry} is its display name", values: { registry: this.registryName(origin) } });
    // The start's own client, so the limit ends what a registry is holding.
    const remote = new RegistryClient({ url: origin, token: () => this.tokenAt(origin), fetch: (input, init) => this.fetch(input, { ...init, signal: limit.signal }) });
    try {
      const replaced = await Promise.race([ended, this.run(key, async (step) => {
        await this.replacePlaybooks(key, root, replacement, remote, limit.signal, step);
        return true;
      })]);
      if (replaced) await Promise.race([ended, this.settle(key, "start", false)]);
      else this.keptOld(key, root, replacement, late());
    } catch (error) {
      this.keptOld(key, root, replacement, limit.signal.aborted ? late() : await this.replacementFailure(key, replacement, error, origin), error);
    } finally { clearTimeout(timer); }
  }

  /** At start, once the core admits clients: settle every environment
   * side by side, so one whose registry fails or holds its answer delays
   * neither the start nor another (environments-60). Each reports
   * through its state. */
  startup(): void {
    for (const { key } of this.store.listRepositories()) {
      this.settle(key, "start", false).catch((error: unknown) => {
        console.error(`spex: the environment of ${key} was not installed at start: ${error instanceof Error ? error.message : String(error)}`);
      });
    }
  }

  /** The environment migration (storage-24) over every spex repository
   * on this device, or over one project's at its pairing: its moves are
   * installed and exported by the settle that follows. */
  private readonly migrationBlocked = new Set<string>();

  private migrationError(): CoreError {
    return new CoreError("conflict", i18n._({ id: "Moving spex.yaml and spex.lock into the project folder did not finish — restore the two files, then restart Spex", comment: "Package work refused while the one-time move of a project's spex.yaml and spex.lock from its records into its project folder stopped part way; restoring them as they were before, or as the move planned, and restarting Spex finishes it" }));
  }

  private assertMigrated(key: string): void {
    if (this.migrationBlocked.has(key)) throw this.migrationError();
  }

  private migrate(key: string | null): void {
    const own = this.store.home.own();
    const repositories: MigratedRepository[] = [];
    for (const repository of this.store.listRepositories()) {
      if (key !== null && repository.key !== key) continue;
      const isOwn = repository.key === own;
      let instance: string | null = null;
      try { instance = this.options.placedAt(repository.key); } catch { instance = null; }
      repositories.push({ key: repository.key, clone: repository.dir, own: isOwn, folder: isOwn ? null : this.workingFolder(repository.key), instance });
    }
    const report = (repository: string, blocked: boolean): void => {
      const message = this.migrationError().message;
      if (blocked) {
        this.migrationBlocked.add(repository);
        this.cloneState(repository).error = message;
        this.cloneState(repository).refused = null;
      } else {
        this.migrationBlocked.delete(repository);
        if (this.cloneState(repository).error === message) this.cloneState(repository).error = null;
      }
    };
    try { migrateEnvironments(this.store.dir, repositories, { report }); }
    catch (error) {
      for (const repository of repositories) report(repository.key, true);
      console.error(`spex: the environment migration stopped: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Remove store entries no lock on this device selects (environments-52):
   * each environment's at its root, and the lock a project's clone still
   * holds until its working folder is paired here (storage-24). */
  collect(): void {
    // A partially retired source may survive only in its retained plan.
    if (this.migrationBlocked.size) return;
    const locks: Lock[] = [];
    for (const repository of this.store.listRepositories()) {
      const root = this.rootOf(repository.key);
      const files = new Set([...(root !== null ? [join(root, "spex.lock")] : []), join(repository.dir, "spex.lock")]);
      for (const file of files) {
        try {
          const lock = readLockSync(file);
          if (lock) locks.push(lock);
        } catch { /* an unreadable lock keeps nothing it might select: skip collecting */ return; }
      }
    }
    this.contentStore.gc(lockStoreKeys(locks));
  }

  // -- operations -------------------------------------------------------------

  /** Run one operation on a clone now, beside any already running: the
   * set tracks it for progress and for stop, never for admission. */
  private run<T>(key: string, work: (step: (busy: Busy) => void) => Promise<T>): Promise<T> {
    if (this.migrationBlocked.has(key)) return Promise.reject(this.migrationError());
    const state = this.cloneState(key);
    const operation: Operation = { busy: null };
    state.running.add(operation);
    const step = (busy: Busy): void => { operation.busy = busy; this.announce(state.key); };
    let done: Promise<T>;
    try { done = work(step); } catch (error) { done = Promise.reject(error); }
    const settled = done.then(() => undefined, () => undefined).then(() => {
      state.running.delete(operation);
      this.operations.delete(settled);
      this.announce(state.key);
    });
    this.operations.add(settled);
    return done;
  }

  /** The step of the latest operation still running on a clone. */
  private busyOf(key: string): Busy | null {
    const running = [...(this.clones.get(key)?.running ?? [])].reverse();
    return running.find((operation) => operation.busy !== null)?.busy ?? null;
  }

  /** Broadcast a clone's state (environments-17). */
  announce(key: string): void {
    if (this.stopped || !this.store.repository(key)) return;
    try {
      this.options.broadcast(key, this.state(key));
    } catch (error) {
      console.error(`spex: the environment of ${key} could not be read: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Resolve where the mode or the clone needs it, write the lock,
   * install and export (environments-5, environments-7, environments-8).
   * Errors land in the clone's state; with `strict` they are thrown too,
   * and `progress` records what was written before.
   */
  settle(key: string, mode: SettleMode, strict: boolean, progress?: SettleProgress): Promise<void> {
    if (this.migrationBlocked.has(key)) return strict ? Promise.reject(this.migrationError()) : Promise.resolve();
    // No work starts once the manager stops; a strict caller is told.
    if (this.stopped) return strict ? Promise.reject(stoppingError()) : Promise.resolve();
    return this.run(key, (step) => this.settleNow(key, mode, strict, step, progress));
  }

  /** An operation overtaken by a change of the files it read writes
   * nothing more, and its refusal is its own outcome alone: a strict
   * caller has it as its reply, "changed meanwhile, retry", and the
   * state, read from the files, records no failure (DR-111). */
  private overtaken(error: VersionConflictError, strict: boolean): void {
    if (strict) throw conflictError(error);
  }

  /** A stop ended the request an operation waited on: no failure of the
   * environment's, and a strict caller is told (environments-35). */
  private interrupted(strict: boolean): void {
    if (strict) throw stoppingError();
  }

  /** The input file an operation read that no longer holds the bytes it
   * read, if any: a failure met meanwhile is obsolete, never recorded
   * over what a later operation left (environments-5, environments-7). */
  private changedSince(requestsPath: string, requestsVersion: FileVersion, lockPath: string, lockVersion: FileVersion): VersionConflictError | null {
    if (fileVersion(requestsPath) !== requestsVersion) return new VersionConflictError(requestsPath);
    if (fileVersion(lockPath) !== lockVersion) return new VersionConflictError(lockPath);
    return null;
  }

  /** The replacement the global environment's files call for: a registry
   * request for `sublang/playbooks` beside a current lock
   * (environments-102); null where they call for none. */
  private replacementOf(key: string, read: ReturnType<typeof readRequestsAt>, locked: ReturnType<typeof readLockAt>): Replacement | null {
    const next = this.isOwn(key) && read && locked ? replacedRequests(read) : null;
    if (!next) return null;
    // A folder that does not read is a full resolution's to report.
    try { if (stalePhrases(locked!.lock, read!.text, this.pathRoot(key))) return null; } catch { return null; }
    return { read: read!, locked: locked!, next };
  }

  /**
   * Put the default playbooks in place of `sublang/playbooks`
   * (environments-102): they alone are resolved, beside every other
   * package as locked, and both files are written at once when every file
   * they add is on this device, so a registry failing part way leaves the
   * old package running. The registry is asked side by side, to stay
   * within the start's wait. Writes nothing once `ended`.
   */
  private async replacePlaybooks(key: string, root: string, { read, locked, next }: Replacement, remote: RegistrySource, ended: AbortSignal, step: (busy: Busy) => void): Promise<void> {
    step("resolving");
    const { [BUILTIN_PACKAGE_NAME]: old, ...kept } = locked.lock.packages;
    if (old?.requiredBy.length) throw new KeptPackageError(old.requiredBy);
    const registry = sharedSource(remote, kept);
    // One already held from Git is held at its commit, wherever its branch is.
    const wanted = Object.entries(next.requests.packages).filter(([name]) => DEFAULT_PLAYBOOKS.includes(name)).map(([name, request]) => {
      const source = kept[name]?.source;
      return [name, source && isGitSource(source) ? { ...request, rev: source.commit } : request] as const;
    });
    const git = this.gitOf(key, next.requests);
    const resolved = (packages: Requests["packages"]) => resolve({
      requests: { ...next.requests, packages }, registry, pathRoot: this.pathRoot(key), confined: true, git: this.git, gitCredential: git.credential, previous: locked.lock,
    });
    // Each alone first: the resolution of all then finds every answer here.
    await Promise.allSettled(wanted.map(([name, request]) => resolved({ [name]: request })));
    const result = await resolved(Object.fromEntries(wanted));
    const refuse = (conflicts: readonly Conflict[]): never => {
      const names = conflicts.flatMap((conflict) => [conflict.name, ...conflict.requirements.map(({ by }) => by)]).filter((name) => kept[name]);
      throw names.length > 0
        // A default playbook kept is one another package requires.
        ? new KeptPackageError(names.flatMap((name) => next.added.includes(name) ? kept[name]!.requiredBy : [name]))
        : new Error(this.conflictPhrase(conflicts));
    };
    if (!result.ok) return refuse(result.conflicts);
    const packages = { ...result.lock.packages };
    for (const [name, resolution] of Object.entries(kept)) {
      packages[name] = { ...resolution, requiredBy: [...new Set([...resolution.requiredBy, ...packages[name]?.requiredBy ?? []])].sort() };
    }
    const conflicts = publicNameConflicts(packages, next.requests, true);
    if (conflicts.length > 0) refuse(conflicts);
    await Promise.all(Object.entries(packages).filter(([name]) => !kept[name]).map(([name, resolution]) => this.fetchRelease(registry, name, resolution)));
    ended.throwIfAborted();
    writePair(root, read, next.text, locked, serializeLock({ ...locked.lock, requests: requestsDigest(next.text), packages }));
    this.cloneState(key).unresolved = null;
  }

  /** Every file of a registry release into the store, verified by its
   * digest, so an install needs no registry for it. */
  private async fetchRelease(registry: RegistrySource, name: string, resolution: Lock["packages"][string]): Promise<void> {
    const { source } = resolution;
    const missing = resolution.files.filter((file) => !this.contentStore.has(file.sha256));
    if (missing.length === 0 || !isRegistrySource(source)) return;
    const { data } = unpackRelease(await registry.archive(name, source.version), name.split("/")[1]!);
    for (const file of missing) {
      this.contentStore.put(data.get(file.path) ?? await registry.file(name, source.version, file.path), file.sha256, `${name} ${file.path}`);
    }
  }

  /** The reader's words for why a replacement failed. */
  private replacementFailure(key: string, { next }: Replacement, error: unknown, origin: string): Promise<string> | string {
    return error instanceof KeptPackageError ? error.message : this.failure("resolve", error, this.gitOf(key, next.requests), next.requests, origin);
  }

  /** Record a replacement that failed as a failed resolution while both
   * files stand as read (environments-14), and return its words. */
  private keptOld(key: string, root: string, { read, locked }: Replacement, cause: string, error?: unknown): string {
    // Records a sync brought may never have installed the old package here.
    const phrase = !installedPackages(root, locked.lock).has(BUILTIN_PACKAGE_NAME) ? cause : i18n._({
      id: "{cause}. The installed sublang/playbooks keeps running until Spex next starts or you choose Update.",
      comment: "The retired package sublang/playbooks could not be replaced by the seven default playbooks yet; {cause} says why. Update is the control beside Add… in the heading above this message",
      values: { cause },
    });
    if (!this.changedSince(join(root, "spex.yaml"), read.version, join(root, "spex.lock"), locked.version)) {
      this.cloneState(key).unresolved = { requests: read.version, lock: locked.version, conflicts: null, error: phrase, refused: refusedBy(error) };
    }
    return phrase;
  }

  private async settleNow(key: string, mode: SettleMode, strict: boolean, step: (busy: Busy) => void, progress?: SettleProgress): Promise<void> {
    const dir = this.store.repository(key)?.dir;
    // A clone gone has nothing to settle; a strict caller is refused.
    if (!dir || !existsSync(dir)) {
      if (strict) throw this.unavailable(key);
      return;
    }
    // No root here, nothing installs: a strict caller is refused
    // (environments-15, environments-26).
    const root = this.rootOf(key);
    if (root === null) {
      if (strict) throw this.noRoot(key);
      return;
    }
    const state = this.cloneState(key);
    let envGit = this.gitOf(key);
    const pathRoot = this.pathRoot(key);
    const requestsPath = join(root, "spex.yaml");
    const lockPath = join(root, "spex.lock");
    let read: ReturnType<typeof readRequestsAt> = null;
    let locked: ReturnType<typeof readLockAt>;
    let reading: "spex.yaml" | "spex.lock" = "spex.yaml";
    try {
      read = readRequestsAt(requestsPath);
      reading = "spex.lock";
      locked = readLockAt(lockPath);
    } catch (error) {
      // The state reads the files itself and reports the refusal while
      // it holds.
      this.announce(state.key);
      if (strict) throw new CoreError("invalid_request", unreadablePhrase(reading, error));
      return;
    }
    // No requests and no lock: nothing to install, and no exports to keep;
    // a strict caller, which requested a package, finds them gone.
    if (read === null && locked === null) {
      if (strict) this.overtaken(new VersionConflictError(requestsPath), true);
      return;
    }
    let lock = locked?.lock ?? null;
    let lockVersion: FileVersion = locked?.version ?? null;
    // Package service follows registry alone, with the public default;
    // collaboration is retained only for Git-source brokerage.
    envGit = this.gitOf(key, read?.requests ?? null);
    const target = environmentRegistry(read?.requests ?? null, { origin: this.store.home.defaultInstance().origin, instances: this.store.home.instances() });
    const registry = this.registryAt(target.origin).remote;
    const needsResolve = mode === "resolve" || (mode !== "install" && lock === null && read !== null);
    // Update replaces the retired package first and by itself, so another
    // package's failure keeps no home from it (environments-102).
    const replacement = mode === "resolve" ? this.replacementOf(key, read, locked) : null;
    if (replacement) {
      let replaced = true;
      try {
        await this.replacePlaybooks(key, root, replacement, registry, this.stopping.signal, step);
      } catch (error) {
        if (this.stopped) return this.interrupted(strict);
        if (this.unreached(error, target.origin) && this.needsSettle(key)) this.repeat(state, true);
        const cause = await this.replacementFailure(key, replacement, error, target.origin);
        const changed = this.changedSince(requestsPath, replacement.read.version, lockPath, lockVersion);
        if (changed) return this.overtaken(changed, strict);
        // One a kept package prevents is left to the resolution below.
        replaced = false;
        if (!(error instanceof KeptPackageError)) {
          const phrase = this.keptOld(key, root, replacement, cause, error);
          if (strict) throw new CoreError("invalid_request", phrase);
          return;
        }
      }
      if (replaced) {
        await this.settleNow(key, "install", false, step, progress);
        return this.settleNow(key, "resolve", strict, step, progress);
      }
    }
    if (needsResolve && read !== null) {
      step("resolving");
      // The default playbooks take the retired package's place in what is
      // resolved, and in `spex.yaml` once it succeeds (environments-99).
      const asked = (this.isOwn(key) ? replacedRequests(read) : null) ?? read;
      // A version index the registry refused reads as no version; the
      // names it refused are noted, so a resolution finding no version
      // for them says they were refused (environments-14).
      const unread = new Set<string>();
      let result: Awaited<ReturnType<typeof resolve>>;
      try {
        result = await resolve({
          requests: asked.requests, requestsText: asked.text, registry: noteRefusals(registry, (name, refusal) => { if (grantRefusal(refusal) && !lacksRetired(refusal)) unread.add(name); }), pathRoot, confined: this.isOwn(key), git: this.git, gitCredential: envGit.credential,
          // A package resolving to the release its lock records keeps the
          // registry recorded there (environments-5).
          ...(locked ? { previous: locked.lock } : {}),
        });
      } catch (error) {
        if (this.stopped) return this.interrupted(strict);
        const unreached = this.unreached(error, target.origin);
        // Beside a lock the repeated attempt installs, and resolves nothing.
        if (unreached && this.needsSettle(state.key)) this.repeat(state, true);
        const phrase = await this.failure("resolve", error, envGit, asked.requests, target.origin, unreached && locked === null);
        const changed = this.changedSince(requestsPath, read.version, lockPath, lockVersion);
        if (changed) return this.overtaken(changed, strict);
        if (!unreached && locked === null) this.repeat(state, false);
        state.unresolved = { requests: read.version, lock: lockVersion, conflicts: null, error: phrase, refused: refusedBy(error) };
        if (strict) throw new CoreError("invalid_request", phrase);
        return;
      }
      if (!result.ok) {
        // A no-solution found for files changed since is no outcome.
        const changed = this.changedSince(requestsPath, read.version, lockPath, lockVersion);
        if (changed) return this.overtaken(changed, strict);
        if (locked === null) this.repeat(state, false);
        const hint = (await this.signedInAtRegistry(target.origin)) === false
          ? i18n._({ id: "Sign in to {registry} to see private versions", comment: "No version fits every package while signed out at the registry, whose private versions Spex cannot see; {registry} is its display name", values: { registry: this.registryName(target.origin) } })
          : null;
        const refused = result.conflicts.map((conflict) => conflict.name).filter((name) => unread.has(name));
        state.unresolved = { requests: read.version, lock: lockVersion, conflicts: result.conflicts, error: hint, refused: hint !== null && refused.length > 0 ? refused : null };
        if (strict) throw new CoreError("invalid_request", this.conflictPhrase(this.shownConflicts(result.conflicts, asked.requests, envGit)));
        return;
      }
      // The lock is written only while `spex.yaml` stands as resolved and
      // the lock as read, both checked at the instant of the write.
      try {
        if (asked !== read) {
          const text = serializeLock(result.lock);
          writePair(root, read, asked.text, locked, text);
          read = { ...asked, version: sha256(Buffer.from(asked.text)) };
          lockVersion = sha256(Buffer.from(text));
        } else {
          if (fileVersion(requestsPath) !== read.version) throw new VersionConflictError(requestsPath);
          lockVersion = sha256(await writeLock(lockPath, result.lock, lockVersion));
        }
      } catch (error) {
        if (error instanceof VersionConflictError) return this.overtaken(error, strict);
        const phrase = await this.failure("resolve", error, envGit, asked.requests, target.origin);
        if (locked === null) this.repeat(state, false);
        state.unresolved = { requests: read.version, lock: lockVersion, conflicts: null, error: phrase, refused: null };
        if (strict) throw new CoreError("invalid_request", phrase);
        return;
      }
      if (progress) progress.lockWritten = true;
      if (!this.changedSince(requestsPath, read.version, lockPath, lockVersion)) state.unresolved = null;
      lock = result.lock;
    }
    if (lock === null) return;
    // This version of the lock is the one an install was last attempted
    // from: a use's read installs only a lock other than it
    // (environments-26), so a failing install is not retried by a read.
    state.usedLock = lockVersion;
    step("installing");
    let obsolete: VersionConflictError | null = null;
    let altered = mode !== "start" || needsResolve;
    // Why the installer left `sublang/playbooks` out, which it does not say.
    let unserved: RegistryError | undefined;
    try {
      const report = await install({
        root,
        lock,
        lockVersion,
        store: this.contentStore,
        cache: this.cacheDir,
        registry,
        registries: (source) => this.installRegistries(target, source)
          .map((remote) => noteRefusals(remote, (name, refusal) => { if (name === BUILTIN_PACKAGE_NAME) unserved ??= refusal; })),
        git: this.git,
        gitCredential: envGit.credential,
        pathRoot,
        confined: this.isOwn(key),
        requestsText: read?.text ?? null,
        engine: installEngine(this.options.modulePaths),
      });
      if (progress && report.installed.length > 0) progress.installed = true;
      altered ||= !report.unchanged;
      // A module kept carrying the engine it was bundled with runs on
      // that engine, not the app's: the install says so and goes on
      // (playbook-library-46).
      for (const kept of report.engineKept) console.error(`spex: ${kept.module} keeps the playbook engine it was bundled with: ${kept.reason}`);
      // A stale lock installs nothing and exports nothing: the state's
      // stale phrases say an Update is needed (environments-7),
      // and an awaiting caller is refused with them.
      if (report.stale) {
        // A stale report on files changed since is no outcome either.
        const changed = this.changedSince(requestsPath, read?.version ?? null, lockPath, lockVersion);
        if (changed) return this.overtaken(changed, strict);
        if (strict) {
          let current: string | null = null;
          try { current = readRequestsAt(requestsPath)?.text ?? null; } catch { /* unreadable reads as changed */ }
          throw new CoreError("invalid_request", i18n._({
            id: "{changes} — Update first",
            comment: "Refusal of Install: spex.lock no longer matches what it was written from, so nothing installs until Update; {changes} is the stale report, such as \"spex.yaml changed\"",
            values: { changes: listed(stalePhrases(lock, current, pathRoot) ?? report.stale) },
          }));
        }
        return;
      }
      // Exports derive from the installed tree and its lock: written only
      // while both still stand as this install left them, so no export
      // mixes two locks (environments-8).
      if (fileVersion(lockPath) !== lockVersion) throw new VersionConflictError(lockPath);
      if (this.notInstalled(root, lock).some((name) => !report.left?.includes(name))) throw new VersionConflictError(installedDir(root));
      // Its clone may have moved meanwhile, a project's files staying in
      // its working folder (environments-60).
      const exportedTo = this.workingFolder(state.key);
      const exported = await this.exportNow(root, state.key, lock, exportedTo);
      this.removeFormerTrees(dir, root);
      state.unexported = exported.skipped.length > 0 || exported.missing.length > 0
        ? { folder: exportedTo, skipped: exported.skipped, missing: exported.missing }
        : null;
      // The new tree stands even where the installer left one out.
      const left = report.left?.[0];
      if (left === undefined) unserved = undefined;
      const own = this.isOwn(key);
      const requiredBy = left === undefined ? [] : lock.packages[left]!.requiredBy;
      const lacking = left !== undefined && (unserved === undefined || lacksRetired(unserved));
      const unreached = left !== undefined && !lacking && this.unreached(unserved, target.origin);
      if (unreached) this.repeat(state, true);
      const phrase = left === undefined ? null
        : lacking ? this.retired(requiredBy, own, this.registryName(unserved ? this.refusedAt(unserved, target.origin) : target.origin), `${left} ${resolutionVersion(lock.packages[left]!)}`)
          : await this.failure("install", unserved, envGit, read?.requests, target.origin, unreached);
      obsolete = this.changedSince(requestsPath, read?.version ?? null, lockPath, lockVersion);
      if (!obsolete) {
        if (!unreached) this.repeat(state, false);
        state.error = phrase;
        state.refused = refusedBy(unserved);
        state.publishError = null;
      }
    } catch (error) {
      // The stale lock's refusal above is the strict caller's reply alone.
      if (error instanceof CoreError) throw error;
      if (error instanceof VersionConflictError) return this.overtaken(error, strict);
      if (this.stopped) return this.interrupted(strict);
      const unreached = this.unreached(error, target.origin);
      if (unreached) this.repeat(state, true);
      const phrase = await this.failure("install", error, envGit, read?.requests, target.origin, unreached);
      const changed = this.changedSince(requestsPath, read?.version ?? null, lockPath, lockVersion);
      if (changed) return this.overtaken(changed, strict);
      if (!unreached) this.repeat(state, false);
      state.error = phrase;
      state.refused = refusedBy(error);
      if (strict) throw new CoreError("invalid_request", state.error);
      return;
    }
    if (altered) this.options.changed?.(state.key);
    if (obsolete) this.overtaken(obsolete, strict);
    else if (strict && state.error) throw new CoreError("invalid_request", state.error);
  }

  /** The registry and Git sources of a lock not installed as it locks
   * them under the root's `.spex/`. */
  private notInstalled(root: string, lock: Lock): string[] {
    const installed = installedPackages(root, lock);
    return Object.entries(lock.packages).filter(([name, { source }]) => !isPathSource(source) && !installed.has(name)).map(([name]) => name);
  }

  /** Export the installed environment into its root's `.spex/skills/`,
   * its working folder and, for the global environment, your agents' home folders
   * (environments-8). */
  private exportNow(root: string, key: string, lock: Lock, workingFolder: string | null): Promise<ExportReport> {
    return exportEnvironment({
      root,
      lock,
      workingFolder,
      pathRoot: this.pathRoot(key),
      userHome: this.isOwn(key) ? this.options.userHome : null,
      agents: this.agents(),
    });
  }

  private conflictPhrase(conflicts: readonly Conflict[]): string {
    return i18n._({
      id: "No version fits every package: {conflicts} — change or remove one",
      comment: "Refusal of Add, Remove or Update: no versions satisfy every requirement; {conflicts} names each package with what asks for which versions, such as \"acme/kit (spex.yaml: ^2.0.0, acme/app: ^1.0.0)\"",
      values: {
        conflicts: listed(conflicts.map((conflict) => `${conflict.name} (${conflict.requirements.map((entry) => `${entry.by}: ${entry.requirement}`).join(", ")})`)),
      },
    });
  }

  /** The refusal a request earns before any write (environments-15),
   * a request by path in the global environment checked against
   * what stands at its path in the clone (environments-32). */
  private async refuseRequest(key: string, name: string, request: Request): Promise<void> {
    // A folder leading out of the one it is relative to is said with
    // what to do, ahead of the library's own words for it.
    if (isPathRequest(request) && typeof request.path === "string" && !isInsidePath(request.path)) throw this.outside(request.path, this.isOwn(key));
    const issues = requestIssues(name, request);
    if (issues.length > 0) throw new CoreError("invalid_request", listed(issues.map((issue) => issue.message)));
    await this.refusePath(key, request);
  }

  /** A request by path's own refusals (environments-15): no path root
   * here, a path outside it, or one the global records repository refuses. */
  private async refusePath(key: string, request: Request): Promise<void> {
    if (!isPathRequest(request)) return;
    const root = this.pathRoot(key);
    if (root === null) throw new CoreError("invalid_request", this.noFolderPhrase(key));
    const own = this.isOwn(key);
    const inside = relative(resolvePath(root), resolvePath(root, request.path));
    if (!isInsidePath(request.path) || inside.startsWith("..") || isAbsolute(inside)) throw this.outside(request.path, own);
    if (!own) return;
    let issue = ownPathIssue(root, request.path);
    // A folder standing there already is checked whole, its release's
    // files where it holds one.
    const folder = resolvePath(root, request.path);
    if (!issue && isDirectory(folder)) {
      const files = existsSync(join(folder, "meta.yaml")) ? (await listReleaseFiles(folder)).files.map((file) => file.path) : [];
      issue = ownFolderIssue(root, request.path, files);
    }
    if (issue) throw new CoreError("invalid_request", confinedPhrase(request.path, issue));
  }

  /** A path that leads out of the folder requests by path are relative to. */
  private outside(path: string, own: boolean): CoreError {
    return new CoreError("invalid_request", own
      ? i18n._({
        id: "{path} is outside your Personal records — pick a folder inside them",
        comment: "Refusal: a Personal package added or published from a folder names one outside what Spex keeps for you alone",
        values: { path },
      })
      : i18n._({
        id: "{path} is outside the project folder — pick a folder inside it",
        comment: "Refusal: a package added or published from a folder names one outside the project folder",
        values: { path },
      }));
  }

  /** Write `spex.yaml` under the version read, its refusals as replies:
   * the edit's own, or a conflict where the file changed meanwhile or
   * the clone is gone. */
  private async writeRequest(key: string, root: string, name: string, request: Request | null): Promise<void> {
    // Preflight is read-only and may outlive stop; admit and track only
    // the actual write so shutdown cannot finish while it still runs.
    if (this.stopped) throw stoppingError();
    await this.run(key, async () => {
      try { await setRequest(join(root, "spex.yaml"), name, request); }
      catch (error) {
        if (error instanceof RequestsError) throw new CoreError("invalid_request", unreadablePhrase("spex.yaml", error));
        if (error instanceof VersionConflictError) throw conflictError(error);
        throw error;
      }
    });
  }

  /** `environment.request` (environments-15): refused before any write;
   * written; then resolved and installed, the outcome broadcast. The
   * returned promise settles once installed; the reply does not wait. */
  async request(key: string, name: string | undefined, request: Request, strict = false): Promise<{ done: Promise<void> }> {
    if (strict && this.stopped) throw stoppingError();
    const { root } = this.environmentOf(key);
    const taken = await this.taken(key, name, request);
    if (taken.name === null) throw this.namesNone(request);
    await this.writeRequest(key, root, taken.name, request);
    this.announce(key);
    return { done: this.settle(key, "resolve", strict) };
  }

  /** A dry run of `environment.request` (environments-15): its
   * refusals, then the name it takes and the version its folder's
   * `meta.yaml` gives, nothing written. */
  async previewRequest(key: string, name: string | undefined, request: Request): Promise<{ name: string | null; version: string | null }> {
    this.environmentOf(key);
    return this.taken(key, name, request);
  }

  /** The name a request takes and the version its folder gives, after
   * its refusals (environments-15): the name sent, else — for a request
   * by path — the one its folder's `meta.yaml` gives, null where none
   * reads; a request from the registry or Git names its package. */
  private async taken(key: string, name: string | undefined, request: Request): Promise<{ name: string | null; version: string | null }> {
    const read = (): { name: string | null; version: string | null } => {
      const root = isPathRequest(request) ? this.pathRoot(key) : null;
      return root === null || !isPathRequest(request) ? { name: null, version: null } : folderManifest(resolvePath(root, request.path));
    };
    if (name !== undefined) {
      await this.refuseRequest(key, name, request);
      return { name, version: read().version };
    }
    if (!isPathRequest(request)) throw this.namesNone(request);
    await this.refusePath(key, request);
    const found = read();
    if (found.name !== null) await this.refuseRequest(key, found.name, request);
    return found;
  }

  /** A request naming no package whose folder names none either. */
  private namesNone(request: Request): CoreError {
    return new CoreError("invalid_request", isPathRequest(request)
      ? i18n._({
        id: "{path} holds no meta.yaml naming a package",
        comment: "Refusal: a package added by its folder names no package and the folder's meta.yaml names none either; {path} is the folder; keep meta.yaml as it is",
        values: { path: request.path },
      })
      : i18n._({
        id: "Name the package to add",
        comment: "Refusal: a package added from the registry or Git must be named, as org/name",
      }));
  }

  /** `environment.remove` (environments-15). */
  async remove(key: string, name: string, strict = false): Promise<{ done: Promise<void> }> {
    if (strict && this.stopped) throw stoppingError();
    const { root } = this.environmentOf(key);
    const current = readRequestsAt(join(root, "spex.yaml"));
    if (!current?.requests.packages[name]) {
      throw new CoreError("invalid_request", i18n._({
        id: "{name} is not in spex.yaml here",
        comment: "Refusal of Remove: the package is not one spex.yaml adds here, such as one another package requires",
        values: { name },
      }));
    }
    await this.writeRequest(key, root, name, null);
    this.announce(key);
    return { done: this.settle(key, "resolve", strict) };
  }

  /** Request a spec package unless it is requested so already: the
   * enabling path's first write (playbook-library-69). Returns whether
   * `spex.yaml` was written. */
  async ensureRequested(key: string, name: string, request: Request): Promise<boolean> {
    if (this.stopped) throw stoppingError();
    const { root } = this.environmentOf(key);
    await this.refuseRequest(key, name, request);
    let current: Request | undefined;
    try { current = readRequestsAt(join(root, "spex.yaml"))?.requests.packages[name]; }
    catch (error) { throw new CoreError("invalid_request", unreadablePhrase("spex.yaml", error)); }
    if (current !== undefined && toRequestValue(current) === toRequestValue(request)) return false;
    await this.writeRequest(key, root, name, request);
    this.announce(key);
    return true;
  }

  /** Resolve where the requests changed or no current lock stands, and
   * install, awaited, every failure thrown: the enabling path writes no
   * config before the module is there (playbook-library-69). What it
   * wrote before a failure stands, recorded in `progress`. */
  async installNow(key: string, requested: boolean, progress: SettleProgress): Promise<void> {
    this.cloneDir(key);
    const root = this.rootOf(key);
    let stale: string[] | null = ["none"];
    try {
      const lock = root === null ? null : readLockSync(join(root, "spex.lock"));
      if (lock) stale = stalePhrases(lock, readRequestsAt(join(root!, "spex.yaml"))?.text ?? null, this.pathRoot(key));
    } catch { /* resolved below */ }
    await this.settle(key, requested || stale ? "resolve" : "install", true, progress);
  }

  /** Settle every clone whose files need it — one the store just made,
   * one a join brought or one replaced at its address — resolving where
   * no lock stands and installing (environments-5, environments-7). A
   * clone with an operation running is left to it, so one change of the
   * repositories starts at most one settle per clone; no command reads
   * this. */
  settleUnresolved(): void {
    for (const repository of this.store.listRepositories()) {
      if (this.clones.get(repository.key)?.running.size || !this.needsSettle(repository.key)) continue;
      void this.settle(repository.key, "auto", false).catch(() => {});
    }
  }

  /** What a clone's files still lack before a session uses them: a lock
   * for the requests, or the files a current lock names of these
   * packages; none where there is nothing to install. */
  private uninstalled(key: string): "lock" | string[] {
    const dir = this.store.repository(key)?.dir;
    const root = this.rootOf(key);
    if (!dir || root === null) return [];
    try {
      const read = readRequestsAt(join(root, "spex.yaml"));
      if (read === null) return [];
      const lock = readLockSync(join(root, "spex.lock"));
      if (lock === null) return "lock";
      return stalePhrases(lock, read.text, this.pathRoot(key)) ? [] : this.notInstalled(root, lock);
    } catch {
      return [];
    }
  }

  private needsSettle(key: string): boolean {
    return this.uninstalled(key).length > 0;
  }

  /** Whether an installation still to come may place a playbook: its
   * environment has no lock, or its lock names a package placing it whose
   * files are not here (playbook-library-2). */
  awaits(key: string, playbook: string): boolean {
    const lacks = this.uninstalled(key);
    if (lacks === "lock" || lacks.length === 0) return lacks === "lock";
    const packages = this.lockOf(key)?.packages ?? {};
    const requests = this.requestsOf(key)?.packages ?? {};
    return lacks.some((name) => publicEntries(name, packages[name]?.main ?? [], requests[name]?.alias)
      .some(({ path, id, exportedName }) => path.startsWith("playbooks/") && (id === playbook || exportedName === playbook)));
  }

  /** Why the global environment's packages are not installed, for a
   * session that finds no playbook (core-service-2): their installation
   * running, or its failure; null where they are, or neither is known. */
  uninstalledCause(): string | null {
    const own = this.store.home.own();
    if (!this.needsSettle(own)) return null;
    const { error, unresolved, conflicts } = this.state(own);
    // Beside a conflict the resolution's words are only a hint to sign
    // in, which helps where the registry refused a package.
    const cause = conflicts && !unresolved?.refused ? this.conflictPhrase(conflicts) : unresolved?.error ?? error;
    if (this.busyOf(own) !== null) {
      return i18n._({ id: "Spex is still installing the global packages — wait, then Retry", comment: "Refusal of a new session: no playbook runs yet, because the packages of the Playbooks page are still being installed" });
    }
    return cause === null ? null : i18n._({
      id: "The global packages are not installed: {cause}",
      comment: "Refusal of a new session: no playbook runs, because the packages of the Playbooks page could not be installed; {cause} is that failure, itself a message",
      values: { cause },
    });
  }

  /** Make a clone ready for a session from its files (environments-5):
   * resolve where no lock stands and install where the lock is not
   * installed, waiting on no other operation; an attempt overtaken by
   * another writer reads the files again, a few times at most. */
  async ready(key: string): Promise<void> {
    for (let attempt = 0; attempt < 3 && this.needsSettle(key); attempt += 1) {
      try {
        await this.settle(key, "auto", true);
        return;
      } catch (error) {
        // A failure stands in the state; only an overtaken attempt reads again.
        if (!(error instanceof CoreError && error.code === "conflict")) return;
      }
    }
  }

  /** `environment.resolve` (environments-5). */
  resolveLater(key: string, strict = false): Promise<void> {
    this.environmentOf(key);
    return this.settle(key, "resolve", strict);
  }

  /** `environment.install` (environments-7). */
  installLater(key: string, strict = false): Promise<void> {
    this.environmentOf(key);
    return this.settle(key, "install", strict);
  }

  /** A use's read (environments-26, environments-7): `environment.get`
   * finding a lock other than the one installed under the root's
   * `.spex/` — none installed yet, as in a home of the former layout or
   * a working folder this device never installed into, or a tree of
   * another lock, as a hand edit or a Git checkout leaves — installs it
   * from the lock, resolving first where no lock stands (environments-5),
   * unless an install was already attempted from that version of the
   * lock, so a failing install is not retried by every read; it reports
   * through state. A stale lock installs nothing (environments-7). */
  use(key: string): void {
    if (this.migrationBlocked.has(key)) return;
    const root = this.rootOf(key);
    if (!this.store.repository(key) || root === null) return;
    this.reformat(key);
    if (this.clones.get(key)?.running.size || !this.needsSettle(key)) return;
    const state = this.cloneState(key);
    const version = fileVersion(join(root, "spex.lock"));
    if (state.usedLock === version) return;
    // With no lock, a read resolves once until a lock stands.
    if (version === null) state.usedLock = null;
    void this.settle(key, "auto", false).catch(() => {});
  }

  /** Prepare the playbook artifact folders of the environments a session
   * or a configuration load reads — the project's and the global environment —
   * to run on the app's engine before their module locations reach the
   * launcher (environments-7, environments-9, playbook-library-46), so a
   * playbook another host installed runs. It fails nothing. */
  async prepareForUse(projectKey: string | null): Promise<void> {
    const own = this.store.home.own();
    const keys = [...new Set([...(projectKey !== null ? [projectKey] : []), own])];
    for (const key of keys) {
      if (this.migrationBlocked.has(key)) continue;
      const root = this.rootOf(key);
      const lock = this.lockOf(key);
      if (root === null || lock === null) continue;
      try {
        const kept = await prepareEnvironment({ root, lock, pathRoot: this.pathRoot(key), confined: this.isOwn(key), engine: installEngine(this.options.modulePaths) });
        for (const entry of kept) console.error(`spex: ${entry.module} keeps the playbook engine it was bundled with: ${entry.reason}`);
      } catch (error) {
        console.error(`spex: the playbooks of ${key} were not prepared for the app's engine: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  /** A sync applied a lock (environments-8, environments-17): install
   * from it and export, broadcasting the state. */
  applied(key: string): Promise<void> {
    if (!this.store.repository(key)) return Promise.resolve();
    return this.settle(key, "auto", false);
  }

  /** A working folder was paired with a clone this device holds
   * (environments-31, storage-6): the environment the clone still holds
   * moves into the folder (storage-24); a folder then holding no
   * `spex.yaml` is written a new environment naming its `space` and
   * requesting nothing, resolved where no lock stands, a stray lock left
   * to the reader — stale, resolved again on request; unreadable, refused
   * until removed (environments-11), while one holding its own is
   * installed from it, nothing but `.spex/` written (environments-26);
   * its environment is then exported into the folder as an install does
   * (environments-7), its state broadcast. */
  paired(key: string): Promise<void> {
    if (!this.store.repository(key)) return Promise.resolve();
    this.migrate(key);
    if (this.migrationBlocked.has(key)) return Promise.resolve();
    const root = this.rootOf(key);
    if (root === null) return Promise.resolve();
    this.reformat(key);
    let wrote = false;
    if (!existsSync(join(root, "spex.yaml"))) {
      try { wrote = this.prepareProject(root, key); }
      catch (error) { console.error(`spex: ${key} was written no spex.yaml: ${error instanceof Error ? error.message : String(error)}`); }
    }
    return this.settle(key, wrote && !existsSync(join(root, "spex.lock")) ? "resolve" : "auto", false);
  }

  /** A placement changes collaboration alone: the manifest's Space
   * binding and a current lock's request digest, never its package
   * source or registry selection (environments-38). */
  placed(key: string, origin: string): Promise<void> {
    if (this.migrationBlocked.has(key)) return Promise.resolve();
    const dir = this.rootOf(key);
    if (!this.store.repository(key) || dir === null || this.stopped) return Promise.resolve();
    const reformatted = this.reformat(key);
    try {
      if (!editOrigin(dir, "space", canonicalOrigin(origin)) && !reformatted) return Promise.resolve();
    } catch (error) {
      if (!(error instanceof VersionConflictError)) console.error(`spex: ${key} could not finish updating its Space binding: ${error instanceof Error ? error.message : String(error)}`);
    }
    this.announce(key);
    return Promise.resolve();
  }

  /** A clone moved: its report follows, and one operation at the new
   * address resolves, installs and exports what it lacks
   * (environments-60). An operation still running at the old address
   * finds the global environment's files gone and writes nothing there;
   * a project's stay in its working folder, and it goes on. */
  moved(oldKey: string, newKey: string): Promise<void> {
    if (this.migrationBlocked.delete(oldKey)) this.migrationBlocked.add(newKey);
    const state = this.clones.get(oldKey);
    if (state) {
      this.clones.delete(oldKey);
      state.key = newKey;
      this.clones.set(newKey, state);
    }
    return this.applied(newKey);
  }

  /** A working folder stops being paired: what exports wrote there goes. */
  removeExportsFor(_key: string, workingFolder: string | undefined): void {
    if (workingFolder && existsSync(workingFolder)) removeExports(workingFolder);
  }

  // -- publishing (environments-10) ------------------------------------------

  /** The folder a publish of `name` reads (environments-10): the
   * folder of the environment's request by path for that name where it
   * has one, else `spex-packages/<org>/<pkg>/` under the path root. */
  private publishFolder(requests: Requests | null, name: string): string {
    const request = requests?.packages[name];
    return request !== undefined && isPathRequest(request) ? request.path : `spex-packages/${name}`;
  }

  /** `environment.publish` by name (environments-10): its folder — the
   * environment's request by path for that name, else
   * `spex-packages/<org>/<pkg>/` — read and checked as a release of that
   * name and the sign-in at its target confirmed before the reply; the
   * upload runs after it. The target is the registry of the
   * environment's instance, uploaded to as that instance's account
   * (environments-10, environments-17, DR-127, DR-165). */
  async publish(key: string, name: string, dryRun = false, strict = false, options: { publication?: PublicationFields; authoringPath?: string; expectedChecksum?: string } = {}): Promise<{ done: Promise<PublishedPackage | undefined>; preview: PublishPreview }> {
    if (strict && this.stopped) throw stoppingError();
    this.cloneDir(key);
    const root = this.pathRoot(key);
    if (root === null) throw new CoreError("invalid_request", this.noFolderPhrase(key));
    if (!isPackageName(name)) {
      throw new CoreError("invalid_request", i18n._({
        id: "{name} is not a package name — name it like acme/triage",
        comment: "Refusal of Publish: a package name is an org and a name joined by a slash, both lowercase words joined by hyphens, as acme/triage is; {name} is what was given",
        values: { name },
      }));
    }
    // The environment's requests name the folder and the instance, read
    // once; a `spex.yaml` that does not read refuses the publish
    // (environments-2, environments-10).
    const requests = this.requestsOf(key);
    const path = options.authoringPath ?? this.publishFolder(requests, name);
    const folder = resolvePath(root, path);
    const inside = relative(resolvePath(root), folder);
    if (inside === "" || inside.startsWith("..") || isAbsolute(inside) || inside.split(sep).includes("..")) throw this.outside(path, this.isOwn(key));
    // Signed in at the target means holding a token its host has not
    // refused; a host that cannot be reached now fails the upload,
    // reported with its cause, rather than reading as signed out.
    if (!isDirectory(folder)) {
      throw new CoreError("invalid_request", i18n._({
        id: "No folder for {name} at {path} — npx @sublang/spex export {name} [--spec <file>] [--skill <folder>]… builds one",
        comment: "Refusal of Publish: the package has no folder; {path} is where it would stand, the folder spex.yaml adds it from or spex-packages/<org>/<pkg>. 'npx @sublang/spex export' runs the command line's command that builds a package's folder from the project's own spec file or skill folder; '<file>' and '<folder>' are the command's placeholders, kept as they are",
        values: { name, path },
      }));
    }
    const selected = this.registryOf(key);
    const target = this.registryAt(selected.origin);
    const signedIn = (await this.tokenAt(target.origin).catch(() => "")) !== null;
    if (!dryRun && !signedIn) {
      throw new CoreError("invalid_request", i18n._({
        id: "Sign in to {registry} to publish",
        comment: "Refusal of Publish: publishing needs a sign-in at the registry the package goes to; {registry} is its display name as last read, else its host name",
        values: { registry: this.registryName(target.origin) },
      }));
    }
    let manifest: Manifest;
    try {
      const release = await readRelease(folder);
      manifest = release.manifest;
    } catch (error) {
      if (error instanceof FormatError) {
        throw new CoreError("invalid_request", i18n._({
          id: "{path} is not a package Spex can publish: {issues} — fix them, then Retry",
          comment: "Refusal of Publish: the folder fails the checks a package's meta.yaml and files must pass; {issues} are the checks' own words",
          values: { path, issues: listed(error.issues.map((issue) => (issue.path ? `${issue.path}: ${issue.message}` : issue.message))) },
        }));
      }
      throw new CoreError("invalid_request", error instanceof Error ? error.message : String(error));
    }
    // The folder holds the package the publish names, or it is refused
    // naming both (environments-10).
    const held = `${manifest.org}/${manifest.name}`;
    if (held !== name) {
      throw new CoreError("invalid_request", i18n._({
        id: "{path} holds {held}, not {name} — fix its meta.yaml, or publish {held}",
        comment: "Refusal of Publish: the folder a publish of {name} reads holds another package, {held}, by its meta.yaml",
        values: { path, held, name },
      }));
    }
    // The registry refuses a release lacking a field it requires; the
    // core says so first, naming it, the preview included
    // (environments-10).
    const missing = publishIssues({ ...manifest, ...options.publication });
    if (missing.length > 0) {
      throw new CoreError("invalid_request", i18n._({
        id: "{path} cannot be published: {issues} — add them to meta.yaml, then Retry",
        comment: "Refusal of Publish: the package's meta.yaml lacks a field the registry requires, such as description or license; {issues} name each field in the checks' own words",
        values: { path, issues: listed(missing.map((issue) => `${issue.path}: ${issue.message}`)) },
      }));
    }
    // A private immutable capture keeps source edits after this point out
    // of the release being authorized and uploaded (environments-10).
    let prepared: Awaited<ReturnType<typeof preparePublication>>;
    try {
      prepared = await preparePublication(folder, options.publication);
    } catch (error) {
      throw new CoreError("invalid_request", error instanceof FormatError ? listed(error.issues.map((issue) => `${issue.path ?? "release"}: ${issue.message}`)) : error instanceof Error ? error.message : String(error));
    }
    if (`${prepared.source.org}/${prepared.source.name}` !== name) {
      throw conflictError(new VersionConflictError(join(folder, "meta.yaml")));
    }
    const checksum = sha256(Buffer.from(prepared.archive));
    if (options.expectedChecksum !== undefined && options.expectedChecksum !== checksum) {
      throw conflictError(new VersionConflictError(folder));
    }
    manifest = prepared.manifest;
    const publicationName = `${manifest.org}/${manifest.name}`;
    if (signedIn) {
      try {
        await target.remote.checkPublishOrg(publicationName);
      } catch (error) {
        if (this.stopped) throw stoppingError();
        throw new CoreError("invalid_request", this.publishFailure(error, target.origin, publicationName, manifest.version));
      }
    }
    // What the upload would hold: the declared release files, in the
    // archive's order (playbook-library-93).
    const preview: PublishPreview = { instance: { origin: target.origin, name: this.registryName(target.origin) }, name: `${manifest.org}/${manifest.name}`, version: manifest.version, checksum, ...(options.publication ? { license: manifest.license } : {}), orgVerified: signedIn, files: prepared.files.map((file) => file.path).sort() };
    if (dryRun) return { done: Promise.resolve(undefined), preview };
    if (this.stopped) throw stoppingError();
    const done = this.run(key, async (step) => {
      const state = this.cloneState(key);
      step("publishing");
      try {
        await target.remote.publish(publicationName, manifest.version, prepared.archive);
        const receipt: PublishedPackage = { instance: preview.instance, name: publicationName, version: manifest.version, url: `${target.origin}/${publicationName}` };
        state.published = { name: receipt.name, version: receipt.version, url: receipt.url };
        state.publishError = null;
        return receipt;
      } catch (error) {
        state.publishError = this.publishFailure(error, target.origin, preview.name, preview.version);
        if (strict) throw new CoreError("invalid_request", state.publishError);
        return undefined;
      }
    });
    return { done, preview };
  }

  /** `environment.search` through the registry of the named spex
   * repository's environment: its instance's, else the default
   * instance's, with that instance's token where the home is signed in
   * there (environments-17, environments-5, environments-12); a key
   * naming no clone on this device is refused first. */
  async search(key: string, query: string): Promise<{ name: string; description: string | null; versions: string[] }[]> {
    const target = this.registryOf(key);
    try {
      const results = await this.registryAt(target.origin).remote.search(query);
      return results.map((result) => ({ name: result.name, description: result.description || null, versions: result.versions }));
    } catch (error) {
      const registry = this.registryName(target.origin);
      const cause = error instanceof Error ? error.message : String(error);
      throw new CoreError("invalid_request", (error instanceof RegistryError ? this.registryPhrase(error, registry) : null)
        ?? i18n._({ id: "Searching {registry} stopped: {cause} — Retry", comment: "A search of the registry's packages failed; {registry} is its display name, {cause} the library's or the registry's own words. Retry is the control that runs it again", values: { registry, cause } }));
    }
  }

  // -- reads (environments-14) ------------------------------------------------

  /** Do not use the installed tree when either input is refused. */
  private lockForUse(root: string): Lock | null {
    readRequestsAt(join(root, "spex.yaml"));
    return readLockAt(join(root, "spex.lock"))?.lock ?? null;
  }

  lockOf(key: string): Lock | null {
    const root = this.store.repository(key) ? this.rootOf(key) : null;
    try { return root === null ? null : this.lockForUse(root); } catch { return null; }
  }

  /** An applet a spex repository's environment installs (applets-3,
   * DR-161): the first spec package of its lock, by name, that lists
   * this applet in main, with its version and its folder on this
   * device: the installed copy under the root's `.spex/packages/`, or a path
   * source's folder where its path resolves (environments-2); `present`
   * where that folder stands, installed as the lock locks it
   * (environments-14). Undefined where the lock selects no such applet;
   * an unknown repository is refused `not_found`. */
  applet(key: string, id: string): InstalledApplet | undefined {
    this.cloneDir(key);
    const lock = this.lockOf(key);
    if (!lock) return undefined;
    const pathRoot = this.pathRoot(key);
    const envRoot = this.rootOf(key);
    for (const name of Object.keys(lock.packages).sort()) {
      const resolution = lock.packages[name]!;
      if (!resolution.main.includes(`applets/${id}`)) continue;
      const root = isPathSource(resolution.source) || envRoot !== null ? packageRoot(name, resolution, installedDir(envRoot ?? ""), pathRoot) : null;
      const folder = root === null ? null : join(root, "applets", id);
      const standing = folder !== null && isDirectory(folder);
      const present = standing && (isPathSource(resolution.source) || (envRoot !== null && installedPackages(envRoot, lock).has(name)));
      let version = resolutionVersion(resolution) ?? null;
      if (version === null && root !== null && existsSync(join(root, "meta.yaml"))) {
        try { version = parseManifestText(readFileSync(join(root, "meta.yaml"), "utf8")).manifest?.version ?? null; } catch { version = null; }
      }
      return { package: name, version, dir: folder, present };
    }
    return undefined;
  }

  /** The package providing each skill an environment places, by the
   * name it is placed under (core-service-172): the entries
   * `environment.get` names (environments-14), a spec's in the global
   * environment alone, where it is placed as a skill (environments-8).
   * Read from `spex.yaml` and `spex.lock` with no use of the
   * environment, so nothing is resolved or installed, and in a project
   * only where neither leads out of its working folder. Inputs that are
   * refused name none. */
  skillPackages(key: string): ReadonlyMap<string, string> {
    const packages = new Map<string, string>();
    const root = this.store.repository(key) ? this.rootOf(key) : null;
    if (root === null) return packages;
    const own = this.isOwn(key);
    const requestsFile = join(root, "spex.yaml");
    const lockFile = join(root, "spex.lock");
    if (!own && [requestsFile, lockFile].some((file) => existsSync(file) && !leadsWithin(root, file))) return packages;
    try {
      const requests = readRequestsAt(requestsFile)?.requests;
      const lock = readLockSync(lockFile);
      for (const [name, { main }] of Object.entries(lock?.packages ?? {})) {
        for (const { path, exportedName } of publicEntries(name, main, requests?.packages[name]?.alias)) {
          if (own || path !== "spec") packages.set(exportedName, name);
        }
      }
    } catch { /* environment.get names no package over them either */ }
    return packages;
  }

  /** Settings and inventories can skip an unavailable environment. A
   * session or its availability report must preserve the refusal. */
  locations(key: string, strict = false): Map<string, ModuleLocation> {
    const root = this.rootOf(key);
    if (root === null) return new Map();
    try {
      const lock = this.lockForUse(root);
      return lock ? moduleLocations(lock, root, this.pathRoot(key)) : new Map();
    } catch (error) {
      if (strict) {
        const cause = earlierInput(error) ? issuesCause(error) : error instanceof Error ? error.message : String(error);
        if (earlierInput(error) && this.resetVersions(key, root)) throw new EnvironmentLookupError("invalid_config", resetExplanation());
        const message = !this.isOwn(key) ? projectGuidance(error, cause)
          : error instanceof StaleLockError ? i18n._({
            id: "{cause} — In Playbooks, choose Update.",
            comment: "The global lock is stale. Update is the control that resolves package requests.",
            values: { cause },
          })
          : !earlierInput(error) && error instanceof RequestsError ? unreadablePhrase("spex.yaml", error)
          : !earlierInput(error) && error instanceof LockError ? unreadablePhrase("spex.lock", error)
          : i18n._({
            id: "{cause} — Repair the global environment files or update Spex.",
            comment: "Lookup failed and the global inputs cannot be reset, for example a mixed pair of incompatible files.",
            values: { cause },
          });
        throw new EnvironmentLookupError("invalid_config", `${root}: ${message}`);
      }
      return new Map();
    }
  }

  /** Where a session's playbooks come from (environments-9): the
   * project's environment, else the global environment; a module
   * missing on this device counts as none for `find`, while `placed`
   * lists every playbook either places, the project's first, so each
   * runs on its default binding where no entry binds it
   * (core-service-2). */
  modulesFor(projectKey: string | null, forSession = false): PlaybookModules {
    const own = this.store.home.own();
    const ownLocations = this.locations(own, forSession);
    // A checkout or pull may have brought the empty pair back.
    if (forSession && projectKey !== null && projectKey !== own) this.reformat(projectKey);
    const project = projectKey !== null && projectKey !== own
      ? { key: projectKey, locations: this.locations(projectKey, forSession) } : undefined;
    return this.modulesFromLocations(ownLocations, project);
  }

  /** Use the same placements for the playbook list and its entry checks. */
  modulesFromLocations(ownLocations: Map<string, ModuleLocation>, project?: { key: string; locations: Map<string, ModuleLocation> }): PlaybookModules {
    const own = this.store.home.own();
    const repository = project?.key ?? own;
    const placedOf = (locations: Map<string, ModuleLocation> | undefined, environment: "project" | "own", repository: string): PlacedPlaybook[] =>
      [...(locations?.values() ?? [])].map((location) => ({ ...location, environment, repository }));
    const placed = [...placedOf(project?.locations, "project", repository), ...placedOf(ownLocations, "own", own)];
    const pick = (locations: Map<string, ModuleLocation> | undefined, environment: "project" | "own", repository: string, id: string): PlaybookModule | undefined => {
      if (!locations) return undefined;
      let location = locations.get(id);
      if (!location?.present) location = [...locations.values()].find((entry) => entry.id === id && entry.present);
      return location?.present
        ? { module: location.module, package: location.package, version: location.version, environment, repository }
        : undefined;
    };
    return {
      repository,
      find: (id) => pick(project?.locations, "project", repository, id) ?? pick(ownLocations, "own", own, id),
      placed: () => placed.map((entry) => ({ ...entry })),
    };
  }

  /** The requests by path, name to path, of a clone: each relative to
   * its path root (environments-2). */
  pathRequests(key: string): Map<string, string> {
    const out = new Map<string, string>();
    const root = this.store.repository(key) ? this.rootOf(key) : null;
    if (root === null) return out;
    try {
      const requests = readRequestsAt(join(root, "spex.yaml"))?.requests;
      for (const [name, request] of Object.entries(requests?.packages ?? {})) if (isPathRequest(request)) out.set(name, request.path);
    } catch { /* an unreadable file requests nothing here */ }
    return out;
  }

  /** `environment.get`: the environment as the Playbooks surface lists
   * it, read from its files; the conflicts shown only while `spex.yaml`
   * still stands as the resolution that found them read it. */
  state(key: string): EnvironmentState {
    this.cloneDir(key);
    const clone = this.cloneState(key);
    const envRoot = this.rootOf(key);
    const pathRoot = this.pathRoot(key);
    let requests: Requests | null = null;
    let requestsText: string | null = null;
    let requestsVersion: FileVersion | undefined;
    let error = clone.error;
    let refusal: unknown;
    let instance: string | null = null;
    let registry: EnvironmentState["registry"];
    try {
      const read = envRoot === null ? null : readRequestsAt(join(envRoot, "spex.yaml"));
      requests = read?.requests ?? null;
      requestsText = read?.text ?? null;
      requestsVersion = read?.version ?? null;
      instance = envRoot === null ? null : this.instanceOfRequests(requests);
      const selected = environmentRegistry(requests, { origin: this.store.home.defaultInstance().origin, instances: this.store.home.instances() });
      registry = { origin: selected.origin, legacy: selected.legacy };
    } catch (cause) {
      refusal = cause;
      error = unreadablePhrase("spex.yaml", cause);
    }
    // A Git source's labels name an instance, the environment's own
    // preferred, read only where one is shown (environments-29).
    const envGit = this.gitOf(key, requests);
    let lock: Lock | null = null;
    try { if (envRoot !== null && requestsVersion !== undefined) lock = readLockSync(join(envRoot, "spex.lock")); }
    catch (cause) {
      refusal = cause;
      error = unreadablePhrase("spex.lock", cause);
    }
    if (error && !this.isOwn(key)) error = projectGuidance(refusal, error);
    const resetAvailable = envRoot !== null && earlierInput(refusal) && this.resetVersions(key, envRoot) !== null;
    if (resetAvailable) error = resetExplanation();
    const installedNames = lock && envRoot !== null ? installedPackages(envRoot, lock) : new Set<string>();
    const stale = lock ? stalePhrases(lock, requestsText, pathRoot) : null;
    // A lock another computer resolved, synced here, answers requests
    // that failed to resolve here: nothing is left to resolve
    // (environments-14).
    if (clone.unresolved && lock && envRoot !== null && stale === null
      && (clone.unresolved.requests !== requestsVersion || clone.unresolved.lock !== fileVersion(join(envRoot, "spex.lock")))) clone.unresolved = null;
    const unresolved = clone.unresolved;
    const conflicts = unresolved !== null && unresolved.requests === requestsVersion ? unresolved.conflicts : null;
    // Where each provided spec stands under a project's `specs/`, read
    // through the library as an install finds it, writing nothing
    // (environments-14, environments-41); the global environment
    // places its spec as a skill its exports name, so it has none
    // (environments-8). Files that cannot be read place nothing here.
    const specs = new Map<string, SpecPlacement>();
    if (lock && envRoot !== null && !this.isOwn(key)) {
      try {
        for (const placement of readSpecPlacements(envRoot, lock, pathRoot)) specs.set(placement.name, placement);
      } catch { /* unreadable files: no placement to report */ }
    }
    const packages: EnvironmentPackage[] = [];
    for (const name of Object.keys(lock?.packages ?? {}).sort()) {
      const resolution = lock!.packages[name]!;
      const source = resolution.source;
      const pathSource = isPathSource(source);
      const root = pathSource
        ? (pathRoot === null ? null : join(pathRoot, ...source.path.split("/")))
        : envRoot === null ? null : join(installedDir(envRoot), ...name.split("/"));
      let manifest: Manifest | null = null;
      if (root !== null && existsSync(join(root, "meta.yaml"))) {
        try { manifest = parseManifestText(readFileSync(join(root, "meta.yaml"), "utf8")).manifest; } catch { manifest = null; }
      }
      const missing = pathSource && (root === null || manifest === null);
      const installed = pathSource ? !missing : installedNames.has(name);
      const pkg = name.split("/")[1]!;
      const artifacts: EnvironmentPackage["artifacts"] = resolution.main.map((path) => ({
        id: path === "spec" ? pkg : path.split("/")[1]!,
        kind: path === "spec" ? "spec" : path.startsWith("skills/") ? "skill" : path.startsWith("playbooks/") ? "playbook" : "applet",
        language: null,
        fallback: false,
        provided: true,
      }));
      const entries = publicEntries(name, resolution.main, requests?.packages[name]?.alias);
      const provided = resolution.main.includes("spec") ? specs.get(name) : undefined;
      const spec = provided && specPlacementOf(provided);
      packages.push({
        name,
        version: resolutionVersion(resolution) ?? manifest?.version ?? null,
        source: isRegistrySource(source)
          ? { kind: "registry", detail: source.registry }
          : isGitSource(source)
            ? { kind: "git", detail: `${envGit.label(source.git)} ${source.commit.slice(0, 12)}${source.path ? ` ${source.path}` : ""}` }
            : { kind: "path", detail: source.path },
        direct: requests?.packages[name] !== undefined,
        requiredBy: [...resolution.requiredBy],
        artifacts,
        exports: entries.map(({ exportedName, id }) => ({ name: exportedName, artifact: id })),
        installed,
        missingPath: missing && pathSource ? source.path : null,
        ...(spec ? { placement: { spec } } : {}),
      });
    }
    const requestMap: Record<string, EnvironmentRequestSummary> = {};
    for (const [name, request] of Object.entries(requests?.packages ?? {})) requestMap[name] = requestOf(request, envGit.label);
    // What an export left out describes the folder it exported into, so
    // a folder paired since lists none of it (environments-14).
    const unexported = clone.unexported !== null && clone.unexported.folder === this.workingFolder(key)
      ? { skipped: clone.unexported.skipped.map((entry) => ({ ...entry })), missing: [...clone.unexported.missing] }
      : null;
    return {
      repository: key,
      language: requests?.language ?? null,
      requests: requestMap,
      packages,
      stale,
      conflicts: conflicts ? this.shownConflicts(conflicts, requests, envGit) : null,
      busy: this.busyOf(key),
      error,
      ...(resetAvailable ? { resetAvailable: true } : {}),
      // Which packages the standing failure's registry refused, as for
      // want of a grant: listed only while that failure is the one shown
      // (environments-14).
      ...(error !== null && error === clone.error && clone.refused ? { refused: [...clone.refused] } : {}),
      ...(unresolved?.error != null ? { unresolved: { error: unresolved.error, ...(unresolved.refused ? { refused: [...unresolved.refused] } : {}) } } : {}),
      ...(clone.publishError !== null ? { publishError: clone.publishError } : {}),
      published: clone.published ? { ...clone.published } : null,
      pathRoot,
      instance,
      ...(registry ? { registry } : {}),
      // A project's files travel with the code once both are committed;
      // null for the global environment or when this device has no
      // working folder to read (environments-14).
      committed: this.isOwn(key) || envRoot === null ? null : committedWithCode(envRoot),
      ...(unexported ? { unexported } : {}),
    };
  }

  /** Every operation still running ends, a registry's held answer waited
   * on no longer; nothing is broadcast after. */
  async stop(): Promise<void> {
    this.stopping.abort();
    for (const { repeat } of this.clones.values()) clearTimeout(repeat);
    await Promise.allSettled([...this.operations]);
  }
}

/** A provided spec's placement as `environment.get` carries it
 * (environments-14, environments-41), or none for a copy that awaits an
 * install. The library's other states are the protocol's four, so each
 * is carried as it is; a state the library adds fails to compile here
 * until it is mapped to one of them. */
function specPlacementOf(placement: SpecPlacement): NonNullable<EnvironmentPackage["placement"]>["spec"] {
  const { state } = placement;
  if (state === "pending") return undefined;
  return {
    state,
    path: placement.path,
    waiting: placement.waiting.map(({ name, count }) => ({ name, count })),
    ...(placement.waitingVersion !== undefined ? { waitingVersion: placement.waitingVersion } : {}),
  };
}

/** A request's value for comparison: keys sorted at every level. */
function toRequestValue(request: Request): string {
  const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (typeof value === "object" && value !== null) {
      return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical((value as Record<string, unknown>)[key])]));
    }
    return value;
  };
  return JSON.stringify(canonical(request));
}
