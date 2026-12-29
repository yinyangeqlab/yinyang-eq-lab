"use client";
/**
 * The body of the Tuning Instructions dialog: a short first pass, two worked examples, then one expandable topic
 * for every group of controls on the page. The sheet around it is in editor.tsx, which also scrolls to the topic.
 * Control names are written as they appear on the page; keep them in step with the editor when a label changes.
 */
import { ArrowLeftRight, Bookmark, CircleDot, Download, Headphones, Play, type LucideIcon } from "lucide-react";
import { LOUDNESS_NOTE } from "@/lib/eq-loudness";
import { PERSONAL_AREA_TITLE } from "@/lib/personal-area";
import { useRef, useState } from "react";

export type GuideTopic = "setup" | "playback" | "loop" | "compare" | "snapshots" | "wheel" | "tone" | "graph" | "filters" | "history" | "display" | "fit" | "export" | "dock" | "privacy";

type Row = [control: string, behavior: string];
type Topic = { id: GuideTopic; title: string; where: string; rows: Row[] };

const TOPICS: Topic[] = [
  {
    id: "setup", title: "Headphones and starting sound", where: "Headphones, on the left",
    rows: [
      ["Headphones tab", "Choose your headphones and the sound you start from. Your choice then shows beside the page title. The tab opens by itself when something needed is missing, and the graph comes back when the choice is complete."],
      ["Stock headphones", "Hear your headphones directly and apply only your own edits. You can keep the exact filters without selecting a measurement."],
      ["Headphone measurement", "Pick In-Ear or Over-Ear, search the catalog for your model and select a measurement. It is copied into this browser so the lab can fit the target to your headphones. Switching between In-Ear and Over-Ear clears the selected measurement."],
      ["Upload, edit, delete, clear", "The upload button opens the measurement editor for your own measurement file. Close measurement editor puts it away. Measurements you have added stay listed in this browser, where you can select, edit or delete them. Clearing the selection keeps the saved measurements. Choose Stock headphones to listen and tune without a measurement."],
      ["Target", "Search by target name or source, then choose a result from the list below the field. Sort A–Z or Z–A, by community rank, or by personal rank from your latest saved tournament for these headphones. If none matches, the latest available tournament is shown. With a measurement chosen, the lab makes an AutoEQ that brings your headphones to that target, and that is the sound you start from. Target playback pauses until the selected measurement and its fit are ready."],
      ["Import", "Imports a CSV or TXT target and keeps its curve in this browser. Reimport the original file if the browser no longer has it."],
      ["Saved EQ", `Starts from an EQ saved in ${PERSONAL_AREA_TITLE}. Its stored filters are the sound you start from, and your adjustments are added on top. If the EQ is linked to a headphone measurement kept in this browser, that measurement is selected for you. If the linked measurement is missing, the saved filters still play. The headphone curves need a linked measurement.`],
      ["Switching starting sounds", "Each mode keeps its own adjustments, and until you leave or reload the page, so does each saved EQ. Switching mode, or choosing a different saved EQ, clears Undo and Redo. A saved EQ you have not adjusted yet starts at zero."],
      ["Links that name a target", "A link that opens Tuning with a specific target loads it with neutral adjustments. Undo brings back the tuning you had."],
    ],
  },
  {
    id: "playback", title: "Playback, music and volume", where: "The player along the bottom, and Music on the left",
    rows: [
      ["Play / Pause", "The round button at the start of the player. Starts or pauses the music. With no track chosen, Play starts a random library song. With playback shortcuts enabled, Space also plays or pauses when the player has focus. The shortcut follows your site playback preferences."],
      ["Jukebox", "In Music, or from Jukebox beside the player. Search by title or artist, choose a cover, then select Use song. Random loads a library song and Add your music opens files from your device. The chosen song is loaded ready to play."],
      ["Music tab", "Shows the Jukebox, your own files, the stereo waveform, Loop, zoom, Volume and Dynamics. Music keeps playing when you go back to the graph."],
      ["Seeking", "Click the waveform, in the bottom player or in Music, to jump to that moment. Holding and dragging loops a part instead. With the waveform focused, ← and → step a quarter of a second, or one second with Shift."],
      ["Volume", "The slider under the waveform, in Music. Sets how loud the music plays on this page. It does not change your tuning, the graph or any export."],
      ["Zoom − / +", "Below the waveform, in Music. Magnifies it from 1× to 8× for precise seeking and loop edges. Available once the waveform has been drawn."],
      ["Dynamics", "The switch beside Volume. It shows a slider beside the waveform for the track’s contrast between quiet and loud moments. Move up to expand the contrast and make quiet parts quieter. Move down to compress the contrast with makeup gain. 0% uses the original dynamics. It is a listening aid only and cannot restore detail already lost in a compressed recording. Available once a track has started playing."],
      ["Reset dynamics", "Appears beside Dynamics, showing the current amount, when dynamics is not at 0%. It puts dynamics back to 0%."],
      ["Random song", "Loads and plays a random library song. When several songs are available, it skips the one you just played."],
      ["Audio file and Music folder", "Plays audio from your device. After choosing a folder, Shuffle folder and the folder track list pick other tracks from it. These files play in this browser and stay on your device."],
      ["Selected sound", "Names the target and headphones or saved EQ you’re hearing. It also shows the active comparison, snapshot, channel match, loudness match or loop and tells you when EQ is still being prepared."],
      ["Messages", "“Generating AutoEQ” above the graph means the fit for a new target or measurement is being calculated. Playback pauses. Press Play once the new fit is ready. If a track cannot be played, the player says so and offers another choice."],
    ],
  },
  {
    id: "loop", title: "Loop part of a song", where: "The player at the bottom, and Music",
    rows: [
      ["Hold and drag", "Hold and drag across the waveform to highlight a part and loop it. This works in every player on the site."],
      ["Loop", "Repeats about 5 seconds starting at the playhead. Near the end of a track the loop slides back to keep its length. A shorter track plays in a full-track loop. Press it again to remove the loop and play on."],
      ["Move or resize", "Drag the highlighted part to move it, or either edge to resize it. A loop is at least half a second long. Clicking outside it returns to its start."],
      ["Start and End fields", "Type a time in seconds, to one decimal. A valid time applies as you type. Anything else is dropped when you leave the field. The length is shown beside them."],
      ["Start here / End here", "Moves that edge to the playhead. If that would cross the other edge, the loop keeps its length and moves instead."],
      ["Another track", "Loading another track removes the loop."],
      ["While comparing", "The loop keeps repeating when you switch between EQ off, AutoEQ, Your adjustments and snapshots, so each switch plays the same moment. It also carries on in the small player when you follow a link inside Tuning, such as Open My Collection. The main menu stops the music and clears the song and Undo."],
    ],
  },
  {
    id: "compare", title: "EQ off, AutoEQ and Your adjustments", where: "The switch at the top of the page",
    rows: [
      ["Your adjustments", "Plays the AutoEQ plus every adjustment you have made. This is the sound the graph’s colored curve describes and the one you edit."],
      ["AutoEQ", "Plays the AutoEQ without your adjustments, at the same place in the music. With a saved EQ this button reads Saved EQ, and with stock headphones it reads Original. Both buttons appear when you make an adjustment or have a snapshot. Making an edit switches back to it."],
      ["Match loudness", "Open Music to find this button beside the volume. Turns the louder sounds down to the level of the quietest one among AutoEQ, Your adjustments and your snapshots, so a level difference does not pass for a better sound. The estimate comes from the music that is playing and needs about a second of it. It never makes anything louder, never changes your tuning, the graph or exports, and starts again when the track, loop or starting sound changes."],
      ["EQ off", "Bypasses the AutoEQ or saved EQ and your adjustments. Channel match and playback dynamics have their own controls. Turn EQ back on to resume the sound you selected."],
      ["Channel match on / off", "Beside the EQ switch when a match is available. Applies the left and right balance correction for your headphones, from paired measurements or an uploaded preset. It is unavailable when the selected headphones have no channel match."],
      ["Compare Channel Match fits", "In Save & Export, open Channel match, then Compare Channel Match fits. Recommended starts with the closest left/right fit. It accepts a small increase in mismatch only when the correction saves at least 1.5 dB of peak boost. You can also select lowest RMS error, lowest peak boost, or lowest combined score for parametric downloads. Quick AutoEQ uses Recommended automatically. In a file with both Main EQ and Channel Match, Recommended also eases the match above 10 kHz when that keeps the EQ from playing much quieter."],
      ["Channel match downloads", "In Save & Export. Set What to include to Channel Match only for editable left and right parametric EQ settings. For an automatic match it approximates the correction. Under Channel Match, Download WAV (FIR) gives a stereo impulse to load into a convolver, which applies the channel correction and adds about 85 ms of delay at 48 kHz. Both follow your sample rate choice. Saved channel matches links to the ones you have kept."],
    ],
  },
  {
    id: "snapshots", title: "Snapshots", where: "Save & Export",
    rows: [
      ["What a snapshot is", "A copy of your current adjustments, kept so you can carry on editing and still listen to that version again. Saving one changes nothing in your tuning or its Undo history."],
      ["Save tuning snapshot", "Saves into the next free slot, from A through C. When all three are in use, replace or remove a snapshot to save another."],
      ["Naming", "The name field opens as soon as a snapshot is saved. Type up to 24 characters and press Enter, or leave it as “Snapshot A”. Escape puts the old name back. Rename later under “Name, apply, replace or remove”."],
      ["A, B, C buttons / Listen", "Plays that snapshot in place of your tuning. While it plays, editing is paused, on the sliders, in Filters and on the graph, so it is never unclear which sound an edit would change. Choose Your adjustments, Stop listening or Back to your adjustments to carry on."],
      ["Apply to tuning", "Copies the snapshot’s settings into your tuning as one edit. Undo brings back the tuning you had. The ±20 dB range is switched on if the snapshot needs it."],
      ["Replace", "Overwrites the snapshot with your current tuning and keeps its name. This cannot be undone."],
      ["Remove", "Deletes the snapshot and frees its slot. This cannot be undone."],
      ["Where they are kept", "In this browser only, three per starting sound. A starting sound is one target with one headphone measurement, or one saved EQ. Choose a starting sound to see its snapshots. Reset does not delete snapshots. They are not part of any export."],
    ],
  },
  {
    id: "wheel", title: "The sound wheel", where: "Wheel, on the right",
    rows: [
      ["Drag the dot", "Moves bass, ear gain and treble together. Up brings voices forward, down and to the right adds treble, and down and to the left adds bass. The middle is the sound you started from. The three gains are written under the wheel and are the same ones the sliders use."],
      ["Start, YinYang II, PEQdB Diamond, Harman", "Each mark sits where those three gains bring your starting sound closest to that target. Press a name, or drag onto its mark, to go there. The words beside the wheel say how close it gets on average. For the exact curve, choose it as your Target in Headphones. The marks need your headphone measurement, a target, or a saved EQ with a linked measurement."],
      ["Well or Wheel", "Two looks for the same control. The buttons under it switch between them, and the choice stays in this browser. The Well needs graphics support in your browser. Without it you get the Wheel, and picking Well tries again."],
      ["The words", "Vocal, Crisp, Airy, Fun, Deep and Warm describe the direction you are moving in. Between two of them, both are named. They are our own short descriptions. They are not presets."],
      ["Relaxed to Energetic", "Adds or removes up to 3 dB of bass, ear gain and treble together, for a smoother or a more exciting sound."],
      ["Keyboard", "Focus the wheel and use the arrow keys. Home goes back to the middle."],
      ["How far it goes", "8 dB at the edge. Relaxed to Energetic adds to that, up to the normal limits of the sliders."],
    ],
  },
  {
    id: "tone", title: "Sliders: gain by ear", where: "Sliders, on the right",
    rows: [
      ["Band names", "Select a name above a slider to change the filter shape, frequency in Hz or Q. Sub starts as a peak around 40 Hz. Bass starts as a shelf below 105 Hz. Reset restores the original shape, frequency and Q for that band and keeps its gain."],
      ["Gain sliders", "Six upright sliders in the order of the graph. They move in 0.5 dB steps. Sub, Bass and Treble reach ±12 dB, Mids & ear gain ±10 dB, and Low mids and Sharpness ±6 dB. One slider movement is one Undo step."],
      ["dB field", "Type an exact gain and press Enter or leave the field. The ↑ and ↓ keys step by 0.5 dB, or 0.1 dB with Shift. Escape restores the saved value."],
      ["± button", "Switches the gain between boost and cut, for keyboards with no minus key. From 0 dB it starts a 0.5 dB cut."],
      ["Back to 0 dB (↺)", "Returns that band to 0 dB."],
      ["What each band affects", "Sub affects deep rumble, Bass adds weight and drum impact, and Low mids change the fullness of voices and instruments. Mids & ear gain changes how forward voices feel. Sharpness affects consonants and “s” sounds. Treble affects brightness and cymbal detail. The graph labels show the general regions. Filters shows each band’s center or shelf transition and lets you change its shape."],
      ["±20 dB range", "The switch in Sliders and Filters lets every gain reach ±20 dB. Switching it off brings larger gains back inside the normal limits."],
    ],
  },
  {
    id: "graph", title: "Graph dragging, selection and Q", where: "The graph",
    rows: [
      ["Drag a point", "Pull up or down to change the sound at the frequency you grab. Move sideways to change the frequency. Wheel and Sliders start a broad peak (Q 1.4). Filters starts a narrow one (Q 4). Drag an existing white dot to adjust it. Added points appear in Filters, where you can edit or remove them. There is room for 24."],
      ["Drag whole bands", "Hold Shift while dragging to move the slider for that region. To make that the default, including on touch screens, turn on Drag whole bands in Graph display. Shift then edits points."],
      ["Resize the graph", "With two panes side by side, drag the divider or focus it and use the left and right arrow keys. Double-click or press Enter to reset the split."],
      ["Mouse wheel (Filters only)", "With a band selected, scrolling over the graph changes that band’s Q. The line “Scroll adjusts … Q” shows the value. With another tab open, or with nothing selected, the wheel scrolls the page as usual."],
      ["Bass, Ear gain and Treble dots", "Move Bass, Ear gain or Treble between 20 Hz and 20 kHz. Drag a dot sideways, or focus it and use the ←, →, Home and End keys."],
      ["Readout under the graph", "Names the band or frequency under the pointer, then “≥0.1 dB change” with the frequency range over which that filter changes the level by at least 0.1 dB, its Q, its gain, and its effect at the pointer. The shaded area on the graph marks the same range. “Under 0.1 dB change across this view” means the filter changes the level by less than 0.1 dB throughout the visible range."],
      ["While a snapshot plays", "The graph cannot be edited and says so in the readout."],
    ],
  },
  {
    id: "filters", title: "Filter shapes, frequency, Q and narrow corrections", where: "Filters, on the right",
    rows: [
      ["Band filters", "Start with six bands and edit up to 30. In Target mode, the AutoEQ menu changes the starting fit and keeps these adjustments. Changes apply when you press Enter or leave a field. Escape cancels what you typed."],
      ["Shape", "Peak raises or lowers a region around a center frequency. Low shelf changes everything below its transition frequency. High shelf changes everything above it."],
      ["Hz", "Type any frequency from 20 to 20000 Hz for any band."],
      ["Q", "Higher Q narrows a peak, up to 20, or makes a shelf’s transition steeper. Shelf Q stops at about 0.707 so the transition stays smooth."],
      ["dB and ±", "The band’s gain, the same value as its slider. ± switches between boost and cut."],
      ["Add band", "Adds a neutral band at 0 dB. Choose Peak, Low shelf or High shelf. Remove any row with ×. Add band restores missing slider bands first. Use Undo to recover their earlier values."],
      ["Shape and Q help", "The same shape and Q explanation, kept beside the fields."],
    ],
  },
  {
    id: "history", title: "Undo, Redo and Reset", where: "Above the graph",
    rows: [
      ["Undo / Redo", "Step back and forward through your edits. Ctrl or ⌘ with Z undoes. Ctrl or ⌘ with Shift and Z, or Ctrl with Y, redoes. A whole drag or slider movement is one step, and so is applying a snapshot. In a text or number box, these keys undo your typing instead."],
      ["Reset EQ", "Restores the default gains, shapes, Q and frequencies and clears narrow corrections. Undo brings your edits back. Your headphone, target or saved EQ, graph, listening controls and snapshots stay as selected."],
    ],
  },
  {
    id: "display", title: "Graph legend, overlays and Graph display", where: "Beside the graph",
    rows: [
      ["Starting Target / Saved EQ (gray)", "The sound you started from. Your adjustments add to it."],
      ["Your Target (dashed)", "The sound you are shaping, when you start from a target. Your adjustments move it. The graph leaves out playback volume and headroom."],
      ["Your EQ (colored)", "Without a headphone measurement, the graph shows the EQ itself as changes around 0 dB. The bold line is always the one that plays."],
      ["Live spectrum", "Unless reduced motion is on, the moving shapes while music plays show where the music has energy, in the same region colors."],
      ["Your Headphones (solid gray)", "How your headphones measure before EQ. When you start from them, this is the line you adjust from, and Predicted EQ shows your result."],
      ["Predicted EQ (colored)", "Estimates the result on your headphones for what you are hearing now. It follows the EQ switch, channel match and the sound being compared."],
      ["Saved Target", "Overlay, with a saved EQ only: the target stored with that EQ, when it has one."],
      ["Align prediction to target", "Shifts the prediction to the target’s midrange level so you can compare shapes. Turn it off to see the level offset from the EQ filters and their gain settings. This affects the graph only."],
      ["Graph display", "Opens the graph scale and size controls. Use Frequency start and end, Bottom and Top in dB (when Auto-fit dB to curve is off), Width, and Height (0 means automatic). Reset view restores the axes and size. Your graph settings are remembered in this browser."],
      ["About the curves on this graph", "In Graph display. A short reminder of these roles for the current setup."],
    ],
  },
  {
    id: "fit", title: "Advanced EQ settings", where: "Filters or Save & Export",
    rows: [
      ["The line above it", "Names the fit in use for the AutoEQ. “Preparing fit” means a new fit is being calculated. Press Play when it is ready. With a saved EQ it describes the stored filters instead, and nothing can be changed."],
      ["AutoEQ fitter", "Choose a target to fit. All-Band Fit is the default and adjusts every filter together. PEQdB Standard smooths narrow peaks and dips first. PEQdB Precise follows the original response."],
      ["All-Band Fit (louder)", "Holds back the EQ’s highest boosts, so its preamp turns your music down less. The strongest boosts fall short of the target. Typically it plays about 3 dB louder than All-Band Fit."],
      ["Headroom mode", "Many measurements fall steeply above 10 kHz. Boosting all of it back takes headroom, so the whole EQ has to play quieter. When a target needs more than 10 dB of boost over 1 kHz because of that range, All-Band Fit limits the boost above 10 kHz to the most needed below it, if that saves at least 3 dB. Below 10 kHz it follows the same target. The fit’s name shows when it was used."],
      ["Band limit", "Allow up to 5, 10, 15, 20 or 30 filters for the target fit. Any manual PEQ bands you add are separate and can increase the total in your export."],
      ["Use this as my default", "Keeps the selected method and band count for new sessions in this browser. Uncheck it to return to the site default."],
    ],
  },
  {
    id: "export", title: "Making, saving and downloading EQ settings", where: "Save & Export",
    rows: [
      ["Choose an EQ", "Best fit is the closest generated fit within your filter limit. Louder plays louder and follows the target less closely. The Qudelix rows use those devices’ full filter count. Current EQ is what you’re hearing, with your adjustments. Everything below the list works on the EQ you pick here."],
      ["Download, or keep a copy", `Pick a format, then use the download button, which names your app or device. The format you pick is remembered in this browser. Keeping a copy in ${PERSONAL_AREA_TITLE} is optional and lets you load the EQ later in Tuning or the Music Library. Choosing a Qudelix row sets the format and model for you.`],
      ["Exact tuning (TXT)", "For Current EQ. Keeps the AutoEQ and your adjustments at the level you hear. Return from a snapshot or the AutoEQ first. When channel matching is on, download the matching WAV into the same folder."],
      ["What to include", "Appears when your headphones have a channel match. Choose Main EQ only, Channel Match only, or both."],
      ["Kept as you go", "Each starting mode keeps a separate draft in this browser. If Tuning is open in two tabs, each tab keeps its own, and a new tab opens the latest."],
      ["Generate My EQ", "Creates optional fits to the adjusted target within your device limit. These can differ from the exact filters you tuned. It needs a headphone measurement. No agreement is needed; if you have agreed to data sharing, downloads are also kept for private research. Regenerate EQ does it again after more tuning. A note appears when your sound or headphones have changed since the last set."],
      ["Sample rate", "Under Filter limits and sample rate. Fits your EQ for 44.1, 48 or 96 kHz. A filter changes shape near the top treble when it runs at another rate, so match the rate your EQ app or device runs at. Keep 48 kHz if you’re not sure. A higher rate doesn’t make the EQ sound better. After changing it, generate your EQ again."],
      ["All fits", "Every fitter and band count that was generated. Pick any of them to save or download it."],
      ["Graph", "Response shows the predicted sound. Deviation from target shows the difference from your adjusted target. Open Graph options to show other curves or to align the fits to the target. Aligning changes the graph only."],
      ["Compare by ear", "Pick a second EQ and listen to both with the same recording, or rank every fit without seeing the names. Levels are matched while you listen."],
      ["Download formats", "A parametric EQ text file, Equalizer APO, Peace, Easy Effects, SoundSource, APOMac, YYEQ PhoneEQ and files for the Qudelix 5K and 5K Plus."],
      ["Download original target / Download preference target", "The original target is the curve you started from. The preference target includes your tuning changes. Both are available as CSV or TXT."],
      ["Loudness change and headroom", "The Main EQ preamp is one gain setting. " + LOUDNESS_NOTE + " Channel Match is counted when it is part of the download. Main EQ exports aim for 2 dB of estimated peak headroom within the format’s gain limits. Actual peaks depend on the recording and the rest of the playback chain."],
      ["Save as new EQ (saved EQ mode)", `Saves the saved EQ plus your adjustments as a new EQ in ${PERSONAL_AREA_TITLE}, named “… · tuned”. The original EQ is unchanged.`],
    ],
  },
  {
    id: "dock", title: "The playback sidebar on other pages", where: "Right edge of the screen, away from Tuning",
    rows: [
      ["When it appears", "Once a track is loaded, links inside Tuning, such as Open My Collection, keep the same music, sound, loop and position going. A small player then stays at the right edge of the screen, lower on phones. The main menu stops the music and clears the song and Undo, and so does a refresh."],
      ["Blue bars", "Open and close the player’s panel."],
      ["Play / Pause", "Always available, open or closed."],
      ["Waveform", "With the panel open: click to seek, or hold and drag to loop a part. Drag the loop edges to resize it."],
      ["Hearing", "Switches between AutoEQ and Your adjustments, or names the sound when there is nothing to compare."],
      ["Loop", "Turns the loop on or off. The waveform shows its range."],
      ["Return to Tuning", "Goes back to this page with everything as you left it. Editing happens only here."],
      ["Other players", "Starting another player or comparison on the site pauses the Tuning music. Press Play in the sidebar to return to it."],
    ],
  },
  {
    id: "privacy", title: "What stays on your device", where: "The whole page",
    rows: [
      ["Kept in this browser", "Your adjustments, snapshots, graph display, headphone measurements, saved EQs and fit defaults. If browser storage is unavailable, the page says so and everything still works in the open tab."],
      ["Music", "Audio files and folders you choose are played in this browser. They are not collected here."],
      ["Sent when you export", "If you agreed to share your listening results, downloading for a public target also sends the target, adjusted curve, settings and exported file for administrator-only research. EQ exports also include the measurement name. Private and imported targets, and targets still in review, are never sent. If you did not agree, the file is only saved on your device."],
    ],
  },
];

