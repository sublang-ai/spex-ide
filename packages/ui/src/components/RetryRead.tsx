// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 SubLang International <https://sublang.ai>

import { useCallback, useState, type RefObject } from "react";
import { i18n } from "../i18n.js";

/** Repeat a failed package read beside its cause (playbook-library-137). */
export function RetryRead({ retry, returnFocus }: {
  retry: () => Promise<void>;
  returnFocus: RefObject<HTMLElement | null>;
}) {
  const [pending, setPending] = useState(false);
  // Keep the keyboard stop during the read. Only hand it off if Retry
  // still owns focus when it leaves, after React mounts the new action.
  const buttonRef = useCallback((button: HTMLButtonElement | null) => {
    if (!button) return;
    return () => {
      if (document.activeElement !== button) return;
      queueMicrotask(() => {
        if (document.activeElement === document.body) returnFocus.current?.focus();
      });
    };
  }, [returnFocus]);
  return (
    <button ref={buttonRef} type="button" className="ml-1 underline aria-disabled:opacity-50" aria-disabled={pending}
      onClick={() => {
        if (pending) return;
        setPending(true);
        void retry().finally(() => setPending(false));
      }}>
      {pending ? i18n._("Retrying…") : i18n._("Retry")}
    </button>
  );
}
