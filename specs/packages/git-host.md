<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# git-host: Registry Sign-In

## Intent

This package defines how the core signs a person in to a package registry and keeps that sign-in current, through the shared client of the installed Spex library [[1]] ([DR-168](../decisions/168-independent-package-registry.md)).
A registry is known by its origin, and nothing here reaches the reader's records or their repository ([DR-275](../decisions/275-records-in-the-readers-git-repository.md)).

## External Behavior

### Sign-In

#### git-host-2

When a client sends `registry.signin.start` on the desktop naming a registry [[core-service-143](core-service.md#core-service-143)], the core shall sign in there through the browser flow with PKCE:

1. listen on `127.0.0.1` at a port the operating system assigns, for one callback;
2. mint a 32-byte verifier and its S256 challenge;
3. reply with that registry's `/login/app` URL carrying `client_id=spex`, a label naming this computer and app, the loopback `redirect_uri`, the challenge with `code_challenge_method=S256`, the registry's scope and a random `state`, which the shell opens in the system browser [[app-shell-37](app-shell.md#app-shell-37)];
4. on the callback, check `state`, exchange the `code` with the verifier at the registry's token endpoint, read the person with the issued access secret, then store the token for that origin in place of the pair that stood for it when the sign-in began [[2]], and answer the browser with a page saying the sign-in is complete and the browser may be closed.

- a callback carrying `error=access_denied`, a wrong `state`, a refused exchange, or a person the registry does not return ends the sign-in with its cause and stores nothing; ten minutes without a callback, or `registry.signin.cancel`, ends it and closes the listener;
- a sign-in that ends before its token is stored stores nothing, and one that finds its starting pair changed or removed stores nothing;
- at most one sign-in runs at a registry at a time; a second start there is refused `busy`.

#### git-host-3

When a client sends `registry.signin.start` on the server shell naming a registry [[core-service-143](core-service.md#core-service-143)], the core shall sign in there through the shared device flow [[3]]:

1. send `client_id=spex` and the label of this computer to the registry's device endpoint and reply with the user code, the verification URL — the one completed with the user code where the registry returned it, else the plain one — the expiry it returned and, as `interval`, the seconds between polls it named;
2. poll the registry's token endpoint at that interval, five seconds more after each answer to slow down, until the token arrives, the person denies, or the code expires;
3. on the token, read the person and store the token as the browser flow does in its fourth step [[git-host-2](#git-host-2)].

- a denial, an expiry and `registry.signin.cancel` each end the polling; nothing is stored until the token arrives and the person is read.

#### git-host-4

While the home holds a registry's token, when a call to that registry needs the account, the core shall present that token's access secret as a bearer credential and keep the token current:

- an access secret within a minute of expiring, or one the registry answers `token_expired` to, is refreshed first through its refresh secret, one refresh at a time per registry, the new pair stored in place of the refreshed one before any further call there [[2]]; a call refused `token_expired` is retried once after the refresh;
- a refresh the registry refuses, or a call it answers `invalid_token`, `token_revoked` or `reauth_required` to, signs this computer out of that registry alone;
- a refresh or a refusal answers the pair its request presented: where that pair is no longer the stored one, by a sign-in, a refresh or a sign-out meanwhile [[2]], nothing is stored or removed, the account stays signed in, and the call is refused as changed meanwhile, to be made again.

#### git-host-10

When a client sends `registry.signout` naming a registry [[core-service-143](core-service.md#core-service-143)], the core shall revoke this computer there with its token, then remove that pair alone [[2]]:

- a registry that cannot be reached is tried once; the credential is removed either way;
- where another pair was stored for that origin in its place meanwhile, nothing is removed, the account stays signed in and the sign-out is refused, to be sent again;
- a malformed entry for that origin is removed without a revocation, unless a well-formed pair is stored there by then, which stays; a credentials file of another format is left as it is and the sign-out refused [[2]].

#### git-host-11

When a sign-in, a read of the account or a sign-out fails, the core shall report what the reader can do in the reader's language, under the registry's display name, showing the registry's own words where it gave some and never a credential or the content of the credentials file ([DR-064](../decisions/064-honest-remote-failure.md)):

| Failure | Report |
| --- | --- |
| no answer | the registry could not be reached; check the connection, with Retry left to the account control [[playbook-library-137](playbook-library.md#playbook-library-137)] |
| a sign-in denied, expired, cancelled or refused | the sign-in did not finish; sign in again |
| a credential replaced meanwhile | the sign-in changed meanwhile; try again |
| a sign-out that did not complete | the sign-out did not finish; check the connection, then sign out again |
| any other refusal | the registry's name with its words |

## Internal Behavior

#### git-host-12

The core package shall supply an HTTP stand-in registry for integration tests that serves its description, browser and device sign-in, the account, token refresh and revocation, and the orgs an account may publish to, a fixture scripting expiry, denial, slow-down, revocation, a refused exchange and a held answer.

## Verification

#### git-host-13

When an integration suite signs in at the stand-in registry [[git-host-12](#git-host-12)] through the client the core uses, it shall assert:

- the browser flow's URL names the loopback redirect, an S256 challenge and `client_id=spex`; completing it stores the token under the registry's origin with owner-only permissions, and the callback page says the browser may be closed [[git-host-2](#git-host-2)];
- a callback with a wrong `state`, one carrying `access_denied`, a refused exchange, a cancel and a test-shortened expiry each end the sign-in with its cause, store nothing and close the listener; a second start during a flow is busy [[git-host-2](#git-host-2)];
- the device flow replies with the user code and its completed verification URL, polls at the interval, backs off on slow down, and completes on approval; a denial, an expiry and a cancel end it with their causes [[git-host-3](#git-host-3)];
- with the person's read held after the exchange, a cancel in either flow stores nothing and a pair stored meanwhile stays; with that read failing, either flow ends failed with nothing stored [[git-host-2](#git-host-2)] [[git-host-3](#git-host-3)];
- an access secret near its expiry, and one answered `token_expired`, is refreshed once before the call, two concurrent calls refreshing once, and a refused refresh or a revoked computer signs that registry's account out [[git-host-4](#git-host-4)];
- with a refresh's answer, granted or refused, or a refusal held while another pair is stored, nothing is stored, removed or signed out and the call is refused as changed meanwhile [[git-host-4](#git-host-4)];
- sign-out revokes the computer and removes its pair, an unreachable registry's included, another registry's pair kept; a malformed entry is removed unless a well-formed pair stands by then, and a file of another format stays byte for byte [[git-host-10](#git-host-10)];
- an unanswered account read names the registry and advises checking the connection without repeating the button label [[git-host-11](#git-host-11)];
- no secret enters a refusal, a warning, a log line, a diagnostic or a reply, a damaged credentials file named by its path alone [[git-host-11](#git-host-11)].

## References

[1]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/git-host.md#git-host-31 "Spex git-host-31"
[2]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/storage.md#storage-19 "Spex storage-19"
[3]: https://github.com/sublang-ai/spex/blob/cli-v10.0.0/specs/packages/git-host.md#git-host-40 "Spex git-host-40"
