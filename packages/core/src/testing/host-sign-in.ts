// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// Signing in at a stand-in registry as the system browser completes it
// (git-host-2). Not re-exported from `./index.ts`.

import assert from "node:assert/strict";

import type { GitHostClient, HostAccount } from "@sublang/spex/git-host";

/** Complete a browser sign-in as the system browser would: open the URL,
 * follow the host's redirect to the loopback. */
export async function browserSignIn(client: GitHostClient): Promise<{ account: HostAccount; page: string }> {
  const flow = await client.startBrowserSignIn();
  const first = await fetch(flow.url, { redirect: "manual" });
  assert.equal(first.status, 302);
  const location = first.headers.get("location") ?? "";
  assert.ok(location.startsWith(flow.redirectUri));
  const back = await fetch(location);
  const page = await back.text();
  assert.equal(back.status, 200);
  return { account: await flow.done, page };
}
