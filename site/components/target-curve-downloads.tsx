"use client";

import { useState } from "react";
import AutoEqCurveStatus from "@/components/autoeq-curve-status";
import { downloadLocalFile } from "@/lib/channel-match-export";
import { targetCurveFile, type TargetCurve } from "@/lib/target-curve-file";
import { useAutoEqSourceCurves } from "@/lib/use-autoeq-source-curves";
import "./target-curve-downloads.css";

export function TargetCurveDownloads({ target }: { target: TargetCurve }) {
  const [open, setOpen] = useState(false);
  return <details className="target-curve-downloads" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary aria-label={`Download target: ${target.name}`}>Download target</summary>
    {open && <DownloadFormats target={target}/>}
  </details>;
}

function DownloadFormats({ target }: { target: TargetCurve }) {
  const source = useAutoEqSourceCurves([target.id]);
  const { points } = source.resolve(target);

  function download(format: "csv" | "txt") {
    if (!source.ready || points.length < 2) return;
    const file = targetCurveFile({ ...target, points }, format);
    downloadLocalFile(file.filename, file.text, file.mime);
  }

  return <div className="target-curve-download-formats" role="group" aria-label={`Download formats for ${target.name}`}>
    <AutoEqCurveStatus {...source}/>
    {source.ready && points.length < 2 && <span role="status">Curve data is unavailable.</span>}
    <button type="button" disabled={!source.ready || points.length < 2} onClick={() => download("csv")}>CSV</button>
    <button type="button" disabled={!source.ready || points.length < 2} onClick={() => download("txt")}>TXT</button>
  </div>;
}
