// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

// No hermetic suite has a route to the public registry (DR-271): once a
// test process imports this, a request for it fails as one for an
// unreachable host does, there and in every Node process given its
// environment. A core given a `registryFetch` reaches the stand-in that
// function names.

const refused = "https://spex.sublang.ai";
const inner = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (new URL(input instanceof Request ? input.url : input).origin === refused) {
    throw new TypeError("fetch failed", { cause: Object.assign(new Error(`no route to ${refused} in a test`), { code: "ENETUNREACH" }) });
  }
  return inner(input, init);
};

const here = `--import=${import.meta.url}`;
const options = process.env.NODE_OPTIONS ?? "";
if (!options.includes(here)) process.env.NODE_OPTIONS = `${options} ${here}`.trim();
