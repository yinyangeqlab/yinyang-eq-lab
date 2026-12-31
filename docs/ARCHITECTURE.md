# Architecture

YinYang EQ is one web application on Cloudflare Workers with one SQLite database (D1). Audio playback, curve fitting and graphs run in the visitor's browser. The server delivers pages and recordings, checks access and consent, and stores what people agreed to share.

```mermaid
flowchart LR
  subgraph Browser
    ui[React pages] --> audio[Web Audio player]
    ui --> fit[Web Worker: curve fitting]
    ui --> store[(Saved EQs and results)]
  end
  subgraph Cloudflare
    gate[Access gate] --> app[Application: pages and API]
    gate --> files[Static files and recordings]
    app --> db[(D1 database)]
    gate --> db
    guard[Cost guard Worker]
  end
  ui --> gate
  audio --> gate
  ui --> catalog[Public measurement files on GitHub]
```

## Where things run

| Part | Responsibility | Source |
| --- | --- | --- |
| Browser | Playback, EQ, fitting, graphs, saved EQs and results | [`site/components/`](../site/components), [`site/lib/`](../site/lib) |
| Access gate | Sessions, rate limits, consent, recordings, security headers | [`private-gate.mjs`](../infra/pulumi/private-gate.mjs) |
| Application | Page rendering and the API routes | [`site/app/`](../site/app) |
| Database | Targets, trials, votes, permissions, optional Sync | [`schema.ts`](../site/db/schema.ts), [`site/drizzle/`](../site/drizzle) |
| Cost guard | Reads usage and can block the site at the network edge | [`infra/cost-guard/`](../infra/cost-guard) |

The gate and the application are deployed together as one Worker. The cost guard is a separate Worker.

## How a page is made

1. Listed public files, such as scripts and brand images, are served without running the Worker. Every other request reaches the gate first.
2. The gate applies rate limits. When a browser opens a tool for the first time, it creates an anonymous session. The browser holds random tokens in cookies that scripts cannot read, and the database holds only their hashes.
3. The gate removes any identity headers the browser sent, adds its own, and passes the request to the application. Public pages such as the home page, the guides and the privacy notice need no session.
4. The application is written in TypeScript with React and Next.js, and built with Vite through vinext. The Worker renders the first HTML and the browser takes over from there.
5. Advanced Tuning and Quick AutoEQ share one player in the shared layout, so music keeps playing when a link inside one tool leads to the other. The main tabs and section links load a new page, which stops it.

Recordings are stored in pieces. The Worker streams them after the access check and supports seeking. Files that visitors choose for listening are opened in the browser and are not uploaded.

## How an EQ is made

1. The visitor picks a headphone measurement from a public catalog or opens a file. The measurement is subtracted from the target curve to get the correction the headphones need.
2. A Web Worker, a background thread in the browser, fits filters to that correction, so the page stays responsive. The main fitter is All-Band Fit, in [`joint-fit.ts`](../site/lib/joint-fit.ts).
3. All-Band Fit builds several starting layouts by repeatedly adding the filter shape that removes the most error. It then adjusts the frequency, gain and width of all filters together with damped least squares, and keeps the best result. The overall level is left free, because it can be set separately.
4. A louder version gives up a little accuracy so that the preset needs less volume reduction. PEQdB Standard and PEQdB Precise, an open-source C fitter compiled to WebAssembly, are offered as alternatives. [How PEQdB is integrated](PEQDB_AUTOEQ.md)
5. The preamp accounts for the highest predicted boost. The player also checks song peaks and reserves headroom. These estimates cannot guarantee that every signal or playback chain stays below clipping.
6. For listening, the same filters become Web Audio nodes with explicit coefficients. Presets are exported as text or as files for specific apps and devices.

The [fitter benchmark](https://yinyangeq.com/glossary/eq-fitting) compares the methods on public measurements.

## How the Android apps connect

[YYEQ 5K, YYEQ PhoneEQ and App Manager](https://github.com/yinyangeqlab/yinyang-android) are built and released separately from the website. Both EQ apps can fit local files offline. When online, they can fetch a compatible [fitter update](PEQDB_AUTOEQ.md) and refresh their catalogs.

The browser approves each app separately through [Linked Phones](https://yinyangeq.com/companion-link). PhoneEQ can read saved EQs and their channel matches. YYEQ 5K can also read measurements, request Personal ranks and save selected items with permission. Disconnecting ends account access. Local presets stay on the phone. [App permissions and retention](https://yinyangeq.com/privacy#privacy-linked-android-apps)

## How a blind vote is counted

1. The server picks two approved targets, randomizes which one is A, and stores the trial under the visitor's session. Now and then both sides are the same target, as a check.
2. The browser fits both targets with the same method and plays them at a matched level. In a ranked test, voting unlocks after five seconds of the same passage on each side.
3. The server accepts a vote only if it matches its own trial and a completed listening record from the same visitor. Each trial can be used once.
4. Rankings are calculated from the stored votes with a regularized Bradley–Terry model. Each participant group has the same total weight. Places are assigned within connected groups of targets. [Research protocol](research/RESEARCH_PROTOCOL.md)

## Where privacy is enforced

- **Consent:** research contributions from the listening and tuning tools need a current agreement. The gate, the API route and a database trigger each check for it, so hiding a button is never the only protection.
- **Ownership:** these contributions are linked to the anonymous account behind the session. People can list and delete their own in My Data.
- **Shared shootouts:** friends can answer a shared shootout without an account. The gate removes cookies and identity headers, and the answers are stored without an identity.
- **Deletion:** related records are removed from the database in one transaction, and daily deletion counts contain no identity. Changing or deleting a vote also makes the cached rankings out of date.
- **Local by default:** saved EQs, results and private targets are kept in browser storage. Sync is optional, and the server checks that it is allowed for the account and switched on for the device.
- **Limits:** request sizes and rates are limited before the database is used. If a protected write cannot be checked, it is refused.

The [privacy notice](https://yinyangeq.com/privacy) lists what is stored and what remains after deletion. [Participant protections](research/PARTICIPANT_PROTECTIONS.md) explains the research rules.

## How it is checked and released

- `npm run verify` runs the public regression suites. They cover fitting, playback, consent, access, deletion, Sync and rankings, and use made-up data only.
- GitHub Actions runs those suites, type checking, lint and a check of the source inventory on pull requests and on every push to `main`.
- Pulumi describes the application Worker, database and storage. A release applies a plan that was reviewed beforehand, and a preflight check compares the live version with the release records first.
- Each release has a build number, notes and a verification record. [Engineering guide](ENGINEERING.md) · [Rebuild guide](REBUILD.md) · [Recovery](RECOVERY.md)

## Known limits

- Listening time is reported by the browser. The server can check that it is consistent, but not that someone listened attentively or wore headphones.
- Names are hidden during a blind test, but the EQ is calculated in the browser. Someone who inspects the page can find out which target is playing.
- Participants choose to take part and use their own equipment, so the rankings describe them and not all listeners.
- The local preview runs the application without the production gate. The gate has its own tests.
- Recordings, target curve data and production settings are not in the repository, so a fresh clone cannot reproduce the full site.
