# Link previews

`site/lib/share-pages.mjs` defines the card, copy and canonical destination for each route. Redirect aliases use the destination card. Recognized listening modes, Research Rankings and Song suggestions retain the query that selects the view. Account pages, saved collections and private shootout results use neutral artwork and `noindex` metadata.

Known unfurl crawlers get metadata-only HTML from the edge for registered routes. Shared shootout and iframe pages supply metadata through their app routes. Discord crawlers receive the animation URL when a card has motion artwork. Other previews use the still. Preview clients control their own display size, animation playback and cache lifetime.

- Generated stills are 2400 × 1260 JPEGs with full-resolution chroma.
- Motion files are 1920 × 1008 lossless WebP with a 60 Hz frame timeline. The homepage uses a still of the night scene.
- Image URLs carry an artwork revision so clients can request refreshed media. Previously cached cards can still load their GIF URLs.

## Generate and check

Install the locked project dependencies, make the homepage Barlow fonts available to Fontconfig, and use FFmpeg with `libwebp_anim`.

```sh
node scripts/generate-share-cards.mjs
node scripts/generate-share-motion.mjs
node scripts/checks/application/check_share_previews.mjs
node scripts/checks/application/check_share_preview_routes.mjs
```

Use `--slug=<slug>` to regenerate one card. To regenerate the Quick AutoEQ card, set `YYEQ_SHARE_BENCHMARK_FIXTURES` to the reviewed public benchmark's `fixtures.json`. The generator checks the plotted fit against the published CSV before writing the JPEG. Keep the fixture file outside Git. Bump the artwork revision when publishing changed artwork.

After an authorized deployment, verify the canonical URL, title, MIME type, dimensions and actual image response for the Discord and static crawler user agents. Check the corresponding browser destinations. A fresh page URL can help with testing a new Discord unfurl when the earlier card is cached.
