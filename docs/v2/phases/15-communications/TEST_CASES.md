# Phase 15 · Inquiries and notifications · test cases

| Scenario | Observed result | Evidence |
|---|---|---|
| 15-01 Inquiry lifecycle | Guest draft restored on reload. Hotel opened correct inquiry, answered once and resolved. Guest opened resolved thread and history. | Chrome, messages.sql |
| 15-02 Delivery failure | Failed test mailbox write retried without repeating confirmation or booking transition. Five consecutive failures exhausted retries. | messages.sql |
| Isolation | Other hotel, another recipient, another guest booking and revoked staff rejected. Browser roles cannot execute private delivery. | messages.sql |
| Pagination | Five unread and 20 history entries, with next page indicated. Reading updates personal count. | messages.sql |
| Concurrent submit and reply | Two submissions with one key returned same inquiry. Competing replies yielded one success, one conflict and one guest alert. | rehearse-properties.mjs |
| Booking alerts | Manager deadline, skipped stale reminder, capture, confirmation, tomorrow, cancellation and refund state notices exercised with synthetic records. | messages.sql |
| HTTP validation | Verified caller, bad targets, forged recipient, blank messages, invalid email and invalid pages checked. | communications.test.mjs |

Live Google redirect, hosted cron timing and real provider delivery were not tested. Browser used a local handler with simulated identity.
