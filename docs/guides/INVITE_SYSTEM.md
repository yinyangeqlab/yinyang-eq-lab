# Invite system

The site is open by default. An admin can switch on invitations on the admin page, for example during a private test. The setting is stored in the database and read on every request ([`site/lib/invite-settings.mjs`](../../site/lib/invite-settings.mjs)), so a change applies at once.

**Off (default).** Visitors need no code. The first visit creates a private browser session, which lasts up to a year and owns that browser's submissions. Pages don't mention invitations, and `/access` leads to the listening page.

**On.** Visitors need a one-time code. A code works once, and the session it opens lasts 48 hours. An admin can revoke it earlier. Browser sessions from the open period can't enter, but still allow people to manage and delete their data. They work again when invitations are switched off.

Either way, sharing results stays optional, and admin pages, private media, rate limits and cost limits keep their own protection.

`node scripts/checks/access-and-data/check_yinyangeq_gate.mjs` covers both states with made-up data.
