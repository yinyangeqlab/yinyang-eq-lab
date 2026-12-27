import type { HelpTopic } from "./site-help-guide";

export type HelpPanel = "tuning-sound" | "tuning-graph" | "tuning-tone" | "tuning-save" | "tuning-music" | "tuning-export"
  | "data-retention" | "data-nickname" | "data-activity";

export type HelpStep = {
  text: string;
  target?: string;
  open?: readonly HelpPanel[];
  ifMissing?: string;
  prerequisite?: string;
  manual?: true;
  action?: "lower-bass";
};

const sound = ["tuning-sound"] as const;
const soundTab = "[data-tab='sound']";
const musicTab = "[data-tab='music']";
const trackLoudness = "select[aria-label='Track loudness target']";
const musicSource = "select[aria-label='Music source']";
const startButton = "[data-setup='start']";
// Setup is a sheet over the page, so a tour points at the button that opens it and never opens it itself.
const changeSetup = "[data-setup='change']";
const duringRun = "During a run, use Change setup under Settings to reach this.";
const reviewChoices = "main.my-data a[href='/participation?review=1&return_to=/my-data']";
const submissionSearch = "#data-submissions input[type='search']";
const submissions = "#data-submissions > h2";
const tone = "[data-tab='sliders']";
const compare = ".pt-compare";
const eqMaker = ".pt-finalize-button";

