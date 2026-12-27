import { publicWriteGate } from "@/lib/public-write-gate";
import { readJsonObject, requestInputResponse } from "@/lib/request-json";
import { EmbedInputError, parseRun, summarize } from "@/lib/embed-shootout";
import { getShootout, insertRun, loadRuns, loadTargets } from "@/lib/embed-store";

const noStore = { "Cache-Control": "private, no-store" };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * Stores one finished run anonymously, then reveals the targets and the crowd
 * so far. Nothing identifying the listener is read from the request body or stored:
 * the optional run ID is new for every run and only keeps a repeated send from counting twice.
 * `stored` is false for a repeat listen and for a run after the listener limit: both still reveal the targets.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const limited = await publicWriteGate(request);
    if (limited) return limited;
    const { id } = await params;
    const shootout = await getShootout(id);
    if (!shootout) return Response.json({ error: "This shootout has ended or does not exist." }, { status: 404, headers: noStore });
    const loaded = await loadTargets(shootout.targetIds);
    if (!loaded) return Response.json({ error: "This shootout is no longer available." }, { status: 404, headers: noStore });
    const body = await readJsonObject(request, 4096);
    const run = parseRun(loaded.length, body);
    const runId = typeof body.run === "string" && uuid.test(body.run) ? body.run : undefined;
    const stored = body.practice !== true && await insertRun(id, { ...run, id: runId });
    const summary = summarize(loaded.length, await loadRuns(id));
    return Response.json({
      reveal: loaded, stored,
      crowd: { runs: summary.runs, targets: summary.targets.map(({ index, score, favorite }) => ({ index, score, favorite })) },
    }, { status: 201, headers: noStore });
  } catch (error) {
    if (error instanceof EmbedInputError) return Response.json({ error: error.message }, { status: 400, headers: noStore });
    return requestInputResponse(error) ?? Response.json({ error: "Your picks could not be saved. Try again." }, { status: 503, headers: noStore });
  }
}
