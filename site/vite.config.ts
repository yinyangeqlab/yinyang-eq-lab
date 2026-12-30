import { join } from "node:path";
import { peqdbLocalAssets } from "../scripts/build/peqdb-local-assets.mjs";
import vinext from "vinext";
import { defineConfig, type Plugin } from "vite";
import hostingConfig from "../.openai/hosting.json";
import { readExecutionProfile } from "../scripts/execution-profile.mjs";
import { sites } from "../scripts/build/sites-vite-plugin";
import { migrationsRoot, publicRoot, repositoryRoot, siteBuildRoot } from "../scripts/project-paths.mjs";

const SITE_CREATOR_PLACEHOLDER_DATABASE_ID =
  "00000000-0000-4000-8000-000000000000";

const { d1, r2 } = hostingConfig;

// macOS Seatbelt blocks FSEvents, so sandboxed previews need polling for HMR.
const isSeatbeltSandbox = process.env.CODEX_SANDBOX === "seatbelt";
const managedLinux = readExecutionProfile() === "managed-linux";

// Keep Vinext's HTML-limited crawlers and include Googlebot so article metadata
// is delivered in the initial <head>. Regular browsers keep streaming metadata.
const htmlLimitedBots = new RegExp([
  String.raw`Googlebot|(?:^|[^\w-])[\w-]+-Google|Google-[\w-]+`,
  "Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare",
  "quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit",
  "facebookcatalog|meta-externalagent|meta-externalfetcher|Twitterbot|LinkedInBot|Slackbot",
  "Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight",
].join("|"), "i");

const localBindingConfig = {
  assets: { binding: "ASSETS" },
  main: join(repositoryRoot, "scripts/build/sites-worker.ts"),
  compatibility_flags: ["nodejs_compat"],
  d1_databases: d1
    ? [
        {
          binding: d1,
          database_name: "site-creator-d1",
          database_id: SITE_CREATOR_PLACEHOLDER_DATABASE_ID,
        },
      ]
    : [],
  r2_buckets: r2
    ? [
        {
          binding: r2,
          bucket_name: "site-creator-r2",
        },
      ]
    : [],
};

// One file for the icons that several parts of the site use. Alone, each is a download of about 0.2 KB.
// It runs after vinext, whose own groups come first: otherwise React, which the icons import, would move into this file.
const sharedClientChunks: Plugin = {
  name: "yinyang-shared-chunks",
  enforce: "post",
  config: () => ({
    environments: { client: { build: { rolldownOptions: { output: { codeSplitting: {
      groups: [
        { name: "icons", test: /[\\/]node_modules[\\/]lucide-react[\\/]/, minShareCount: 2 },
        // The players share these small control modules, with the headphone sides. Keep their dependencies in the existing shared chunks.
        // The icon on Generate AutoEQ is here too: only that page uses it, and its own script is the largest of the site.
        {
          name: "playback-controls",
          minSize: 0, // vinext normally leaves groups smaller than 10 KB split apart.
          test: /[\\/]site[\\/](?:lib[\\/](?:playback-shortcuts|use-playback-shortcut-context|tuning-playback-owner|ear-setup|use-ear-setup|ear-setup-audio)\.ts|components[\\/](?:play-button|ear-setup)\.tsx)$|[\\/]lucide-react[\\/].*[\\/]sparkles\.[a-z]+$/,
          includeDependenciesRecursively: false,
        },
      ],
    } } } } } },
  }),
};

export default defineConfig(async () => {
  // Use Miniflare's local Request.cf placeholder unless fetching is requested.
  process.env.CLOUDFLARE_CF_FETCH_ENABLED ??= "false";
  process.env.WRANGLER_SEND_METRICS ??= "false";

  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= "false";
  process.env.WRANGLER_LOG_PATH ??= join(repositoryRoot, ".wrangler/logs");
  process.env.WRANGLER_REGISTRY_PATH ??= join(repositoryRoot, ".wrangler/dev-registry");
  process.env.MINIFLARE_REGISTRY_PATH ??= join(repositoryRoot, ".wrangler/registry");

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  return {
    worker: { plugins: () => [peqdbLocalAssets({ buildDir: siteBuildRoot })] },
    envDir: repositoryRoot,
    publicDir: publicRoot,
    build: { copyPublicDir: false },
    server: {
      // Only this computer can open the local server, and a taken port is an error instead of another address.
      ...(managedLinux
        ? { host: "0.0.0.0", allowedHosts: ["terminal.local"] }
        : { host: "127.0.0.1" }),
      strictPort: true,
      // This list replaces Vite's own, so it repeats it. The last entry holds local session files.
      fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.sites-runtime/**"] },
      watch: {
        ignored: ["**/.sites-runtime/**"],
        ...(isSeatbeltSandbox ? { useFsEvents: false, usePolling: true } : {}),
      },
    },
    plugins: [
      peqdbLocalAssets({ buildDir: siteBuildRoot }),
      vinext({ nextConfig: { htmlLimitedBots } }),
      sharedClientChunks,
      sites({ mockAuth: !managedLinux, repositoryRoot, buildRoot: siteBuildRoot, migrationsRoot }),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        inspectorPort: false,
        persistState: { path: join(repositoryRoot, ".wrangler/state") },
        config: localBindingConfig,
      }),
    ],
  };
});
