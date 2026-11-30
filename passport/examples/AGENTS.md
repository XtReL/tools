# AGENTS.md

Project: Salon booking bot. It was run in another model and moved here. Below is what you need to know before any task in this folder.

## What it is and who uses it
A Telegram bot clients use to book a stylist. Used by the front desk and about 300 clients.

## Decisions already made
- Bookings live in a Google Sheet (why: the front desk edits it herself and never asked for a database)
- Reminder 3 hours before, not a day before (why: a day ahead, clients forget and do not show up)
Do not revisit these decisions unless asked directly.

## Constraints
Do not change the sheet format, payroll is calculated from it. No paid services.

## Status
- [confirmed] Booking and cancelling work
- [claimed] Owner promised Instagram access for leads from there
- [not verified] Reminders after the server move
"claimed" means promised but not done. "not verified" means nobody knows yet whether it works.

## Next step
Connect Instagram leads once access arrives.

## How to use this file
- If a task depends on an item marked "claimed" or "not verified", say so first and do not treat it as done.
- When an item is done and verified, propose an edit to the "Status" section of this file.
- A direct request in chat overrides this file. If it conflicts with a decision above, ask first.
