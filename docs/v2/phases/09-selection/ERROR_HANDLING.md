# Phase 09 · Hotel details and meals · error handling

Draft or missing hotel returns unavailable. Paused returns status only. Failed photo signing omits affected images. Retry reloads a failed page request.

Reject incorrect room count, party totals, ages, capacity, invalid servings, duplicate categories, checkout meals and client-supplied totals. Keep the last valid date and explain date errors. A dated empty menu overrides daily meals.

Availability conflicts return HTTP 409. Hide invalid estimates and keep edits. Refresh availability, choose another type or remove unavailable dishes and review again. A newly available recommendation can populate an empty editor. Without session storage, edits persist in memory until navigation. Refresh and review never reserve inventory.
