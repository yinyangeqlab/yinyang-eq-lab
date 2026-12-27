"use client";
import { recordAdminTestIfNeeded, saveAdminTestRecord } from "@/lib/admin-test-store";

import MeasurementFileDrop from "@/components/measurement-file-drop";
import MeasurementRigField from "@/components/measurement-rig-field";
import DataChoicesEditor from "@/components/data-choices-editor";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pencil, Plus, X } from "lucide-react";
import { parseCurve } from "@/lib/curves";
import { sideLevels } from "@/lib/file-measurement";
import { fileText } from "@/lib/file-text";
import { isImportedMeasurement, type HeadphoneMeasurement } from "@/lib/measurement";
import { measurementResponses, type MeasurementUploadMode } from "@/lib/measurement-upload";
import { at } from "@/lib/channel-balance";
import { OVER_EAR_ONLY_RIG, isOverEarOnlyRig } from "@/lib/measurement-rig";
import { parseChannelMatchPreset } from "@/lib/peq-preset";
import { VOTE_DATA_NOTICE_VERSION } from "@/lib/vote-data-notice";

type Attachment = "single" | "left" | "right" | "preset";

export default function MeasurementManager({
  rows,
  selectedId,
  editId,
  onAdd,
  onUpdate,
  onDelete,
  onSelect,
  adminTestOnly=false,
  embedded=false,
  sourceFilter
}: {
  sourceFilter?: ReactNode;
    embedded?:boolean;
    adminTestOnly?:boolean;
    rows: HeadphoneMeasurement[];
    selectedId: string;
    editId?: string | null;
    onAdd: (row: HeadphoneMeasurement) => void;
    onUpdate: (row: HeadphoneMeasurement) => void;
    onDelete: (id: string) => void;
    onSelect: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const visible = rows.filter(row=>[row.name,row.device,row.rig].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const [uploadMode, setUploadMode] = useState<MeasurementUploadMode>(editId ? "keep" : "paired");
  const [error, setError] = useState("");
  const [contribute, setContribute] = useState(false),[rights,setRights]=useState(false);
  const formRef=useRef<HTMLFormElement>(null),revision=useRef(0);
  const [review,setReview]=useState<{files:string[];revision:number;contribute:boolean;rights:boolean}|null>(null);
  function invalidateApproval(){revision.current++;setContribute(false);setRights(false);}
  function reviewContribution(){
    const form=formRef.current;
    if(!form)return;
    const data=new FormData(form),files=['file','leftFile','rightFile'].map(key=>data.get(key)).filter((file):file is File=>file instanceof File&&file.size>0)
      .map(file=>file.name);
    if(!files.length){setError('Choose or reattach the original measurement files before reviewing contribution.');return;}
    setError('');
    setReview({files,revision:revision.current,contribute,rights});
  }
  const [contributionStatus, setContributionStatus] = useState("");
  const [editing, setEditing] = useState<HeadphoneMeasurement | null>(() => rows.find(row => row.id === editId) ?? null);
  // Removing a saved headphone asks first, in the same dialog as the headphone search (owner, 2026-12-12).
  const [removing,setRemoving]=useState<HeadphoneMeasurement|null>(null);
  const [editorOpen, setEditorOpen] = useState(!!editId || !embedded && !rows.length);
  const [removed, setRemoved] = useState<Attachment[]>([]);
  /** What to know about the levels of the two files chosen for a pair. */
  const [pairNote, setPairNote] = useState<string>();
  const pairRequest = useRef(0);
  const isRemoved = (kind: Attachment) => removed.includes(kind);
  function beginEdit(row: HeadphoneMeasurement | null) {
    setUploadMode(row ? "keep" : "paired");
    setEditorOpen(!!row || !embedded && !rows.length);
    invalidateApproval();
    setReview(null);
    setEditing(row);
    setRemoved([]);
    pairRequest.current++; setPairNote(undefined);
    setError("");
    setContribute(false);
    setContributionStatus("");
  }
  /** The levels for the channel match once a side has a new file: its own beside the saved one of the other side. */
  function newSideLevels(leftText?: string, rightText?: string) {
    const level = (kind: "left" | "right", text: string | undefined, saved: number | undefined) => text !== undefined ? at(parseCurve(text, false), 1000) : isRemoved(kind) ? undefined : saved;
    return sideLevels(level("left", leftText, editing?.leftLevelDb), level("right", rightText, editing?.rightLevelDb));
  }
  async function comparePair() {
    invalidateApproval();
    const request = ++pairRequest.current, data = formRef.current && new FormData(formRef.current);
    setPairNote(undefined);
    const [left, right] = await Promise.all(["leftFile", "rightFile"].map(name => {
      const file = data?.get(name);
      return file instanceof File && file.name && file.size <= 4_000_000 ? fileText(file) : undefined;
    })).catch(() => []);
    if (request !== pairRequest.current || left === undefined && right === undefined) return;
    // A file that cannot be read is explained when the measurement is saved.
    try { setPairNote(newSideLevels(left, right).note); } catch { /* No levels to compare. */ }
  }
  async function saveFromForm(form: HTMLFormElement) {
    const data = new FormData(form);
    const file = data.get("file"), leftFile = data.get("leftFile"), rightFile = data.get("rightFile"), presetFile = data.get("channelMatchFile");
    for (const attachment of [file, leftFile, rightFile]) if (attachment instanceof File && attachment.size > 4_000_000) throw new Error("Measurement file exceeds 4 MB.");
    if (presetFile instanceof File && presetFile.size > 200_000) throw new Error("Preset file exceeds 200 KB.");
    // A field nobody used holds a file without a name. A chosen file is always read, so an empty one is refused with a reason.
    const chosenText = async (value: FormDataEntryValue | null) => value instanceof File && value.name ? fileText(value) : undefined;
    const primaryText = await chosenText(file), leftText = await chosenText(leftFile), rightText = await chosenText(rightFile), presetText = await chosenText(presetFile);
    const responseChanged = primaryText !== undefined || leftText !== undefined || rightText !== undefined || removed.some(kind => kind !== "preset");
    const oldSingle = editing?.singlePoints ?? (editing && !editing.leftPoints && !editing.rightPoints ? editing.points : undefined);
    const single = primaryText !== undefined ? parseCurve(primaryText, true, true) : isRemoved("single") || uploadMode === "paired" ? undefined : oldSingle;
    const left = leftText !== undefined ? parseCurve(leftText, true, true) : isRemoved("left") || uploadMode === "shared" ? undefined : editing?.leftPoints;
    const right = rightText !== undefined ? parseCurve(rightText, true, true) : isRemoved("right") || uploadMode === "shared" ? undefined : editing?.rightPoints;
    const { singlePoints, leftPoints, rightPoints, points } = measurementResponses(
      uploadMode,
      single,
      left,
      right,
      responseChanged
    );
    const channelMatchPreset = presetText !== undefined
      ? parseChannelMatchPreset(presetText)
      : isRemoved("preset") ? undefined : editing?.channelMatchPreset;
    const requestedMode = data.get("channelMatchMode") === "custom" ? "custom" : "auto";
    if (requestedMode === "custom" && !channelMatchPreset && !isRemoved("preset")) throw new Error(
      "Attach a two-channel CH: 0 / CH: 1 preset or choose automatic matching."
    );
    const channelMatchMode = requestedMode === "custom" && channelMatchPreset ? "custom" : "auto";
    const { leftLevelDb, rightLevelDb } = leftText !== undefined || rightText !== undefined ? newSideLevels(leftText, rightText)
      : { leftLevelDb: isRemoved("left") ? undefined : editing?.leftLevelDb, rightLevelDb: isRemoved("right") ? undefined : editing?.rightLevelDb };
    const device = String(data.get("device") ?? "").trim(), notes = String(data.get("notes") ?? "").trim(), source = String(data.get("source") ?? "").trim();
    // With another response or another model it is the listener's own, and nobody else is named as its source.
    const imported = !!editing && isImportedMeasurement(editing), ownNow = imported && (responseChanged || device !== editing.device);
    const row: HeadphoneMeasurement = {
      id: editing && (!adminTestOnly || editing.adminTestOnly) ? editing.id : crypto.randomUUID(),
        name: String(data.get("name") ?? "").trim(),
        device,
      type: data.get("type") === "oe" ? "oe" : "ie", rig: String(data.get("rig") ?? "").trim(),
      fit: String(data.get("fit") ?? "").trim(), notes: imported && responseChanged ? notes.replace(/^Imported from (?:(?!\. ).)+(?:\n|$)/i, "") : notes,
      source: imported && responseChanged && source === editing.source ? "" : source,
      companionOrigin: editing?.companionOrigin,
      origin: ownNow ? "upload" : editing?.origin ?? (imported ? "imported" : "upload"),
      driverType: String(data.get("driverType") ?? "").trim(),
      nozzleDiameterMm: data.get("nozzleDiameterMm") ? Number(data.get("nozzleDiameterMm")) : undefined,
      points,
      singlePoints, leftPoints, rightPoints,
      responseFileName: !singlePoints
        ? undefined
        : primaryText !== undefined ? (file as File).name : isRemoved("single") ? undefined : editing?.responseFileName,
      leftFileName: !leftPoints ? undefined : leftText !== undefined ? (leftFile as File).name : isRemoved("left") ? undefined : editing?.leftFileName,
      rightFileName: !rightPoints
        ? undefined
        : rightText !== undefined ? (rightFile as File).name : isRemoved("right") ? undefined : editing?.rightFileName,
      channelMatchFileName: presetText !== undefined ? (presetFile as File).name : isRemoved("preset") ? undefined : editing?.channelMatchFileName,
      channelMatchMode, channelMatchPreset, hideAutomaticChannelMatch: editing?.hideAutomaticChannelMatch,
      leftLevelDb, rightLevelDb,
      researchContributionId: editing?.researchContributionId,
      adminTestOnly:adminTestOnly||editing?.adminTestOnly===true,createdAt: editing?.createdAt ?? Date.now(),
    };
    if (!row.name || !row.device || !row.rig) throw new Error("Name, headphone model, and measuring device are required.");
    if (row.type !== "oe" && isOverEarOnlyRig(row.rig)) throw new Error(OVER_EAR_ONLY_RIG);
    let contributed = false;
    let contributionError = "";
    if(adminTestOnly){saveAdminTestRecord("measurement",row);contributionError="Admin test measurement saved only in this browser.";}
    if (contribute && !adminTestOnly) {
      try {
        if (![file, leftFile, rightFile].some(value => value instanceof File && value.size > 0)) throw new Error("Reattach the original CSV or TXT file to contribute it to research.");
        if (data.get("rights") !== "yes") throw new Error("Confirm you may contribute these files.");
        let contributorId = localStorage.getItem("target-lab-voter");
        if (!contributorId) { contributorId = crypto.randomUUID(); localStorage.setItem("target-lab-voter", contributorId); }
        const contribution = new FormData();
        for (const key of [
          "name",
          "device",
          "type",
          "rig",
          "fit",
          "driverType",
          "nozzleDiameterMm",
          "rights",
          "file",
          "leftFile",
          "rightFile"
        ]) {
          const value = data.get(key);
          if (value !== null) contribution.set(key, value);
        }
        // As they are saved: without the catalog’s credit and link when the file is the listener’s own.
        contribution.set("notes", row.notes);
        contribution.set("source", row.source);
        contribution.set("contributorId", contributorId);
        contribution.set("localId", row.id);
        contribution.set("voteDataNoticeVersion", VOTE_DATA_NOTICE_VERSION);
        if(await recordAdminTestIfNeeded("measurement",row)){
          contributionError="Private test only: measurement saved locally; no research files were submitted.";
        }else{
        const response = await fetch("/api/research-measurements", { method: "POST", body: contribution });
        const result = await response.json() as { id?: string; error?: string };
        if (!response.ok || !result.id) throw new Error(result.error || "Measurement contribution failed.");
        row.researchContributionId = result.id;
        contributed = true;
        }
      } catch (cause) {
        contributionError = cause instanceof Error ? cause.message : "Research contribution failed.";
      }
    }
    if (editing && (!adminTestOnly || editing.adminTestOnly)) onUpdate(row); else onAdd(row);
    beginEdit(null); form.reset();
    if (contributed) setContributionStatus("Original measurement files saved for research.");
    if (contributionError) setContributionStatus(
      `Saved in this browser. Research copy was not saved: ${contributionError} Edit this measurement and reattach the original files to try again.`
    );
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setContributionStatus("");
    const form = event.currentTarget;
    try {
      await saveFromForm(form);
    } catch (e) { setError(e instanceof Error ? e.message : "Measurement upload failed."); }
  }
  const importedSource = (row: HeadphoneMeasurement) => {
    try { return new URL(row.source).hostname; } catch { return row.source || "Imported measurement"; }
  };
  const attachments: { kind: Attachment; label: string; filename: string; detail: string }[] = editing ? [
    ...(editing.singlePoints || (!editing.leftPoints && !editing.rightPoints)
      ? [
        {
          kind:"single" as const,
          label:"Single response",
          filename:editing.responseFileName || "Saved response (original filename unavailable)",
          detail:`${(editing.singlePoints || editing.points).length} frequency points`
        }
      ]
      : []),
    ...(editing.leftPoints
      ? [
        {
          kind:"left" as const,
          label:"Left response",
          filename:editing.leftFileName || "Saved Left response (original filename unavailable)",
          detail:`${editing.leftPoints.length} frequency points`
        }
      ]
      : []),
    ...(editing.rightPoints
      ? [
        {
          kind:"right" as const,
          label:"Right response",
          filename:editing.rightFileName || "Saved Right response (original filename unavailable)",
          detail:`${editing.rightPoints.length} frequency points`
        }
      ]
      : []),
    ...(editing.channelMatchPreset
      ? [
        {
          kind:"preset" as const,
          label:"Channel-match preset",
          filename:editing.channelMatchFileName || "Saved two-channel preset (original filename unavailable)",
          detail:`${editing.channelMatchPreset.channels[0].filters.length} Left / ${editing.channelMatchPreset.channels[1].filters.length} Right filters`
        }
      ]
      : []),
  ] : [];
  const addButton = useRef<HTMLButtonElement>(null);
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const removeDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (removing && !removeDialog.current?.open) removeDialog.current?.showModal?.(); }, [removing]);
  function confirmRemove() {
    const row = removing;
    removeDialog.current?.close?.();
    setRemoving(null);
    if (!row) return;
    onDelete(row.id);
    if (editing?.id === row.id) beginEdit(null);
    listHeading.current?.focus({ preventScroll: true });
  }
  const removeConfirmation = removing
    && <dialog ref={removeDialog} className="measurement-remove-dialog" aria-labelledby="measurement-remove-title" aria-describedby="measurement-remove-text" onClose={() => setRemoving(null)}
    >
    <h2 id="measurement-remove-title">Remove {removing.name}?</h2>
    <p id="measurement-remove-text">
      This is permanent. The saved measurement and its attachments are removed from this browser and cannot be restored.
      With Account Sync on, it is also removed from your synced copy.
      {removing.researchContributionId ? " The copy you contributed to research is not affected; manage it in My Data." : ""}
    </p>
    <div className="measurement-remove-actions">
      <button type="button" autoFocus onClick={() => removeDialog.current?.close?.()}>Cancel</button>
      <button type="button" data-danger="" onClick={confirmRemove}>Remove permanently</button>
    </div>
  </dialog>;
  function openCollectionEditor(row: HeadphoneMeasurement | null) {
    setRemoving(null);
    beginEdit(row);
    setEditorOpen(true);
    requestAnimationFrame(() => editorHeading.current?.focus());
  }
  function closeCollectionEditor() {
    beginEdit(null);
    addButton.current?.focus();
  }
  const intro = <p className="beginner-note">
    Most listeners can find their model in the headphone search. Use this form if you already have a CSV or TXT
    describing your headphones’ measured sound. A song, graph image, target and EQ preset are different files.
  </p>;
  const form = <div className="upload-layout measurements-upload-layout">
    <form key={editing?.id ?? "new"} ref={formRef} className="upload-form" onChange={invalidateApproval} onSubmit={e => void submit(e)}>
      {editing && !embedded && <h2>{`Edit ${editing.name}`}</h2>}
      <label>
        Measurement name
        <input name="name" required maxLength={80} defaultValue={editing?.name} placeholder="My headphones · stock pads" />
      </label>
      <label>
        Headphone model
        <input name="device" required maxLength={120} defaultValue={editing?.device} placeholder="Manufacturer and model" />
      </label>
      <MeasurementRigField type={editing?.type} rig={editing?.rig} onPick={invalidateApproval} />
      <details>
        <summary>More measurement details (optional)</summary>
        <label>
          Tips or pads
          <input name="fit" maxLength={120} defaultValue={editing?.fit} placeholder="Foam tips, stock pads, etc." />
        </label>
      <label>
        Fit, seal, vents and other notes
        <textarea
          name="notes"
          maxLength={500}
          defaultValue={editing?.notes}
          placeholder="Vent blocked; shallow insertion; glasses; channel…"
        />
      </label>
      <label>
        Source or measurer <span>optional</span>
        <input name="source" maxLength={500} defaultValue={editing?.source} placeholder="Your measurement or a credited source URL" />
      </label>
      <label>
        Driver type <span>optional</span>
        <input name="driverType" maxLength={80} defaultValue={editing?.driverType} placeholder="Dynamic, planar, BA, hybrid…" />
      </label>
      <label>
        Nozzle diameter, mm <span>optional; in-ear</span>
        <input
          name="nozzleDiameterMm"
          type="number"
          min="0.1"
          max="30"
          step="0.1"
          defaultValue={editing?.nozzleDiameterMm}
          placeholder="e.g. 5.5"
        />
      </label>
      </details>
      {editing && uploadMode === "keep"
        && <p>
          Saved response arrangement: {editing.leftPoints && editing.rightPoints
            ? "Left and Right; listening uses their average"
            : editing.singlePoints
              ? "one shared response"
              : editing.leftPoints
                ? "Left only; this response is used for both ears"
                : editing.rightPoints ? "Right only; this response is used for both ears" : "one shared response"}
          . {editing.singlePoints && editing.leftPoints && editing.rightPoints
            && "An additional shared response is retained but the paired responses take precedence."}
        </p>}
      <fieldset className="measurement-file-intent"><legend>Response files</legend>
        {editing
          && <label>
            <input type="radio" name="responseMode" checked={uploadMode === "keep"} onChange={()=>setUploadMode("keep")}/>
            Keep existing response attachments
          </label>}
        <label>
          <input type="radio" name="responseMode" checked={uploadMode === "paired"} onChange={()=>setUploadMode("paired")}/>
          Separate Left and Right responses
        </label>
        <label>
          <input type="radio" name="responseMode" checked={uploadMode === "shared"} onChange={()=>setUploadMode("shared")}/>
          One shared response (alternative)
        </label>
        <p>
          {uploadMode === "keep"
            ? "Existing responses stay unchanged. Choose a file mode before replacing or removing responses."
            : uploadMode === "paired"
              ? "Both ears are required. Listening fits the average response; Left/Right responses also support automatic channel matching."
              : "Listening uses this response for both ears."} {editing && uploadMode !== "keep"
              && "Saving replaces the existing response arrangement with the selected mode; removed attachments cannot be recovered here."}
        </p>
      </fieldset>
      <div className="channel-file-row">
        <MeasurementFileDrop
          name="leftFile"
          label="Left channel CSV / TXT"
          disabled={uploadMode !== "paired"}
          onPicked={() => void comparePair()}
        />
        <MeasurementFileDrop
          name="rightFile"
          label="Right channel CSV / TXT"
          disabled={uploadMode !== "paired"}
          onPicked={() => void comparePair()}
        />
      </div>
      {pairNote && uploadMode === "paired" && <p role="status">{pairNote}</p>}
      <MeasurementFileDrop
        name="file"
        label="Single shared response · alternative"
        secondary
        disabled={uploadMode !== "shared"}
        onPicked={invalidateApproval}
      />
      {editing
        && <section className="saved-measurement-files" aria-label="Saved measurement attachments">
          <strong>Saved attachments</strong>
          <p>These responses and presets are stored with this measurement. Removing an attachment takes effect when you save.</p>
          {attachments.map(item=><div className={`saved-measurement-file ${isRemoved(item.kind) ? "pending-removal" : ""}`} key={item.kind}>
            <span><b>{item.label}</b><small>{item.filename} · {item.detail}</small></span>
            <button type="button" onClick={()=>{invalidateApproval();setRemoved(current=>isRemoved(item.kind)?current.filter(kind=>kind!==item.kind):[...current,item.kind]);}}>{isRemoved(item.kind)?"Undo":"Remove"}</button>
          </div>)}
        </section>}
      <fieldset className="channel-match-settings">
        <legend>Channel balance preset (EQ file, optional)</legend>
        <p>
          Open Comparison can use these saved settings. Personal Tournament lets you choose Auto, Uploaded or Off in its
          setup. Blind tests always use Auto Match.
        </p>
        <label>
          <input type="radio" name="channelMatchMode" value="auto" defaultChecked={editing?.channelMatchMode !== "custom"} />
          <span><b>Auto Match</b><small>Uses your saved Left and Right responses when both are attached.</small></span>
        </label>
        <label>
          <input type="radio" name="channelMatchMode" value="custom" defaultChecked={editing?.channelMatchMode === "custom"} />
          <span>
            <b>My channel-match preset</b>
            <small>
              Use the supported two-channel TXT syntax with CH: 0 and CH: 1 sections. This is an EQ preset, not a measured response.
            </small>
          </span>
        </label>
        <label className="channel-match-file">
          Channel-match preset TXT
          <input name="channelMatchFile" type="file" accept=".txt,text/plain" />
        </label>
      </fieldset>
      <input type="hidden" name="rights" value={contribute&&rights?'yes':'no'}/>
        <p>
          {contribute&&rights
            ?'Contribution approved for the currently selected files. Saving uploads a research copy. Any edit clears approval.'
            :'Private listening copy only. No research files will be uploaded.'}
        </p>
        {!adminTestOnly&&<button type="button" onClick={reviewContribution}>Review file contribution in data choices</button>}
      <button className="primary">{editing ? "Save changes" : "Save measurement"}</button>
        {editing
          && <button type="button" className="export-button" onClick={embedded ? closeCollectionEditor : () => beginEdit(null)}>Cancel edit</button>}
        {error && <p role="alert">{error}</p>}
      {contributionStatus && <p role="status">{contributionStatus}</p>}
    </form></div>;
  return <>
    <div className={embedded ? "heading-row measurement-collection-heading" : "heading-row"}>
      <div>{embedded ? <span>{rows.length} saved</span> : <h1>Add A Headphone Measurement File</h1>}</div>
      {embedded
        && <button ref={addButton} type="button" className="primary measurement-add-button" aria-expanded={editorOpen} aria-controls="collection-measurement-editor" onClick={() => editorOpen ? closeCollectionEditor() : openCollectionEditor(null)}>
        {!editorOpen && <Plus size={16} aria-hidden="true"/>}{editorOpen ? "Close editor" : "Add measurement"}
      </button>}
    </div>
    {embedded ? <>
      <section id="collection-measurement-editor" hidden={!editorOpen} aria-labelledby="collection-measurement-editor-title">
        <h2 id="collection-measurement-editor-title" ref={editorHeading} tabIndex={-1}>
          {editing ? `Edit ${editing.name}` : "Add a Headphone Measurement"}
        </h2>
        {intro}
        {form}
      </section>
      <section id="saved-measurements" className="measurement-collection" aria-labelledby="saved-measurements-title">
        <div className="measurement-list-heading">
          <h2 id="saved-measurements-title" ref={listHeading} tabIndex={-1}>Measurements</h2>
          {sourceFilter}
        </div>
        {!!rows.length
          && <input
            type="search"
            className="collection-search"
            aria-label="Search headphones"
            value={search}
            onChange={e=>setSearch(e.target.value)}
            placeholder="Find a model or measurement rig"
          />}
        {!!rows.length && !visible.length && <p role="status">No matching headphones.</p>}
        {rows.length ? <ul className="measurement-collection-list">{visible.map(row => <li key={row.id}>
          <div className="measurement-row-details">
            <strong>{row.name}</strong>
            <p>
              {row.device} · {row.type === "ie" ? "In-Ear" : "Over-Ear"} · {row.rig}
              {row.fit && ` · ${row.fit}`}
              {row.companionOrigin && " · From companion"}
            </p>
            {(row.channelMatchPreset || row.leftPoints && row.rightPoints || row.researchContributionId) && <p>
              {row.channelMatchPreset && row.channelMatchMode === "custom"
                ? "Uploaded channel match"
                : row.leftPoints && row.rightPoints ? "Automatic Left/Right match available" : "Shared stereo EQ"}
              {row.researchContributionId && " · Contributed to research"}
            </p>}
            {isImportedMeasurement(row) && <p>Imported from {importedSource(row)}</p>}
            {row.notes && <p>{row.notes}</p>}
          </div>
          <div className="measurement-row-actions">
            <button type="button" className="measurement-use-button" aria-label={`Use ${row.name}`} onClick={() => onSelect(row.id)}>Use</button>
            <button type="button" aria-label={`Edit ${row.name}`} onClick={() => openCollectionEditor(row)}>Edit</button>
            <button type="button" className="measurement-delete-button" aria-label={`Remove ${row.name}`} aria-haspopup="dialog" onClick={() => setRemoving(row)}>Remove</button>
          </div>
        </li>)}</ul> : <p>No saved measurements for this source.</p>}
        {removeConfirmation}
      </section>
    </> : <>
      {intro}
      <div className="private-list" id="saved-measurements">
        <h2>Saved Measurements</h2>
        {rows.length
          ? rows.map(row => <div className="private-row" key={row.id}>
            <span>
              <strong>{row.name}</strong>
              <small>
                {row.type === "ie" ? "In-Ear" : "Over-Ear"} · {row.device} · {row.rig}
                {row.fit ? ` · ${row.fit}` : ""} · {row.channelMatchMode === "custom"
                  ? "custom match in Open comparison"
                  : row.leftPoints && row.rightPoints ? "automatic Left/Right match" : "shared stereo EQ"}
                {row.researchContributionId ? " · contributed to research" : ""}
              </small>
              {isImportedMeasurement(row) && <small>Imported from {importedSource(row)}</small>}
              {row.notes && <small>{row.notes}</small>}
            </span>
            <button type="button" onClick={() => onSelect(row.id)}>{row.id === selectedId ? "Selected" : "Use for listening"}</button>
            <button type="button" className="measurement-icon-button" aria-label={`Edit ${row.name}`} title="Edit" onClick={() => { beginEdit(row); requestAnimationFrame(()=>formRef.current?.scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"})); }}><Pencil size={17} aria-hidden="true"/></button>
            <button type="button" className="measurement-icon-button" aria-label={`Remove ${row.name}`} title="Remove" aria-haspopup="dialog" onClick={() => setRemoving(row)}><X size={18} aria-hidden="true"/></button>
          </div>)
          : <p className="footnote">No measurements saved yet.</p>}
        {removeConfirmation}
      </div>
      <details className="measurement-editor" open={editorOpen} onToggle={event => setEditorOpen(event.currentTarget.open)}>
        <summary>{editing ? `Edit ${editing.name}` : "Add a headphone measurement"}</summary>
        {form}
      </details>
    </>}
    {review
      &&<DataChoicesEditor
        forceReview
        onClose={()=>setReview(null)}
        onSaved={participating=>{
          if(review.revision===revision.current){
            const contribute=participating&&review.contribute;
            setContribute(contribute);
            setRights(contribute&&review.rights);
          }else{invalidateApproval();setError('The measurement changed during review. Review its files again before contributing.');}
          setReview(null);
        }}
        fileConsent={{files:review.files,
          contribute:review.contribute,
          rights:review.rights,
          onContribute:value=>setReview(current=>current?{...current,contribute:value,rights:value&&current.rights}:null),
          onRights:value=>setReview(current=>current?{...current,rights:value}:null)
        }}
      />}

  </>;
}
