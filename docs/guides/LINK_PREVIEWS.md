# Link previews

`site/lib/share-pages.mjs` defines the card, copy and canonical destination for each route. Redirect aliases use the destination card. The Phone EQ share destination is `/android?tour=phone-eq`, which renders the Phone EQ section alone and has its own screenshot card. Recognized listening modes, Research Rankings and Song suggestions retain the query that selects the view. Account pages, saved collections and private shootout results use neutral artwork and `noindex` metadata.

Known unfurl crawlers get metadata-only HTML from the edge for registered routes. Shared shootout and iframe pages supply metadata through their app routes. Discord crawlers receive the animation URL when a card has motion artwork. Other previews use the still. Preview clients control their own display size, animation playback and cache lifetime.

- Generated stills are 2400 × 1260 JPEGs with full-resolution chroma.
- Pages where something moves (the players, the Peak & Dip Finder, Quick AutoEQ, Advanced Tuning and Choose a Comparison) also have an animation: 1920 × 1008 WebP, 30 frames a second, under 5 MiB. `motionSeconds` sets its length; a page without it has a still only.
- Other `*-motion.webp` and `*-motion.gif` files in `public/share/` belong to older posts and are not drawn again.
- The night scene's mountains are pictures in `site/components/mountains/`, rendered by `node scripts/generate-mountains.mjs` from the terrain in `scripts/mountains/terrain.c`. A normal build doesn't need to run it.
- Image URLs carry an artwork revision so clients can request refreshed media. Previously cached cards can still load their GIF URLs.

## Generate and check

Install the locked project dependencies, make the homepage Barlow fonts available to Fontconfig, and use FFmpeg with `libwebp_anim`.

```sh
node scripts/generate-share-cards.mjs
node scripts/generate-share-motion.mjs
node scripts/checks/application/check_share_previews.mjs
node scripts/checks/application/check_share_preview_routes.mjs
```

Use `--slug=<slug>` to draw one card. Every card is a scene in `scripts/share-scenes/`, made from the site's own components and styles and drawn in Chromium, so a card changes with the page it shows. Set two variables first:

- `YYEQ_SHARE_BENCHMARK_FIXTURES`: the reviewed benchmark's `fixtures.json`, with the measured curves. Keep it outside Git. Without it nothing is drawn, because the cards never show invented curves.
- `BROWSER_CHECK_PLAYWRIGHT`: the path of Playwright's `index.mjs`.

The renderer also needs an authorized local copy of the homepage song at `public/sample-assets/a.flac` for its waveform and spectrum. This recording is excluded from Git. To add a card, add a scene to `pages.tsx`, its slug to `SCENE_REST` in `render.mjs` and its page to `share-pages.mjs`.

The homepage print on the cards is the page's own `InkScene`. Its source is `scripts/share-artwork/ink-print.webp`; `scripts/generate-ink-scene.py` turns it into the masks in `site/components/ink/`. After changing it, draw the cards again and update `SHARE_SCENE_SHA256` in `share-pages.mjs`. `mountain-lake.webp` is the picture on the Wallpapers card: a capture of the night scene that the wallpapers and the About page show. Bump the artwork revision when publishing changed cards.

After an authorized deployment, verify the canonical URL, title, MIME type, dimensions and actual image response for the Discord and static crawler user agents. Check the corresponding browser destinations. A fresh page URL can help with testing a new Discord unfurl when the earlier card is cached.
