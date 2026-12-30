export type HelpTopic = {
  id: string;
  title: string;
  href: string;
  terms: string;
  steps: readonly string[];
  // Ordered from the exact control to the nearest visible prerequisite.
  targets?: readonly string[];
};

const personal = "/shootout/personal";
const tuning = "/preference-tuning";
const data = "/my-data";

export const helpTopics: readonly HelpTopic[] = [
  {
    id: "compare-options", title: "Compare EQ presets or target curves", href: "/listen", targets: ["#welcome-modes-title"],
    terms: "which comparison mode; can i compare eq and targets; both eq presets and target curves",
    steps: ["Yes. Use A/B EQs to switch between two EQ presets on the same passage. The names stay hidden until the reveal.", "Use Open Comparison to see two target curves side by side and listen to both with your headphone measurement. Pick a comparison below for its controls."],
  },
  {
    id: "compare-targets", title: "Compare two target curves side by side", href: "/shootout?mode=open", targets: [".yy-panel-part"],
    terms: "compare target curves; side by side comparison of target; see both curves; see targets next to one another while listening; choose two targets; open comparison; visual ab graph; compare frequency response; compare two sounds; compare targets",
    steps: ["Use Open Comparison to pick two targets, see their names, and switch between A and B with the same music. Turn on Show curves under Settings to draw both. Choose a headphone measurement to hear them on your setup.", "Use Personal Tournament if you want the site to pick pairs for you and hide their identities until results."],
  },
  {
    id: "compare-eq", title: "Compare two EQ presets", href: "/eq-compare", targets: ["#quick-headphones", ".quick-preset", ".quick-song", ".quick-side"],
    terms: "side by side comparison of eq; compare two eqs; compare eq; blind eq comparison; ab eq presets; compare two presets; upload two eq files; load two filter files and hear which I prefer; compare equalizers; test peace presets",
    steps: ["In Compare, open A/B EQs and choose the headphones you’re wearing.", "Click the preset name or Load EQ on either side. Pick a Saved EQ or open an EQ settings TXT.", "To hear your EQ against PEQdB, load your saved EQ first. Then choose PEQdB Standard or PEQdB Precise at 5, 10, 15 or 20 bands on the other side.", "Click the song beside Play to open the Jukebox. You can also add a local audio file there.", "Once both EQs are loaded, their names and curves are hidden. Choose a trial count and select Begin session.", "Play A and B, then vote for your preference or a tie. Each trial shuffles the sides. The final vote reveals the results."],
  },
  {
    id: "eq-support", title: "What EQ does the site support?", href: tuning, targets: [".sound-mode", ".pt-sound-bar"],
    terms: "does this support eq; eq support; does this have eq; equalizer; parametric equalization; use equalizer; apply eq; what eq can i use; use peq; can i use eq; supported eq formats",
    steps: ["Yes. You can make parametric EQ from a target and a headphone measurement in Advanced Tuning, play a saved EQ in the Listening Pool, or switch between two presets in A/B EQs.", "Open the Headphones / Target bar in Advanced Tuning to choose Target or Saved EQ."],
  },
  {
    id: "start", title: "Start a Personal Tournament", href: personal, targets: ["[data-setup='start']", "#listen-settings"],
    terms: "start personal tournament; cannot start; wont start; start greyed out; start disabled; nothing happens start; getting started; begin first round; setup tournament; control gray before the first round; how to play; how to start; play tournament; gray start control before first comparison",
    steps: ["Choose your headphones and music, then select Start. The same screen lists every setting a run begins with: sounds to compare, comparisons per session, loudness and left/right matching.", "If Start is disabled, check the message beside it. A session size sets a stopping point. You can continue listening after reviewing your progress."],
  },
  {
    id: "headphones", title: "Find or add a headphone measurement", href: personal, targets: ["[data-setup='headphones']"],
    terms: "find my headphones; pick headphones; add headphone measurement; headphones not listed; headphone model missing; import frequency response; upload headphone measurement; fit iem; choose in ear over ear; headphone not showing; add headphones",
    steps: ["Select your headphones at the top of the page. Choose In-Ear or Over-Ear and look for an existing measurement or browse the database. Use the measurement upload option if you have your own response file.", "Use a measurement for the headphones you are wearing. Changing the measurement can switch you to a different saved run."],
  },
  {
    id: "pool", title: "Choose which targets enter the tournament", href: personal, targets: ["[data-setup='sounds']", "[data-setup='change']"],
    terms: "choose targets; what targets are available; change target pool; quick starter; custom pool; add private target to tournament; fewer curves; number of targets; only a handful of curves in bracket; filter targets; targets to compare",
    steps: ["On the start screen, select the button beside Sounds to Compare. During a run, use Change setup under Settings. Use the public pool, Quick starter for a smaller pool, or Choose my own pool to pick individual targets.", "A large pool can take several sessions to explore. Changing the pool may switch you to a different saved run."],
  },
  {
    id: "personal-music", title: "Choose or change music for a tournament", href: personal, targets: ["select[aria-label='Music source']", ".yy-song"],
    terms: "choose a different song; change song; bring my own music; upload my own song; can i use local music; pick playlist; custom audio; music source; random tracks; play my file; use my own music; file disappeared; bring in a recording on my phone; use an audio file already on my device; songs",
    steps: ["Click the song beside Play to open the Jukebox. Music from offers Random library songs, One library song, My playlist or My music. For your own music, start the run, then add a stereo file there.", "Pick local files again after reloading. Older choices stay saved when you change music. Finalist checks need different songs, so a varied playlist can help."],
  },
  {
    id: "normalization", title: "Normalize track loudness in Personal Tournament", href: personal, targets: ["select[aria-label='Track loudness target']", "[data-setup='change']"],
    terms: "loudness normalization; normalization; normalisation; normalize songs; does this support loudness normalization; match volume across songs; lufs; loudness; track loudness; keep music at same volume; level normalize; a song blasts compared with the next one",
    steps: ["Yes. In Personal Tournament, use Loudness on the start screen. During a run, use Change setup under Settings. It starts at Loudest, which makes both sides equally loud and plays every song as loud as it can without clipping. You can also choose −14, −16 or −18 LUFS, or Off.", "The LUFS settings set the song’s level before EQ, so songs are closer to each other but quieter. They match A and B in the mids only, so a side with more bass or treble can sound a little louder. Changing this setting can switch you to a different saved run."],
  },
  {
    id: "personal-channels", title: "Match the left and right channels", href: personal, targets: ["select[aria-label='Personal channel matching']", "[data-setup='change']"],
    terms: "left right balance; channel match; one side louder; uploaded preset missing; use l r measurements; stereo correction; auto match; qudelix ch 0 ch 1",
    steps: ["Use Left/right matching on the start screen. During a run, use Change setup under Settings. Auto uses the saved Left and Right responses when both exist. Uploaded uses a two-channel PEQdB or Qudelix TXT preset. Off leaves target EQ active and turns channel correction off.", "If Uploaded is blocking Start, add a two-channel preset or choose Auto or Off."],
  },
  {
    id: "vote", title: "Why is my preference button locked?", href: personal, targets: ["[data-ballot]", "[data-setup='start']"],
    terms: "why cant i vote; vote button greyed out; locked vote; prefer a disabled; cannot choose; cannot submit choice; played both but it will not accept my choice; wont let me vote; voting locked; prefer b; matched five second passage; how do i vote; vote unavailable",
    steps: ["Start a run and play A and B. When Same Passage on Both is on, play at least five seconds of the same passage on both sides. The line under the choices says what is still needed.", "If a sample will not play, check that a song is loaded and the source curves have finished loading."],
  },
  {
    id: "listen", title: "Play, switch, practice or skip a comparison", href: personal, targets: [".yy-tile", "[data-setup='start']"],
    terms: "nothing plays; no sound; why no audio; playback not working; cant hear; audio wont play; no difference; play a and b; switch sides; what is tie; practice; skip comparison; play audio; same passage; unsure tie; cannot make out a winner in this pair; target a and b look the same; target names hidden; why curves hidden",
    steps: ["Play A and B to compare the same music. If playback is silent, check that the player has a track, its volume is up, and your browser can play the source. After reloading, reselect a locally chosen file.", "Choose Prefer A, Tie or Prefer B. Use Skip this pair if you cannot judge it. Turn on Practice under Settings to try a choice that does not count toward the run."],
  },
  {
    id: "personal-results", title: "See your personal ranking", href: personal, targets: [".personal-results", "[data-help='results']"],
    terms: "how can i see my results; see targets i heard; reveal curves; see finalist target curves; show winner; reveal target names; find favorite; view shortlist; see ranking of my targets; podium; see graph of finalists; curves for the sounds that reached the end; see what i picked; personal tournament results",
    steps: ["Select Pause and see results in the current session. Your ranking shows your current favorite or close contenders.", "Use Check top … on other music when the run is ready, or explore more comparisons."],
  },
  {
    id: "resume", title: "Resume, undo, export or delete a saved run", href: personal, targets: ["[data-setup='runs']", "[data-setup='change']"],
    terms: "resume next session; old tournament gone; saved tournament; progress disappeared; undo last choice; reverse a pick I made by accident; fix wrong vote; delete personal run; export personal run; reset tournament; clear personal run; recover lost progress; does it save progress",
    steps: ["Return to the same browser and choose the original headphones, sounds, loudness and left/right matching. The tournament keeps separate progress for each setup and opens the matching run where you left it.", "Undo last choice reopens the most recent local comparison. Saved runs, on the start screen and in Change setup, lists every run to export or delete. Optional research submissions are managed separately in My Data."],
  },
  {
    id: "finalists", title: "Check finalists on different songs", href: personal, targets: [".personal-results", "[data-help='results']", "[data-setup='start']"],
    terms: "cant check finalists; why are finalist checks disabled; two different songs; how many songs for finalists; why no winner; check top 3; finalist readiness; need more tracks before trying the top choices; recheck contenders; how many comparisons; does tie count",
    steps: ["Use Pause and see results to review your current ranking. The message above the ranking explains whether Check top … on other music is ready. If it asks for more evidence, keep exploring the pool or add a more varied playlist.", "Finalist checks use different song references. Multiple recordings of the same song may share a reference. A tie records no preference and several settings can share the lead."],
  },
  {
    id: "tuning-headphones", title: "Choose headphones or load a saved EQ in Tuning", href: tuning, targets: ["#tuning-headphones .measurement-picker", ".pt-sound-bar"],
    terms: "headphones in tuning; find headphone measurement in tuning; headphones missing in tuning; select a headphone for target; no headphones chosen; load saved eq in tuning; audition a saved preset; listen with a saved preset; work without measurement; why is eq disabled",
    steps: ["Open Headphones. In Target mode, choose an existing headphone measurement, browse the database or add your own. Generate My EQ also opens the picker when the measurement is missing.", "Switch to Saved EQ to play an existing preset. A saved preset can still work if its linked measurement is missing. That measurement is needed for headphone-response overlays."],
  },
  {
    id: "target-picker", title: "Find, sort or import a starting target", href: tuning, targets: ["#tuning-target-search", ".pt-sound-bar"],
    terms: "find target curve; search targets; see ranked targets; alphabetical order; global rank sort; choose starting target; open target dropdown; import target csv; import target txt; load my own curve; bring a curve in from another app; import a curve from somewhere else; target missing; find harman",
    steps: ["Open the Headphones / Target bar, select Target, and search by name or source. Use Sort to switch between Global rank and Alphabetical.", "Import accepts target curves as CSV or TXT. Choose a headphone measurement to hear the target applied to your headphones."],
  },
  {
    id: "bass-masks-vocals", title: "Bring vocals out of heavy bass", href: tuning,
    targets: ["input[aria-label='Bass gain']", "[aria-label='Editing view']", "#tuning-curve"],
    terms: "bass is drowning out vocals; bass overpowers vocals; low end buries the voice; voice is muffled when bass hits; bass overwhelms the singing; bass makes voices hard to hear; kick drum hides the singer; kick makes the singer sound far back; singer disappears behind the kick",
    steps: ["Try a small bass cut in Advanced Tuning. Open Sliders and lower the Bass slider by 0.5–1 dB. Replay the same line of a song. If the voice is still buried, lower Bass another small step.",
      "Switch between AutoEQ and Your adjustments to hear whether the words are clearer. Keep the setting that brings the voice forward without making the song sound thin."],
  },
  {
    id: "treble-harsh", title: "Soften sharp treble and sibilance", href: tuning,
    targets: ["input[aria-label='Treble gain']", "[aria-label='Editing view']", "#tuning-curve"],
    terms: "piercing s and t sounds; harsh treble; sibilance; sharp hi-hat sounds; hi hats sound too sharp; tame cymbals; vocals sound hissy",
    steps: ["In Advanced Tuning, open Sliders and lower Treble by 0.5–1 dB. Replay the same line or cymbal hit, then switch between AutoEQ and Your adjustments to check whether the sharpness eased.",
      "If that makes the whole track sound dull, undo the broad change. Use Filters for a smaller, narrower cut and compare again."],
  },
  {
    id: "tune", title: "Adjust bass, mids, treble and individual filters", href: tuning, targets: ["[aria-label='Editing view']", "#tuning-curve"],
    terms: "tune by ear; more bass; change bass mids treble; reduce harsh treble; tune warmth; change filter frequency gain q; add peak dip; narrow correction; parametric filters; how to eq; edit peq; bell shelf; undo tuning; reset tuning; adjust sound",
    steps: ["Use Wheel to shape the whole sound or Sliders for one part at a time. Use Filters to adjust frequency, gain and Q or add a narrow correction. You can also move editable handles on the graph.", "If controls are locked while a different sound is playing, return to Your adjustments. Undo reverses an edit. Reset opens a confirmation before restoring the starting settings."],
  },
  {
    id: "tuning-compare", title: "A/B your tuning against the starting sound", href: tuning, targets: [".pt-compare-start", "[aria-label='Tuning snapshots']", "#tuning-curve"],
    terms: "compare your tuning to original; original vs adjusted; autoeq vs my adjustments; turn eq off; no eq; start vs tuning; before after; a b compare my tuning; toggle bypass; hear changes; compare snapshot; listen to snapshot; ab original target; your tuning starting sound",
    steps: ["Load music and use No EQ, AutoEQ and Your adjustments at the top of the page. Loop a passage if you want to hear the same section again.", "Save a snapshot to keep an adjustment for comparison. No EQ bypasses the AutoEQ and your adjustments, while channel match has its own switch."],
  },
  {
    id: "snapshots", title: "Save and compare tuning snapshots", href: tuning, targets: ["[aria-label='Tuning snapshots']", ".pt-compare-start", "#tuning-headphones"],
    terms: "how to save snapshot; where are snapshots; save current sound for later; keep this version while trying another; store tuning adjustment; compare tuning versions; snapshot missing; rename snapshot; apply snapshot; replace snapshot",
    steps: ["In Tune by ear, use an available slot under Tuning snapshots to keep a copy of your current edits. Select a saved slot to hear it, or open its controls to rename, apply, replace or remove it.", "Snapshots belong to the current starting sound and headphone setup. Return to that setup to find them. Select Your adjustments to continue editing."],
  },
  {
    id: "tuning-loudness", title: "Match the loudness of EQ versions in Tuning", href: tuning, targets: [".pt-loudness-toggle", "#tuning-curve"],
    terms: "match loudness; normalization in preference tuning; normalize eq; volume matching in tuning; loudness normalization; normalization; normalisation; equalize volume; match volume between eqs; playback level; loudness; level match",
    steps: ["Yes. Open Music and turn on Match loudness beside the volume. It estimates playback levels from the current track and turns louder versions down when comparing your tuning, the starting sound and snapshots.", "This changes listening levels. Your tuning and exported filters stay as saved."],
  },
  {
    id: "tuning-playback", title: "Play music, loop, or adjust dynamics in Tuning", href: tuning, targets: [".pt-music-toggle", "[aria-label='Listen and compare']"],
    terms: "choose music tuning; tuning use own song; load a track; add audio folder; waveform; dynamics slider; compression expansion; music preview; why tuning isnt playing",
    steps: ["Open Music to choose a library song or a file or folder from your device. If the folder picker shows Load track, select it to load the track.", "The Dynamics control becomes available when the loaded track has been analyzed. Use the playback volume control to set a comfortable level."],
  },
  {
    id: "tuning-loop", title: "Loop part of a song", href: tuning,
    targets: [".pt-loop-toggle:not(:disabled)", ".pt-strip-expand", ".pt-music-toggle"],
    terms: "loop a part; drag to loop; highlight a section; remove a loop; repeat a chorus; replay a verse; repeat a section in tuning; loop start and end; repetitive playback",
    steps: ["Hold and drag across the waveform to highlight a part and loop it. This works in every player on the site. Press Loop to remove it and play on.",
      "In Advanced Tuning, open Music to set exact Start and End times. The loop keeps repeating while you switch between AutoEQ and Your adjustments."],
  },
  {
    id: "graphs", title: "Show measurement, target and EQ response graphs", href: tuning, targets: [".pt-response-overlays", ".pt-axis-button", "#tuning-curve"],
    terms: "how do i see the graph; show raw measurement; see frequency response; predicted headphone response; see what filters predict headphones will do; show measured curve; graph display; zoom chart; see overlays; show original and adjusted targets; see eq graph; show graph",
    steps: ["In Tune by ear, use the overlay checkboxes below the chart to show the available responses. Use Graph display to adjust the chart scale and size.", "A linked headphone measurement is needed for raw or predicted headphone response overlays. Saved filters can still work without a linked measurement."],
  },
  {
    id: "graph-viewer-order", title: "Choose which curve is in front in Graph Viewer", href: "/graph-viewer", targets: ["[aria-label='Graph']"],
    terms: "graph viewer; bring to front; bring forward; curve order; layer order; curve hidden behind another; overlapping curves; reorder curves; drag curves; legend; which curve is which; hide a curve; fade a curve; curve opacity; left and right channels on graph; compare headphone and target graphs; download target curve",
    steps: ["Under Curves, headphones and targets each have a list. Drag a curve higher in its list to bring it forward.", "When both lists have curves, choose Bring to front beside Headphones or Targets to draw it over the other. The number in each row counts the curves from the front, and is also at the end of its line.", "Press the eye in a row to fade its curve, press again to hide it, and once more to bring it back.", "If a headphone has left and right measurements, choose L+R in its row to see both, or Avg, L or R for one line. The right side is a different shade of the same color. Only targets are dashed.", "Left and right files whose names differ only by L and R become one headphone, whether you open them together or one after the other."],
  },
  {
    id: "graph-viewer-clear", title: "Clear the graph in Graph Viewer", href: "/graph-viewer", targets: [".graph-bulk"],
    terms: "graph viewer; bass, mids and treble; zoom in; clear graph; reset graph; remove all curves; delete curves; start over; undo; graph disappeared; keep graph; graph saved when switching tabs; reset view; zoom",
    steps: ["Clear, under Curves, takes every curve off the graph. To take only some off, press Select, check their rows and press Remove. Undo brings them back.", "Bass, Mids, Treble, Zoom to fit and Exact range change only the part of the graph shown, and Reset view goes back to all of it.", "Your graph stays when you visit other pages or reload. It is kept in this browser tab until you close it, and it isn’t synced."],
  },
  {
    id: "shared-setup", title: "Keep your headphones, files and target when you switch tools", href: "/graph-viewer", targets: [".graph-add"],
    terms: "graph viewer to advanced tuning; switch pages; keep my headphones; keep my files; same headphones in every tool; same target; remember my settings; carry over; use here; keep mine; settings lost when changing page; import files again; use my measurement in another tool",
    steps: ["The headphones and target you chose last open in the next EQ tool or in Graph Viewer. Files you opened count too, with their left and right sides.", "If you already started something there, the page asks first. Choose Use here to switch, or Keep mine to stay as you are.", "Your setup in A/B EQs and Peak & Dip Finder also stays while you visit other pages. All of this is kept in this browser tab until you close it, and it isn’t synced.", "Listening tests keep their own headphones, because your votes are recorded with them."],
  },
  {
    id: "graph-viewer-save", title: "Average, download or share graphs in Graph Viewer", href: "/graph-viewer", targets: [".graph-bulk"],
    terms: "graph viewer; average curves; average measurements; average several headphones; select all graphs; checkbox; download all curves; download selected; zip; save graph as image; screenshot; share graph; picture with legend; png",
    steps: ["Under Curves, press Select and check the rows you want, or the box beside Headphones or Targets for the whole list. With nothing checked, Average and Download use every curve that isn’t hidden.", "Average adds one new curve for the headphones and one for the targets, over the range they all cover. It is drawn heavier than the rest.", "Download saves the curves as text files that open here and in REW. Several arrive together in one ZIP.", "Save image, under the graph, makes a PNG with a legend: names, line styles, who measured each headphone, and what each EQ does to the level."],
  },
  {
    id: "loudness-change", title: "See how much louder or quieter an EQ is", href: "/shootout?tab=eqs", targets: [],
    terms: "loudness change; total gain; preamp; gain at 1 khz; how much quieter is my eq; why is my eq so quiet; louder eq; volume loss; loudness score; headroom; make my eq louder; loudest eq; louder fit; all-band fit louder",
    steps: ["Look for Loudness change beside the preamp in Quick AutoEQ, your Advanced Tuning results, My Collection and Graph Viewer. It estimates how much louder or quieter typical music gets, preamp and Channel Match included.", "Two EQs with the same preamp can play at different volumes, because boosts give some of the level back. A song with more or less bass can differ from the estimate by about 1 dB, sometimes more.", "To get some volume back, choose Louder: after Generate AutoEQ in Quick AutoEQ, in the list of EQs in Advanced Tuning, or under Aim for in Graph Viewer. It holds back the highest boosts, so the EQ follows the target less closely."],
  },
  {
    id: "make-eq", title: "Make, save or download EQ settings", href: tuning, targets: [".pt-finalize-button", ".pt-sound-bar"],
    terms: "download eq; export eq to device; how do i get this eq onto my device; make my eq; generate eq; save eq preset; equalizer apo peace; export easyeffects; qudelix 5k; make eq button unavailable; no eq results; peq txt export; sample rate; 44.1 khz eq; 48 khz eq; 96 khz eq; which sample rate should i pick",
    steps: ["The quickest way is Quick AutoEQ in the EQ tab: choose your headphones and a sound, select Generate AutoEQ, pick your app or device under Format, then download the file. Keeping a copy in My Collection is optional. To adjust the sound first, open Save & Export in Advanced Tuning and select Generate My EQ. Then choose an EQ from the list, including the one you’re hearing now, and save or download it for a compatible app.", "For Peace or Equalizer APO, download the Equalizer APO TXT, which includes the preamp. EasyEffects can also import that file. For YYEQ 5K, save the EQ and refresh Sync in the app. On Android, YYEQ PhoneEQ opens it straight from the browser.", "Choose a sample rate to match the rate your EQ app or device runs at: 44.1, 48 or 96 kHz. Keep 48 kHz if you’re not sure. A higher rate doesn’t make the EQ sound better."],
  },
  {
    id: "headphone-sides", title: "Swap left and right or invert polarity", href: tuning, targets: [".headphone-sides", ".pt-sound-bar"],
    terms: "swap left and right; channel swap; swap channels; headphones on backwards; worn the other way around; cable over the other ear; reverse stereo; polarity; invert left; invert right; invert both; invert phase; out of phase; wired backwards; weak bass one side reversed; headphone sides",
    steps: ["Open Headphone Sides in a player, or in Settings. Swap Left and Right is for headphones worn the other way around: the music changes sides, and the left/right EQ stays with its earpiece.", "Polarity inverts the left side, the right side or both. Use it for an earpiece that is wired backwards. Original leaves the sound as it is.", "The choice applies to every player with an EQ and stays in this browser. Equalizer APO files include both. PhoneEQ files include the swap only, and other formats include neither, so set it on your device."],
  },
  {
    id: "tuning-channels", title: "Use and export channel matching in Tuning", href: tuning, targets: ["#tuning-channel-match", ".pt-sound-bar"],
    terms: "download channel match; download stereo impulse; left right in tuning; channel match in tuning; download 48khz wav; left and right match export; show channel match graph; match two separate response files for left and right ears",
    steps: ["Choose a headphone measurement with Left and Right responses or a saved two-channel match preset. Use Channel match in Listening options to turn the correction on or off.", "In Save & Export, choose a format and set What to include to Channel Match only for editable left and right filters, or to Main EQ + Channel Match for both. Open Channel Match below for a stereo WAV for a convolver."],
  },
  {
    id: "curve-export", title: "Download the original or adjusted target curve", href: tuning, targets: [".pt-export-downloads", ".pt-sound-bar"],
    terms: "download target; export preference target; download original target; target csv txt; save target curve file; download adjusted curve; export frequency spl; target file download; actual points of the curve in spreadsheet; get the adjusted curve as a table",
    steps: ["In Target mode, open Save & Export and use Download original target for the starting curve or Download preference target for the adjusted curve. Choose CSV or TXT from its menu.", "For EQ filters you can load into a compatible player or device, use Generate My EQ with a headphone measurement."],
  },
  {
    id: "saved-measurements", title: "See saved headphone measurements", href: "/shootout?tab=measurements", targets: ["#saved-measurements", ".alpha-collection-heading h1"],
    terms: "show my measurements; see saved measurements; where can i find my measurements; view personal headphones; what headphone did i save; my headphone collection",
    steps: ["My Collection → Headphones lists your saved headphone measurements. Choose one to use it, or open its editor to review or change it.", "For contributed measurement records, check Your submitted data in My Data."],
  },
  {
    id: "saved-eqs", title: "Find and use saved EQs", href: "/shootout?tab=eqs", targets: [".saved-eq-collection", ".alpha-collection-heading h1"],
    terms: "where is my saved eq; view saved eqs; show my presets; import preset; my collection eqs; manage saved eqs; get stored eq; saved eq missing",
    steps: ["Go to My Collection → Saved EQs and choose Upload your EQ (.txt). Use an Equalizer APO / Peace parametric TXT with Preamp and Filter settings. No target or headphone measurement is needed.", "Choose Saved EQ in Tuning or Music Library to play the saved filters. You can also upload directly beside that selector.", "If it was saved on another device, check that you are using the original browser or that private Sync was enabled and both devices were approved."],
  },
  {
    id: "sharing", title: "See or change data and sharing choices", href: data, targets: ["#data-sharing", "a[href='/participation?review=1&return_to=/my-data']"],
    terms: "turn off research sharing; consent settings; privacy permissions; review data choices; opt out; stop sharing personal choices; disable activity tracking; stop activity monitoring; music metadata sharing; what data is collected; stop collecting information about my usage; is it private; view sharing settings; stop consenting",
    steps: ["In My Data, see your saved choices under Data Choices. Use Review data choices to change comparison participation, optional monitoring, music details, Personal Test Results or private Sync.", "You can turn off optional Personal Test Results and keep listening. Turning off comparison sharing keeps every listening tool available. New results are no longer shared for research; private Sync, if it is on, still keeps a copy on the server. To remove past submissions, use Your submitted data."],
  },
  {
    id: "personal-privacy", title: "Where do Personal Tournament choices go?", href: data, targets: ["#data-sharing", "a[href='/participation?review=1&return_to=/my-data']"],
    terms: "does personal tournament count for rankings; are my personal votes shared; do personal results go public; is my tournament private; does my song upload to research; can people see what I chose in my private bracket; what is community preferences; share personal tournament choices",
    steps: ["Personal Tournament saves progress in your browser. Optional Personal Test Results covers future eligible choices for private research and reviewed Community group results. Personal choices are separate from the blind test rankings.", "Review the saved Personal Test Results choice in My Data. Local audio bytes are not sent through Personal Test Results."],
  },
  {
    id: "submissions", title: "Find or delete a submitted record", href: data, targets: ["#data-submissions input", "#data-submissions", "a[href='#data-submissions']"],
    terms: "find research submissions; see uploaded data; delete a vote; erase a submission; see what i submitted; uploaded measurements; remove research data; delete individual record; server entry; find a choice I sent in yesterday; find submission id; see submitted comparisons",
    steps: ["Under Your submitted data, use Find a submission and check the title, date and record type. Choose Delete submission… next to the record you want to remove and review the confirmation.", "Removing a comparison submission can also remove its linked owned records. Deleting a browser copy is a separate action."],
  },
  {
    id: "clear-browser", title: "Clear or remove saved data in this browser", href: data, targets: ["#data-browser > .data-danger", "#data-browser"],
    terms: "clear this browser; clear saved data; remove browser copy; reset local data; delete local history; remove browser results; wipe this device; clean slate on this laptop only; clear cache progress",
    steps: ["Under This Browser’s My Results, choose the action for a single saved result, or Clear saved data in this browser… to clear local settings, measurements and progress. Review which copies the confirmation affects.", "Clearing this browser pauses its automatic Sync and keeps the existing account copy. Removing an individual synced result can also remove that saved result on approved devices. Research submissions are managed separately."],
  },
  {
    id: "delete-all", title: "Delete all linked data and sign out", href: data, targets: ["#data-submissions > .data-danger", "#data-submissions", "a[href='#data-submissions']"],
    terms: "delete all my data; erase everything; delete account; right to erasure; delete linked data and sign out; wipe server records; close my account and remove everything attached; forget me",
    steps: ["Under Your submitted data, find Delete linked data and sign out… and read the confirmation. This removes linked contributions and saved browser data, and ends access for that sign-in.", "If records are missing, review the older-records section before proceeding. Some older records may need individual ownership review."],
  },
  {
    id: "browser-id", title: "Find the ID for this browser", href: data, targets: ["#data-browser-id"],
    terms: "where is my browser id; find browser id; copy browser identifier; identify my previous submission; older vote ownership; identifier from the same browser I voted with; browser verification; find legacy submissions; my old votes missing",
    steps: ["Open Browser ID in My Data from the browser you used to submit. The site shows whether an ID is available and offers a copy button when it finds one.", "For help with older submissions, contact the site owner privately. The helper never reads or displays the ID or verification codes."],
  },
  {
    id: "retention", title: "What deletion and sharing changes affect", href: data, targets: ["#data-retention", "#data-submissions"],
    terms: "how long do you keep data; retention; withdrawal; does turning off sharing delete old data; what happens to old submissions; old records not linked; earlier browser ownership; what happens if i opt out; does opting out remove choices I submitted",
    steps: ["Review Deletion & Retention in My Data. Changing permissions and deleting past records are separate controls. Older submissions without verified ownership may need help from the site owner.", "Use Your submitted data for linked submissions and This browser’s My results for local copies. Check the confirmation for the scope of each removal."],
  },
  {
    id: "activity", title: "See recorded activity", href: data, targets: ["#data-activity > details > summary", "#data-sharing"],
    terms: "where are my activity records; see tracking history; who can see activity; monitoring history; view recorded activity; activity logs",
    steps: ["Open Show activity records under Your recorded activity. Participant activity has a 30-day window.", "Use Review data choices to check or change identifiable activity monitoring."],
  },
  {
    id: "nickname", title: "Change your listener nickname", href: data, targets: ["#data-account-tools > summary"],
    terms: "change nickname; change display name; set listener handle; edit account nickname; rename me",
    steps: ["Open Nickname & account tools in My Data. Edit your listener nickname and save it there when the signed-in account offers that control."],
  },
  {
    id: "sync", title: "Find your saved data on another device", href: "/account-sync",
    terms: "sync across devices; connect another browser; move progress to different phone; keep progress on my new phone; switch computer; active approved devices; pause sync; does sync upload songs; copy results; device approval; data on other browser; data not syncing; sync conflict",
    steps: ["Review private Account Sync in My Data and open Sync settings & devices to see the options for your account. Review any differences before selecting a copy. A one-time browser transfer is also available under Connect a browser in My Data.", "Music files still need to be selected on each device. If a result is missing, check the original browser and whether the setting and both devices were approved."],
  },
  {
    id: "collection", title: "See saved results, dates and measurements", href: "/shootout?tab=profile", targets: [".alpha-collection-heading h1"],
    terms: "my collection; find my results; how can i see my saved trials; view dated trials; show old trials; see old trials; see past trials; review history; see all dates; view headphone measurements; filter my history; where did my results go; show past results; personal tournament history",
    steps: ["Open My Collection → My results. Filter dated trials by headphone measurement. Personal Tournament history is in its own view, and the ranking summarizes all dates.", "For submitted research records and browser deletion controls, use My Data."],
  },
  {
    id: "library-loudness", title: "Match loudness between recordings", href: "/music-library", targets: [".library-loudness input"],
    terms: "normalize library songs; normalization; normalisation; loudness normalization; loudness; match music volumes; loud listening pool songs; library volume differences; even out different recordings; match volume across tracks",
    steps: ["Yes. In the Listening Pool, turn on Match recording loudness. Songs then play at about the same level, as far as their peaks allow. With it off, each song plays as loud as it can without clipping."],
  },
  {
    id: "open-loudness", title: "Set track normalization in Open Comparison", href: "/shootout?mode=open", targets: ["#listen-settings select[aria-label='Track loudness target']"],
    terms: "normalization in open comparison; open comparison loudness; normalization; normalisation; loudness normalization; normalize open comparison track; adjust lufs in open; how do i make the volumes even",
    steps: ["In Open Comparison, use Loudness under Settings. It starts at Loudest, which plays every song as loud as it can without clipping. You can also choose −14, −16 or −18 LUFS, or Off.", "Blind tests always use Loudest. Advanced Tuning has a separate option to match levels between EQ versions."],
  },
  {
    id: "research-loudness", title: "Understand locked loudness in blind tests", href: "/shootout?mode=blind", targets: ["#listen-settings"],
    terms: "normalization in blind tests; blind test loudness; normalization in blind research; blind research loudness; normalization; normalisation; loudness normalization; loudness locked; why cant i change lufs; fixed loudness; volume adjustment stuck at one number; ranked loudness settings",
    steps: ["Blind tests make both sides equally loud, then play them as loud as the song allows without clipping. A Ranked Blind Shootout matches the passage you hear, and a Rapid Shootout matches the whole song. It is fixed so that every comparison works the same way. Your volume control sets how loud you hear it.", "To choose a different level, use Open Comparison or Personal Tournament."],
  },
  {
    id: "blind-eq-loudness", title: "Match levels in A/B EQs", href: "/eq-compare", targets: ["#eq-match-levels"],
    terms: "loudness normalization; normalization; normalisation; match eq playback levels; loudness; one eq louder; fair comparison if one preset comes in hotter; test eq at same level; volume match blind eq",
    steps: ["In A/B EQs, use Loudness under Settings. It starts at Loudest, which makes both sides equally loud and plays them as loud as the song allows. Choose −14, −16 or −18 LUFS for a fixed, quieter level, or Off to keep the presets’ relative levels. It is locked during a blind session."],
  },
  {
    id: "sign-in", title: "Get help with listening access", href: "/listen", targets: ["#welcome-modes-title"],
    terms: "cant sign in; invitation expired; where do i sign in; listening access denied; cant access the music; participation required; why cant i enter; log in; need invitation; help with access",
    steps: ["Open Compare, choose your mode and follow the access prompt if one appears. When invitations are enabled, use the official sign-in form with the invitation issued by the site owner. If it expired, contact the owner privately.", "We ask once whether to share your results. Both answers let you listen, and you can change yours in My Data. The help panel only explains where to go."],
  },
  {
    id: "rankings", title: "See research rankings and what counts", href: "/shootout?tab=rankings", targets: [".rankings-views"],
    terms: "where can i see global rankings; best target rankings; public leaderboard; what votes count; blind test results; blind research results; standard cohort; rankings missing; read rank table; target leaderboard; see ranks",
    steps: ["Open Rankings in the Shootout. Check the cohort and headphone category to see what is counted. Blind test rankings and your personal ranking answer different questions."],
  },
  {
    id: "library", title: "Find music in the Listening Pool", href: "/music-library", targets: [".jb-picker"],
    terms: "where can i find songs; what music is here; listening pool; music library; find track artist; music not loading; licensed music; original or remastered; song versions",
    steps: ["Open the Listening Pool to browse and filter tracks and recording versions. You can listen with a saved EQ. Some tracks require listening access."],
  },
  {
    id: "glossary", title: "Look up EQ and listening terms", href: "/glossary",
    terms: "glossary; definitions; what does parametric mean; what is a target curve; what is lufs; what is frequency response; what is a measurement; what do these terms mean; what is a preamp; how does eq fitting work",
    steps: ["Open Glossary & Guides for terms such as target curves, measurements, EQ filters, LUFS and preamp. It also links to the guide and benchmark for EQ fitting."],
  },
];
