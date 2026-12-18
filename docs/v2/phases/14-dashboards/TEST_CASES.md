# Phase 14 · Operational metrics · test cases

| Scenario | Observed result | Evidence |
|---|---|---|
| 14-01 Partial check-in | One actual guest, one party still arriving, two occupied or reserved tonight. Tomorrow one booking for four guests. Seven days 8/19 nights. V2 balance ₹6,000.50. | metrics.sql |
| 14-02 Zero capacity and failure | Null percentage with no active rooms. Unavailable in browser. HTTP 503 keeps timestamped results. Retry restores data. 403 clears it. | metrics.sql and Chrome |
| Range and isolation | Oversized window, other hotel and forged filters rejected. Portfolio excludes detailed rows. | metrics.sql and property-team.test.mjs |
| Actual history | No-show released. Past visit counted on both nights. Future selection preserves current presence. | metrics.sql |
| Online payment states | Five-person held and pending bookings grouped separately. Neither adds forecast nights. | room_journey.sql |
| Navigation | Presets, invalid and valid custom dates, matching front desk reference, switch to empty hotel, no horizontal page overflow. | Chrome at both widths |

All checks above used synthetic local data. Hosted OAuth, production-scale performance and real provider events remain outside this pass.