const tours: Partial<Record<string, readonly HelpStep[]>> = {
  start: [
    { text: "Choose the headphones you’re wearing. Pick a saved measurement or browse for your model.", target: "[data-setup='headphones']" },
    { text: "Pick a music source. Use library songs or music from your device.", target: musicSource, ifMissing: ".yy-song", prerequisite: "During a run, select the song beside Play to change the music." },
    { text: "Choose which sounds to compare. Quick starter uses a smaller pool when available.", target: "[data-setup='sounds']", ifMissing: changeSetup, prerequisite: duringRun },
    { text: "Choose how many comparisons to hear before pausing to review your progress.", target: "select[aria-label='Comparisons per Session']", prerequisite: "This is on the start screen, before a run begins." },
    { text: "Select Start when you’re ready. If it’s disabled, read the message beside it.", target: startButton, manual: true, ifMissing: ".yy-panel-part", prerequisite: "Start appears before a run begins. If a run is already open, use its session controls." },
  ],
  headphones: [
    { text: "Select your headphones here, then choose In-Ear or Over-Ear and find the model you’re wearing.", target: "[data-setup='headphones']" },
    { text: "If your model is missing, browse the database or use the upload option for your own measurement. Both are in the same sheet.", target: "[data-setup='headphones']" },
  ],
  pool: [
    { text: "Open Sounds to Compare. Choose the full pool, Quick starter, or your own pool.", target: "[data-setup='sounds']", ifMissing: changeSetup, prerequisite: duringRun },
    { text: "If you choose your own pool, use Find a target there to look up curves and select the ones you want.", target: "[data-setup='sounds']", ifMissing: changeSetup, prerequisite: duringRun },
  ],
  "personal-music": [
    { text: "Choose a library option, My playlist or My music.", target: musicSource, ifMissing: ".yy-song", prerequisite: "During a run, select the song beside Play, then use Music from." },
    { text: "For music from your device, start the run and add a stereo file from the song beside Play. Pick the local file again after reloading.", target: ".yy-song", ifMissing: startButton, prerequisite: "Start a run to use the player’s file chooser." },
  ],
  normalization: [
    { text: "Loudness is on the start screen. During a run, its current level is under Settings.", target: trackLoudness, ifMissing: "#listen-settings", prerequisite: duringRun },
    { text: "Loudest plays every song as loud as it can without clipping. Choose −14, −16 or −18 LUFS for a fixed level, or Off to keep the track’s original level before EQ.", target: trackLoudness, ifMissing: changeSetup, prerequisite: duringRun },
  ],
  "personal-channels": [
    { text: "Left/right matching is on the start screen. During a run, its current choice is under Settings.", target: "select[aria-label='Personal channel matching']", ifMissing: "#listen-settings", prerequisite: duringRun },
    { text: "Use Auto for paired measurements, Uploaded for your own two-channel preset, or Off to turn correction off.", target: "select[aria-label='Personal channel matching']", ifMissing: changeSetup, prerequisite: duringRun },
  ],
  vote: [
    { text: "Play A. For a matched passage, note where you started in the track.", target: ".yy-tile[data-tone='a']", ifMissing: startButton, prerequisite: "Start a tournament and load music to see the two sounds." },
    { text: "Play B. When Same Passage on Both is on, play at least five seconds of the same passage on both sides.", target: ".yy-tile[data-tone='b']", ifMissing: startButton, prerequisite: "Sound B appears during an active comparison." },
    { text: "Read the line under the choices. When they unlock, make your selection.", target: "[data-ballot]", manual: true, ifMissing: startButton, prerequisite: "The preference controls appear during a comparison." },
  ],
  listen: [
    { text: "Play A and B to hear the same song with each sound. If playback is silent, make sure a track is loaded.", target: ".yy-tile[data-tone='a']", ifMissing: startButton, prerequisite: "Start a tournament and load a track to see both sounds." },
    { text: "Choose Tie when neither sounds better. Use Skip this pair if you can’t judge it.", target: "[data-ballot]", manual: true, ifMissing: startButton, prerequisite: "The choices appear during a comparison." },
  ],
  finalists: [
    { text: "Open your results and review the message above your ranking. It explains what’s needed for a finalist check.", target: ".personal-results", manual: true, ifMissing: "[data-help='results']", prerequisite: "Pause and see your results to check readiness." },
    { text: "When the check is ready, choose Check top … on other music. A different recording of the same song may count as the same reference.", target: ".personal-results", manual: true, ifMissing: "[data-help='results']", prerequisite: "Pause and see your results first." },
  ],
  "personal-results": [
    { text: "Use Pause and see results during a run to open your personal ranking.", target: "[data-help='results']", ifMissing: ".personal-results", prerequisite: "Start a run to see the session controls." },
    { text: "In your results, Fine-tune beside a sound opens it in Advanced Tuning, where you can see its curve.", target: ".personal-results", manual: true, ifMissing: "[data-help='results']", prerequisite: "Pause and open your results first." },
  ],
  resume: [
    { text: "Saved runs lists every run stored in this browser, with Export and Delete.", target: "[data-setup='runs']", ifMissing: changeSetup, prerequisite: duringRun },
    { text: "Choose the same headphones, sounds, loudness and left/right matching you used before. The matching run opens where you left it.", target: "[data-setup='headphones']" },
  ],
  "eq-support": [
    { text: "Open Headphones to choose the sound you’ll work with.", target: soundTab },
    { text: "Choose Target to make EQ from a headphone measurement, or Saved EQ to listen to a preset you already have.", target: ".sound-mode", open: sound },
  ],
  "tuning-headphones": [
    { text: "Open Headphones to see the sound and headphone setup.", target: soundTab },
    { text: "In Target mode, pick a headphone measurement. To use an existing preset, choose Saved EQ and select it.", target: ".sound-headphones .measurement-picker, .sound-saved select", open: sound },
  ],
  "target-picker": [
    { text: "Open Headphones and use Target mode for a starting curve.", target: ".sound-mode", open: sound },
    { text: "Search by name or source. Use Sort to change the order.", target: "#tuning-target-search", open: sound, ifMissing: ".sound-mode", prerequisite: "Choose Target mode to see the target search." },
    { text: "To bring your own curve, choose Import and select a CSV or TXT file.", target: ".pt-import", open: sound, ifMissing: ".sound-mode", prerequisite: "Choose Target mode to see Import." },
  ],
  "bass-masks-vocals": [
    { text: "Open Sliders to see the broad sound controls.", target: tone, open: ["tuning-graph", "tuning-tone"] },
    { text: "Lower Bass by 0.5–1 dB. Replay the same line and listen for clearer vocals.", target: "input[aria-label='Bass gain']", open: ["tuning-graph", "tuning-tone"], action: "lower-bass", prerequisite: "If editing is paused, switch back to Your adjustments to adjust the slider." },
    { text: "Switch between AutoEQ and Your adjustments to check the difference. Use the same passage for both.", target: compare, prerequisite: "Load a track and choose a starting sound before comparing." },
  ],
  "treble-harsh": [
    { text: "Open Sliders to see the broad sound controls.", target: tone, open: ["tuning-graph", "tuning-tone"] },
    { text: "Lower Treble by 0.5–1 dB. Listen again for the harsh consonants or cymbal hits.", target: "input[aria-label='Treble gain']", open: ["tuning-graph", "tuning-tone"], prerequisite: "If editing is paused, switch back to Your adjustments to adjust the slider." },
    { text: "Compare AutoEQ with Your adjustments on the same passage.", target: compare },
  ],
  tune: [
    { text: "Use Wheel to shape the whole sound, or Sliders for one part such as Bass, Mids or Treble.", target: tone, open: ["tuning-graph"] },
    { text: "Use Filters to edit frequency, gain and Q. The graph also lets you adjust individual bands.", target: "[aria-label='Editing view'] button[title='Exact shape, frequency, Q and narrow corrections']" },
    { text: "Use Undo to reverse an edit. Return to Your adjustments if listening to a saved snapshot has paused editing.", target: ".pt-editor-actions" },
  ],
  snapshots: [
    { text: "Open Save & Export. Under Snapshots, use an empty slot to keep a copy of your current edits.", target: ".pt-snapshot-save", open: ["tuning-export"], ifMissing: "[aria-label='Tuning snapshots']", prerequisite: "Choose a starting sound to see its slots. If all are full, review the existing snapshots." },
    { text: "Choose a saved slot to compare it. Return to Your adjustments when you want to edit again.", target: "[aria-label='Tuning snapshots']", open: ["tuning-export"], ifMissing: soundTab },
  ],
  "tuning-compare": [
    { text: "Choose a track so you can hear your edits and the starting sound on the same music.", target: musicTab },
    { text: "Switch between AutoEQ and Your adjustments. Replay the same line or use Loop to hear the same section.", target: compare },
  ],
  "tuning-loudness": [
    { text: "In Music, turn on Match loudness beside the volume to reduce volume differences between EQ versions.", target: ".pt-loudness-toggle", open: ["tuning-music"] },
    { text: "Compare AutoEQ and Your adjustments on the same track. Matching adjusts playback levels while preserving the exported filters.", target: compare },
  ],
  "tuning-playback": [
    { text: "Open Music to pick a library track or a file or folder from your device.", target: musicTab },
    { text: "Set the playback volume under the waveform. Dynamics becomes available after the track is analyzed.", target: ".pt-unified-player", open: ["tuning-music"] },
  ],
  graphs: [
    { text: "Use the checkboxes beside the curve names to show the responses you want to compare.", target: ".pt-response-overlays", open: ["tuning-graph"], ifMissing: "#tuning-curve", prerequisite: "A linked headphone measurement is needed for raw and predicted response overlays." },
    { text: "Use Graph display to adjust the chart scale or size.", target: ".pt-axis-button", open: ["tuning-graph"], ifMissing: "#tuning-curve" },
  ],
  "tuning-channels": [
    { text: "Use a headphone measurement with Left and Right responses or a supported two-channel preset.", target: ".sound-headphones .measurement-picker", open: sound, ifMissing: soundTab },
    { text: "Open Save & Export to find Channel match. It becomes available when a supported match is loaded.", target: "input[aria-label='Enable channel match']", open: ["tuning-export"], prerequisite: "Choose a paired measurement or a supported match preset first." },
    { text: "Open Channel Match for its stereo WAV. For editable filters, set What to include above to Channel Match only.", target: "#tuning-channel-match", open: ["tuning-export"], prerequisite: "A channel match is needed before downloads are available." },
  ],
  "tuning-loop": [
    { text: "Open Music and load a track from the library or your device.", target: musicTab },
    { text: "Hold and drag across the waveform to loop a part, or press Loop to repeat a few seconds from the playhead.", target: ".pt-loop-toggle", open: ["tuning-music"], prerequisite: "Load a track to enable Loop." },
    { text: "Use Start and End under the waveform to set exact times. Press Loop again to remove the loop.", target: ".pt-loop-bounds input", open: ["tuning-music"], ifMissing: ".pt-loop-toggle", prerequisite: "Turn on Loop to see the Start and End fields." },
  ],
  "make-eq": [
    { text: "Use Target mode and choose a headphone measurement to fit the EQ for your headphones.", target: ".sound-headphones .measurement-picker", open: sound, ifMissing: ".sound-mode", prerequisite: "Choose Target mode to see the measurement picker." },
    { text: "Open Save & Export and choose Generate My EQ once your sound and measurement are ready.", target: eqMaker, open: ["tuning-export"], manual: true, ifMissing: soundTab, prerequisite: "Choose a target and a measurement first." },
    { text: "Choose an EQ from the list, then save it or download it for a compatible app.", target: "#tuning-eq-results", open: ["tuning-export"], ifMissing: eqMaker, prerequisite: "Generate EQ first to see the results." },
  ],
  "curve-export": [
    { text: "Use Target mode to download the starting or edited response curve.", target: ".sound-mode", open: sound },
    { text: "Open Save & Export. For the starting response choose Download original target. For your edited response choose Download preference target, then CSV or TXT.", target: ".pt-export-downloads", open: ["tuning-export"], ifMissing: soundTab, prerequisite: "Choose Target mode and wait for the target curve to load." },
  ],
  sharing: [
    { text: "Review the settings under Data Choices to see what this browser’s current account shares.", target: "#data-sharing > :is(h2, h3)", ifMissing: reviewChoices, prerequisite: "The saved choices appear when linked data is available." },
    { text: "Choose Review data choices to review or change future sharing. Saving your choices is a separate step on that page.", target: reviewChoices },
  ],
  submissions: [
    { text: "Under Your submitted data, use Find a submission. Check its title, date and record type.", target: submissionSearch, ifMissing: submissions, prerequisite: "The search appears when linked submissions can be managed from this browser." },
    { text: "Use Delete submission… only on the entry you intend to remove. Review the confirmation before proceeding.", target: ".data-records article:only-of-type > button", manual: true, ifMissing: submissionSearch, prerequisite: "Use Find a submission to narrow the list to the record you intend to remove." },
  ],
  "clear-browser": [
    { text: "Review the results saved in this browser. Clearing this copy pauses its automatic Sync and keeps the account copy.", target: "#data-browser > :is(h2, h3)" },
    { text: "Choose Clear saved data in this browser… if you want to clear the entire local copy. Review the confirmation before proceeding.", target: "#data-browser > .data-danger", manual: true },
  ],
  "delete-all": [
    { text: "Review Your submitted data first. Use the individual controls if you only want to remove a particular record.", target: submissions, prerequisite: "Linked data management must be available in this browser." },
    { text: "Choose Delete linked data and sign out… only if you want to remove linked contributions and local saved data and end access for this sign-in.", target: "#data-submissions > .data-danger", manual: true, prerequisite: "This action appears when linked data management is available." },
  ],
  "personal-privacy": [
    { text: "In My Data, review the Personal Test Results choice. Personal Tournament progress is saved in this browser.", target: "#data-sharing > :is(h2, h3)", ifMissing: reviewChoices },
    { text: "Use Review data choices to manage future research sharing. Personal choices are separate from blind test rankings.", target: reviewChoices },
  ],
  "browser-id": [
    { text: "Open the Browser ID section in the browser you originally used to submit.", target: "#data-browser-id > :is(h2, h3)", ifMissing: "#data-browser-id" },
    { text: "Use the copy button there when an ID is available. For older records, review the ownership instructions in that section.", target: "#data-browser-id", manual: true },
  ],
  sync: [
    { text: "Review Sync & Devices to see the account’s available options.", target: "main.profile-page h1" },
    { text: "Review the copies and approved devices before choosing what to keep. Select music files again on each device." },
  ],
  retention: [
    { text: "Open Retention & deletion records to review what happens to past records and browser copies.", target: "#data-retention > summary", open: ["data-retention"] },
    { text: "Manage linked records under Your submitted data. Changes to sharing permissions and removal of past records use separate controls.", target: submissions, ifMissing: "#data-browser > :is(h2, h3)" },
  ],
  activity: [
    { text: "Find Your recorded activity and open Show activity records to review available events.", target: "#data-activity > details > summary", open: ["data-activity"], prerequisite: "The activity section appears when linked data is available." },
    { text: "To change identifiable activity monitoring, choose Review data choices.", target: reviewChoices },
  ],
  nickname: [
    { text: "Open Nickname & account tools to see the nickname editor.", target: "#data-account-tools > summary", open: ["data-nickname"] },
    { text: "Type a nickname in the field and use its Save button when you’re ready.", target: "#listener-nickname", open: ["data-nickname"], prerequisite: "The nickname field requires a sign-in that supports nicknames." },
  ],
};

