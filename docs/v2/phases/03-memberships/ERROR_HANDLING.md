# Phase 03 · Failures and recovery

| Response | Recovery |
|---|---|
| 400 invalid action, email, UUID or role | Correct the form. Extra identity and permission fields are rejected. |
| 401 invalid session | Sign in again. Remove stale private data. |
| 403 wrong account, unverified Google identity or lost access | Suppress previous roster and return to My hotels. Check current identity and membership. |
| 404 expired, cancelled, unrelated or consumed invitation | Refresh pending invitations. Owner can invite again. Protected owner mutations also fail. |
| 409 duplicate invite or membership | Refresh instead of creating another record. |
| 503 backend unavailable | Retry read. After an uncertain write, verify current state before repeating. |

Owner mutations target only the selected property. Team events are written atomically. Never log bearer tokens or real invite addresses in test evidence. A failed background read hides the roster. Signed-out and denied views retain recovery links.

Browser inspection caught the old hotel's name in another property's header. Replaced it with Atithi for team routes. A synthetic focus test initially dispatched a non-bubbling document event. TanStack Query listens on window, so the check was corrected to exercise the actual listener.
