# Phase 09 · Hotel details and meals · test cases

Use [Pine Ridge Inn](HOW_TO_TEST.md) for browser checks. See [handler tests](../../../../tests/selection.test.mjs) and [SQL checks](../../../../supabase/tests/selection.sql) for isolated fixtures.

| Scenario | Expected and observed | Result |
|---|---|---|
| Five adults, two rooms | Triple + Double ₹7,000 changes to Family + Single ₹7,300 | Passed at both widths |
| Overcapacity | Four in Triple shows a warning. Other edits preserved | Passed |
| Dinner repeated, second night skipped | ₹7,500 then ₹7,400. Checkout attempt keeps second night and shows warning | Passed |
| Room 2 breakfast, reload and review | ₹7,440 preserved. Original filtered URL restored on return | Passed |
| Price injection, duplicate meal category, invalid quantity or date | Server rejects invalid choices | Passed |
| Change requested split | Exact party and child ages enforced | Passed |
| Property visibility | Public room types omit unit IDs. Paused reveals status only. Draft hidden | Passed |
| Hosted signing, offline retry, keyboard-only journey | Verify on isolated staging before release | Pending |

First browser run timed out locating the room type by label. Using the combobox role and accessible name resolved the harness issue. First successful run showed silent date rejection. Added a visible warning and verified it at both widths.
