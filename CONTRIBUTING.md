# Contributing

This guide covers what goes into a commit, how to word it and what to check before sharing a change. For setup and testing, see [local setup](docs/LOCAL_SETUP.md) and the [engineering guide](docs/ENGINEERING.md).

## What goes into a commit

- **One purpose.** Keep a feature, a fix, a cleanup and a documentation change in separate commits.
- **Small enough to review.** Split a large release into the changes it contains, then tag the last commit as the release.
- **Complete.** Include the tests and documentation the change needs. Don't commit unfinished work to `main`.
- **No commits just for paperwork.** Put deployment and recovery records with the release they describe, or in the GitHub release notes.
- **Generated files travel with their source.** Update the source manifest in the same commit as the change that affects it.

## How to word it

Write the title for someone who has never seen the project.

- Start with a verb: Add, Fix, Improve, Remove, Update or Explain.
- Say what changed, in 72 characters or fewer.
- Use the names people see on the site.
- Leave out internal terms, tool names and words such as "WIP," "final" or "verified."
- Add the update number only to the commit that finishes a release.

Use the body to explain why the change was needed, how you checked it and any known limits.

| Instead of | Write |
| --- | --- |
| Publish update252 | Add waveform zoom to Personal tests |
| Record verified deployment and handoff | Include it with the release |
| Fix stuff from review | Fix keyboard focus in the headphone picker |

An example:

```text
Fix playback that ignored the first press

Pressing Play while a song was still loading did nothing.
Playback now starts as soon as the song is ready.

Checked with the playback suites and in Chrome on desktop.
Not checked in Safari.
```

## What to be mindful of

- **Listeners' data.** Explain any change to what is collected, shared, kept or deleted, and update the privacy notice with it.
- **Fair tests.** Keep names hidden, order random and eligibility rules intact unless the change is about them.
- **Honest claims.** State only what was tested. Say what wasn't.
- **Everyone's access.** Check keyboard use, text contrast, reduced motion and small screens.
- **Credit.** Record the source and license of music, measurements, artwork and code. AI assistance is credited in the [README](README.md#development).
- **Private information.** Never include credentials, personal details, participant records or private files. Leave out links to AI chats or sessions, and lines such as "Requested by." Check pull request text as well as commits.

## Before publishing

1. Read the whole diff, including generated files and images.
2. Run the checks listed in [AGENTS.md](AGENTS.md#verify-your-work).
3. Read the title and description as a stranger would.
4. For a visible change, save a screenshot for the design history.

Published history stays as it is. Correct a mistake with a new commit.
