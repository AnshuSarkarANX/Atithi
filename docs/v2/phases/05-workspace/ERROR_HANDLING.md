# Phase 05 · My hotels and property dashboard · error handling

- Missing session or revoked membership clears the previous result on an authorization response. Return to My hotels or sign in again. A property ID never grants membership.
- Initial load failure provides Retry. A failed refresh preserves only the same query’s timestamped data with a warning. Switching properties changes the key and unmounts the old view.
- Stale revisions and duplicate completions return 409. Reopen the dashboard before retrying. Property locking and unique milestone rows prevent duplicate credit. A failed dish or policy update rolls back with its credit.
- A skipped option earns nothing. Select an explicit answer before saving. Invalid or multi-section requests return 400. Existing settings cannot be overwritten through completion.
- Missing photos leave the hotel name and actions usable. Cover URLs expire after two minutes. During verification the initial location repeated identical city and locality values. The query now drops the duplicate.
