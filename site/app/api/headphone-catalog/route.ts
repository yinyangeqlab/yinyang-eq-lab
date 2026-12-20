import { maintenanceResponse } from "@/lib/maintenance";
import autoEq from "@/data/autoeq-catalog.json";
import jaysAudio from "@/data/jaysaudio-catalog.json";
import studio from "@/data/peqdb-studio-catalog.json";
import jaysDownloads from "@/data/peqdb-studio-jays-downloads.json";

const cache = { headers: { "Cache-Control": "public, max-age=3600" } };

export async function GET(request: Request) {
  const maintenance = maintenanceResponse();
  if (maintenance) return maintenance;
  if (new URL(request.url).searchParams.get("catalog") === "peqdb-studio") {
    const jaysSourceFiles = jaysDownloads.graphVersion === studio.graphVersion ? jaysDownloads : undefined;
    return Response.json({ ...studio, jaysSourceFiles }, cache);
  }
  return Response.json({ source: "AutoEq + Jay's Audio", checkedAt: autoEq.checkedAt,
    entries: [
      ...autoEq.entries.map(entry => ({ ...entry, catalogProvider: "AutoEq" })),
      ...jaysAudio.entries.map(entry => ({ ...entry, catalogProvider: "Jay's Audio" })),
    ] }, cache);
}
