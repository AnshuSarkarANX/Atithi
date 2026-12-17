# Phase 08 · Destination search · error handling

- Invalid or duplicate parameters, impossible dates, ages outside 0–17, mismatched allocations and inverted price limits return 400. Correct the fields or clear filters. Failed requests leave applied URL state intact.
- A failed suggestion request still allows text search. A search failure offers Retry. Missing signed covers show Photo unavailable. If browser storage is disabled, search works without recent history.
- Empty results show separate alternatives only when they fit the same guests and dates and pass current filters. Recheck availability on explicit selection. Paused and draft properties do not enter the published view.
- Initial lint failed because the Node tests used URLSearchParams without an import. Added the node:url import. First browser screenshots showed duplicate forms after sorting because two siblings shared a React key. Distinct key prefixes fixed the issue. The final test asserted one destination field before every screenshot.
- Never log guest details or signing credentials. Public responses omit internal candidates, room numbers, guest data and private registration fields. Only signed links for published covers are returned.
