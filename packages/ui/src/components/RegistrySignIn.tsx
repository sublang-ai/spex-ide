// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// The words of a registry sign-in and the line of one in flight
// (playbook-library-119), shared by the Packages tab and publishing.

import { i18n } from "../i18n.js";

/** The words of Sign in. */
export const signInLabel = (): string => i18n._({ id: "Sign in", comment: "sign in to a registry" });

/** The words of a sign-in control while its flow runs. */
export const signingInLabel = (): string =>
  i18n._({ id: "Signing in…", comment: "the Sign in control, while the sign-in runs" });

/** A cause as a phrase (DR-069): the core's words, without a final
 * stop. */
export const causePhrase = (cause: string): string => cause.replace(/[.。]\s*$/, "");

/** "Continue in your browser" with the link "Open <registry>": an
 * ordinary external link (app-shell-21) to the complete sign-in or
 * verification URL. It works independently of the automatic bridge
 * attempt (app-shell-37). The verification code is never shown. */
export function ContinueInBrowser({ link, registry, testId }: { link: string | undefined; registry: string; testId: string }) {
  return (
    <p data-testid={`${testId}-finish`} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
      <span>{i18n._({ id: "Continue in your browser", comment: "a sign-in in flight: it continues on the registry's page in the browser" })}</span>
      {link ? (
        <>
          <span aria-hidden>·</span>
          <a
            data-testid={`${testId}-link`}
            href={link}
            target="_blank"
            rel="noreferrer"
            className="text-brand-600 hover:underline dark:text-brand-300"
          >
            {i18n._({
              id: "Open {registry}",
              values: { registry },
              comment: "a sign-in in flight: the link to the registry's page where the sign-in continues; {registry} is its display name",
            })}
          </a>
        </>
      ) : null}
    </p>
  );
}