/** The first pass, one short line each. The names in the text are the names on the page's own tabs and buttons. */
const STEPS: [LucideIcon, string, string][] = [
  [Headphones, "Choose your headphones", "Open Headphones and pick a start: your headphones as they are, a target, or a saved EQ."],
  [Play, "Press Play", "A library song starts. Open Music to pick another song or use your own files."],
  [CircleDot, "Shape the sound", "Drag the dot on the Wheel. Sliders change one part at a time, and Filters take exact values."],
  [ArrowLeftRight, "Compare", "Switch between AutoEQ and Your adjustments at the top. Loop, in Music, repeats the same few seconds."],
  [Bookmark, "Keep versions", "Open Save & Export and press Save tuning snapshot whenever you like what you hear. Undo takes back any step."],
  [Download, "Download", "In Save & Export, pick an EQ from the list, pick your app or device, then download it."],
];

export default function TuningGuide({ topic }: { topic?: GuideTopic | null }) {
  const index = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState<ReadonlySet<GuideTopic>>(() => new Set(topic ? [topic] : []));
  const allOpen = open.size === TOPICS.length;
  function toggle(id: GuideTopic, shown: boolean) {
    setOpen(current => {
      if (current.has(id) === shown) return current;
      const next = new Set(current);
      if (shown) next.add(id); else next.delete(id);
      return next;
    });
  }
  return <div className="pt-guide">
    <section className="pt-guide-first" aria-labelledby="pt-guide-first-title">
      <h3 id="pt-guide-first-title">Six Steps to Your Own EQ</h3>
      <ol>{STEPS.map(([Icon, title, text], at) => <li key={title}>
        <span className="pt-guide-step" aria-hidden="true">{at + 1}</span>
        <div><strong><Icon size={16} aria-hidden="true"/>{title}</strong><p>{text}</p></div>
      </li>)}</ol>
    </section>
    <details className="pt-guide-examples">
      <summary><strong>Two worked examples</strong><span>Distant voices, and one sharp “s” sound</span></summary>
      <div>
        <div><h4>Voices sound distant</h4><ol>
          <li>Play a song with a clear vocal and turn on <strong>Loop</strong> on a sung line.</li>
          <li>Raise <strong>Mids &amp; ear gain</strong> by 1 dB.</li>
          <li>Switch between <strong>AutoEQ</strong> and <strong>Your adjustments</strong>.</li>
          <li>If it is better, press <strong>Save tuning snapshot</strong>, try 2 dB, and pick between the two.</li>
        </ol></div>
        <div><h4>One sharp “s” sound</h4><ol>
          <li>Open <strong>Filters</strong>.</li>
          <li>Choose <strong>Add band</strong>, then set 6500 Hz, −3 dB and Q 4. Or drag down on the graph near 6.5 kHz.</li>
          <li>Turn on <strong>Match loudness</strong> and compare with <strong>AutoEQ</strong>.</li>
        </ol></div>
      </div>
    </details>
    <div className="pt-guide-index">
      <h3 ref={index} tabIndex={-1}>Look Up a Control</h3>
      <button type="button" aria-pressed={allOpen} onClick={() => setOpen(allOpen ? new Set<GuideTopic>() : new Set<GuideTopic>(TOPICS.map(row => row.id)))}>{allOpen ? "Close all topics" : "Open all topics"}</button>
    </div>
    <div className="pt-guide-topics">
      {TOPICS.map(row => <details key={row.id} id={`pt-guide-${row.id}`} open={open.has(row.id)} onToggle={event => toggle(row.id, event.currentTarget.open)}>
        <summary><strong>{row.title}</strong><span>{row.where}</span></summary>
        <dl>{row.rows.map(([control, behavior]) => <div key={control}><dt>{control}</dt><dd>{behavior}</dd></div>)}</dl>
      </details>)}
    </div>
    <p><a href="/glossary/methodology#personal-tuning">Tuning method and credits</a></p>
  </div>;
}
