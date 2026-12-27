# Shareable shootouts

Anyone can make a small blind test and send the link to friends. [Create one](https://yinyangeq.com/share-shootout). Link pictures are covered in [link previews](LINK_PREVIEWS.md).

| Address | Purpose |
| --- | --- |
| `/share-shootout` | Choose 2 to 4 targets and create the shootout |
| `/s/<id>` | Take the test |
| `/embed/<id>` | The same test for an iframe on another site |
| `/s/<id>/results` | Results, only with the private link |

## For the person who shares

They get a public link, an iframe snippet and a private results link. The key for the results is in the part of the address after `#`, which browsers don't send to the server when they open the page. The server stores only a hash of it. The site's admin sees the results only if the sharer switches that on, and the sharer can switch it off again or delete the shootout.

## For the listener

- The test uses made-up sounds or a file from the device, which never leaves the browser.
- Sides and order are shuffled, and A and B are matched in loudness. Names appear after the answers are sent.
- Looking at the curves first is allowed. The run is then marked and left out of every score.

## What is stored

Each run holds its answers, the hour, the sound that was used, an optional listening setup and whether the curves were seen. No account, cookie, IP address or exact time is stored with it. A shootout keeps up to 2,000 runs. Later listeners still see their own result.

A shootout stops being available 180 days after it was created or its results page was last opened. It is then deleted the next time someone creates a shootout or opens an expired one.

## Which targets can be chosen

The page sends curve values to every visitor. Only targets with a license that allows redistribution can therefore be chosen: MIT or CC BY 4.0, listed in `EMBED_ALLOWED_LICENSES` in [`site/lib/embed-store.ts`](../../site/lib/embed-store.ts). Curves are sent as 28 one-third-octave bands.

## Embedding

The iframe works on sites that allow iframes. Only `/embed/<id>` may be framed; every other page refuses it. Discord shows a preview card that opens the test in the browser.

## Checks

```sh
node scripts/checks/application/check_share_previews.mjs
node --experimental-strip-types scripts/checks/application/check_embed_shootout.mjs
node scripts/checks/access-and-data/check_yinyangeq_gate.mjs
```
