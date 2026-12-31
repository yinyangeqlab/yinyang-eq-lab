# Working on YinYang EQ

Guidance for contributors and coding agents. Start with the [README](README.md), then [local setup](docs/LOCAL_SETUP.md) and the [engineering guide](docs/ENGINEERING.md).

## Before you change anything

- Work on a branch from the current `main`. Fetch first, and check for unrelated changes in the working tree.
- Use the Node and npm versions pinned in `.nvmrc` and `package.json`.
- Use the commit identity configured for the repository. Commit hooks check it.
- Follow [CONTRIBUTING.md](CONTRIBUTING.md) for what belongs in a commit and how to word it.
- Committing, publishing and deploying are separate steps. Do each one only when it has been approved.

## Keep out of Git

The repository contains application code and reviewed deployment source. Never add credentials, participant records, recordings, private target data, stack configuration or state, private recovery details, or generated output.

## Verify your work

```sh
node scripts/check-live-source.mjs --source-only
npm run verify
npm run lint
```

After an intentional source change, review the diff and run `npm run source:refresh`. New files need explicit approval by path. Confirm review findings against the source before acting on them, and report anything you couldn't check.

## Protections to preserve

- Consent, withdrawal, deletion and private-data boundaries
- Private access and media controls, rate limits and the website Worker CPU limit
- Disabled public Worker URLs, edge burst protection and the independent cost guard
- Blinding, randomization and eligibility rules in listening tests

Test activity must never enter research, public rankings, song votes or participant Sync. Use a non-contributing test account for browser reviews. See [test account isolation](docs/ADMIN_TEST_ISOLATION.md).

## Interface changes

Reuse the existing components and styles. Check desktop and narrow layouts, keyboard focus, reduced motion and text contrast. Check native selects both closed and expanded: the option list needs its own readable background colors.

## Releases and recovery

- Check the [website Worker CPU limit and maintenance settings](docs/deployment/PULUMI_DEPLOYMENT.md#website-worker-cpu-and-maintenance) against the latest verified owner record. Preserve the CPU limit, owner-only lock and separate feature freeze unless the owner explicitly approves a change.
- Follow the [release versioning guide](docs/skills/yinyangeq-release-versioning/SKILL.md) for version labels and changelog entries.
- Read the [recorded live state](docs/deployment/LIVE_STATE.md) before choosing a baseline, and deploy only through the [guarded release command](docs/deployment/HOSTING_HANDOFF.md).
- Finish the current release's verification and recovery registration before deploying the next one.
- Database, schema and other risky data changes need an explicit backup decision. See [recovery](docs/RECOVERY.md).
- Review and release records describe the source they were written for. They don't approve new work.
