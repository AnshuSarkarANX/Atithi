# Phase 07 · Rates and room matching · error handling

- Invalid dates, precision, counts, child ages or mismatched splits return 400. Correct the form and retry. Dates start today or later in India. End dates are exclusive.
- Expired authentication or denied membership hides the workspace. The database checks role and property before reading rules or accepting writes. Return to My hotels and verify access.
- Overlapping prices for a type or conflicting physical allocations return 409. No partial write. Remove the conflicting rule after reviewing it or choose another interval. Bookings cannot be removed through the rules interface. Existing holds keep their saved terms.
- A failed refresh keeps the prior schedule with a warning. Refresh before repeating an uncertain write. A new preview, changed search inputs or saved rule clears obsolete match results. No exact match yields no booking total. An alternative count requires a new search.
- Initial rehearsal found an ambiguous amount column in the rule list. Qualifying the rate_rules column fixed it. Both migration paths and all SQL cases passed on rerun. Keep credentials and guest records out of diagnostics.