const panelControls: Record<HelpPanel, { selector: string; disclosure?: true }> = {
  "tuning-sound": { selector: ".pt-shell [data-tab='sound'][aria-pressed='false']" },
  "tuning-graph": { selector: ".pt-shell [data-tab='graph'][aria-pressed='false']" },
  "tuning-tone": { selector: ".pt-shell [data-tab='sliders'][aria-pressed='false']" },
  "tuning-save": { selector: ".pt-shell [data-tab='export'][aria-pressed='false']" },
  "tuning-music": { selector: ".pt-shell [data-tab='music'][aria-pressed='false']" },
  "tuning-export": { selector: ".pt-shell [data-tab='export'][aria-pressed='false']" },
  "data-retention": { selector: "main.my-data details#data-retention", disclosure: true },
  "data-nickname": { selector: "main.my-data details#data-account-tools", disclosure: true },
  "data-activity": { selector: "main.my-data #data-activity > details", disclosure: true },
};

export function walkthroughSteps(topic: HelpTopic): readonly HelpStep[] {
  return (Object.hasOwn(tours, topic.id) ? tours[topic.id] : undefined) ?? topic.steps.map((text, index) => ({
    text, target: index === 0 ? topic.targets?.[0] : undefined,
    ifMissing: index === 0 && topic.targets?.length ? topic.targets.slice(1).join(", ") || undefined : undefined,
  }));
}

export function walkthroughPanel(panel: HelpPanel) {
  return panelControls[panel];
}
