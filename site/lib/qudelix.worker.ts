import { buildQuickQudelixExport, fitChannelMatch } from "./platform-eq-export";
import type { ChannelMatch } from "./channel-balance";
import type { ExportJob, WorkerReply } from "./qudelix-choice";

/** Each message brings its own copy of the pair. The first one is used throughout, because the rankings are kept with it. */
let pair: ChannelMatch | undefined;
const reply = (message: WorkerReply) => self.postMessage(message);

self.onmessage = ({ data: { settings, request } }: MessageEvent<ExportJob>) => {
  // The page waits only a while for this first sign. The answer may take long on a slow phone.
  reply({ started: true });
  if (request) reply({ fitted: fitChannelMatch({ ...request, match: pair ??= request.match }) });
  if (!settings) return;
  const choice = buildQuickQudelixExport(settings);
  reply({ choice, place: [settings.preferred, ...settings.ranked].findIndex(fit => fit === choice.fit) });
};
