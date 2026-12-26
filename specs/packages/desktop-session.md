<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai> -->

# desktop-session: Desktop Session Flow

## Intent

This package covers the flow that makes Spex a product: a Boss runs a live playbook session inside the packaged desktop app.
The flow spans the shell (process topology and packaging), the core service (session lifecycle and record streaming), and the run view (rendering) — no single package owns it; the behavior emerges only when the three work together.

## External Behavior

### desktop-session-1

Where the packaged desktop app is installed with a valid shared config, when the Boss starts a session for a registered project and completes a turn, the app shall present the session in the run view from the record stream delivered over the same WebSocket protocol a browser client would use [[app-shell-10](app-shell.md#app-shell-10)] [[core-service-7](core-service.md#core-service-7)]:

- Every non-hidden record the embedded runtime emits reaches the run view through that protocol.
- The view presents the session from that received stream alone.
- No record marked hidden appears in the view [[core-service-8](core-service.md#core-service-8)].

### desktop-session-2

While the app window is not focused, when consecutive readings of the attention queue [[core-service-49](core-service.md#core-service-49)] go from no questions to one or more for the same project and session, the attention shall surface at every layer the Boss can see: the shell's OS notification [[app-shell-51](app-shell.md#app-shell-51)] and, on macOS, its dock badge [[app-shell-4](app-shell.md#app-shell-4)], and the run view's waiting banner [[run-view-9](run-view.md#run-view-9)].

## Verification

### desktop-session-3

Where a packaged build is installed with an agent backed by a fake adapter, when the acceptance suite launches the app, starts a session, and completes a Boss turn, the suite shall assert the whole chain end to end: the run view presents every non-hidden record received over the WebSocket protocol [[desktop-session-1](#desktop-session-1)], and with the window unfocused, a change from zero questions to one or more for that project and session across consecutive readings brings up the OS notification, the waiting banner and, on macOS, the dock badge [[desktop-session-2](#desktop-session-2)].

### desktop-session-4

Where a fixture session emits records marked hidden, when the acceptance suite drives the packaged app through that session, the suite shall assert that no hidden record appears in the run view [[desktop-session-1](#desktop-session-1)], keeping judge and router traffic invisible.
