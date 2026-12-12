/** Status describes confirmed collection, never promises an unimplemented public score. */
export type PersonalSharingState = {
  enabled:boolean;
  token:string|null;
  state?:"checking"|"ready"|"unavailable";
  testOnly?:boolean;
  ownerProfile?:boolean;
};
export function personalContributionStatus(sharing:PersonalSharingState, options:{testOnly?:boolean|null;practice?:boolean;sample?:boolean}={}) {
  if(options.sample)return {kind:"sample",text:"Simulated results · your saved tournament is unchanged."} as const;
  if(options.testOnly||sharing.testOnly)return {kind:"test",text:"Private Test Mode · test choices stay on this device and do not contribute to research or community rankings."} as const;
  if(options.practice)return {kind:"practice",text:"Practice · choices are not saved or contributed."} as const;
  if(sharing.state==="unavailable")return {kind:"unavailable",text:"Private research sharing could not be verified. This option will not send choices until its setting is checked. Community Preferences has a separate setting."} as const;
  if(sharing.state!=="ready")return {kind:"checking",text:"Checking private research sharing…"} as const;
  if(sharing.enabled&&!sharing.token)return {kind:"unavailable",text:"Private research sharing could not be verified. This option will not send choices until its setting is checked. Community Preferences has a separate setting."} as const;
  if(sharing.enabled&&sharing.token)return {kind:"on",text:"Private research sharing is on · future choices contribute to admin-only project research. Your personal progress is also saved in this browser."} as const;
  return {kind:"off",text:sharing.ownerProfile?"Private research sharing is off · local progress and the private account journal remain available. Community Preferences has a separate setting.":"Private research sharing is off · local progress remains saved. Community Preferences, Sync and export have separate controls."} as const;
}

/** One destination's permission as the Setup summary names it. */
export type SharingPermissionLabel = "checking"|"unavailable"|"on"|"off";
function permissionLabel(choice:PersonalSharingState):SharingPermissionLabel {
  if(choice.state==="unavailable")return "unavailable";
  if(choice.state!=="ready")return "checking";
  if(choice.enabled&&!choice.token)return "unavailable";
  return choice.enabled?"on":"off";
}
const permissionWord:Record<SharingPermissionLabel,string>={checking:"checking…",unavailable:"unavailable",on:"on",off:"off"};

/**
 * The Setup summary built from the two actual permissions. Private research and Community are named
 * whenever their states differ; practice, private test and sample runs say so instead, because nothing
 * from them is sent whatever the permissions say.
 */
export function personalSharingSummary(research:PersonalSharingState, community:PersonalSharingState, options:{testOnly?:boolean|null;practice?:boolean;sample?:boolean}={}) {
  const testOnly=!!(options.testOnly||research.testOnly||community.testOnly);
  if(options.sample)return {kind:"sample",parts:["Sample results"],text:"Simulated results · nothing is saved or sent."} as const;
  if(testOnly)return {kind:"test",parts:["Private test"],text:"Private test · choices stay on this device and are not sent to Private research or Community."} as const;
  if(options.practice)return {kind:"practice",parts:["Practice"],text:"Practice · the next choice is not saved or sent."} as const;
  const r=permissionLabel(research),c=permissionLabel(community);
  const parts=r===c?[`Private research and Community ${permissionWord[r]}`]:[`Private research ${permissionWord[r]}`,`Community ${permissionWord[c]}`];
  const kind=r==="checking"||c==="checking"?"checking":r==="on"&&c==="on"?"both":r==="on"&&c!=="on"?"research":c==="on"?"community":r==="unavailable"||c==="unavailable"?"unavailable":"off";
  const sent=[r==="on"&&"Private research",c==="on"&&"Community"].filter(Boolean) as string[];
  const text=kind==="checking"?"Checking your saved sharing choices…"
    :sent.length?`New choices are saved on this device and sent to ${sent.join(" and ")}.${r==="unavailable"||c==="unavailable"?` ${r==="unavailable"?"Private research":"Community"} could not be checked, so nothing is sent there until it is.`:""}`
    :r==="unavailable"||c==="unavailable"?"Your sharing choices could not be checked. Nothing is sent until they are. Choices are still saved on this device."
    :"Choices are saved on this device only. Sync and export are separate.";
  return {kind,parts,text,research:r,community:c} as const;
}

/** Where a saved Personal choice was sent, and how each request ended. Only eligible destinations appear. */
export type SubmissionDestination = "research"|"community";
export type SubmissionResult = {state:"pending"}|{state:"saved"}|{state:"failed";reason:string};
export type SubmissionOutcome = {choice:number;results:Partial<Record<SubmissionDestination,SubmissionResult>>};
const destinationName:Record<SubmissionDestination,string>={research:"Private research",community:"Community"};

/** Records one destination's result, but only for the choice the outcome still describes. */
export function settleSubmission(outcome:SubmissionOutcome|null, choice:number, destination:SubmissionDestination, result:SubmissionResult):SubmissionOutcome|null {
  if(!outcome||outcome.choice!==choice||!outcome.results[destination])return outcome;
  return {...outcome,results:{...outcome.results,[destination]:result}};
}

/** Text for the current choice's outcome: local save first, then each destination by name. */
export function submissionOutcomeText(outcome:SubmissionOutcome|null) {
  if(!outcome)return "";
  const rows=(Object.keys(outcome.results) as SubmissionDestination[]).map(key=>[key,outcome.results[key]!] as const);
  if(!rows.length)return "";
  if(rows.every(([,row])=>row.state==="pending"))return `Choice saved on this device. Sending to ${rows.map(([key])=>destinationName[key]).join(" and ")}…`;
  const failed=rows.some(([,row])=>row.state==="failed");
  const detail=rows.map(([key,row])=>`${destinationName[key]}: ${row.state==="pending"?"sending…":row.state==="saved"?"saved":`not saved (${row.reason})`}`).join(" · ");
  return `Choice saved on this device. ${detail}.${failed?" No automatic retry.":""}`;
}

export type SubmissionTarget = {destination:SubmissionDestination;endpoint:string;token:string;noticeVersion:string};
/** The destinations a new Personal choice may go to: each needs its own confirmed permission, and test accounts send nothing. */
export function personalSubmissionTargets(research:PersonalSharingState, community:PersonalSharingState, versions:{research:string;community:string}):SubmissionTarget[] {
  if(research.testOnly||community.testOnly)return [];
  const targets:SubmissionTarget[]=[];
  if(research.state==="ready"&&research.enabled&&research.token)targets.push({destination:"research",endpoint:"/api/personal-research",token:research.token,noticeVersion:versions.research});
  if(community.state==="ready"&&community.enabled&&community.token)targets.push({destination:"community",endpoint:"/api/community-preferences/personal",token:community.token,noticeVersion:versions.community});
  return targets;
}

/**
 * Sends one saved choice once to each target and reports each result through `update`, tagged with
 * `choice`. `settleSubmission` ignores results for any choice other than the current one.
 */
export function sendPersonalSubmissions(choice:number, targets:SubmissionTarget[], payload:Record<string,unknown>, send:typeof fetch, update:(change:(current:SubmissionOutcome|null)=>SubmissionOutcome|null)=>void, id:()=>string) {
  update(()=>targets.length?{choice,results:Object.fromEntries(targets.map(target=>[target.destination,{state:"pending"}]))}:null);
  return Promise.all(targets.map(target=>Promise.resolve()
    .then(()=>send(target.endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:id(),consentToken:target.token,noticeVersion:target.noticeVersion,...payload})}))
    .then(async response=>{const body=await response.json().catch(()=>({})) as {error?:string};if(!response.ok)throw Error(body.error||"the server did not accept it");update(current=>settleSubmission(current,choice,target.destination,{state:"saved"}));})
    .catch(cause=>update(current=>settleSubmission(current,choice,target.destination,{state:"failed",reason:cause instanceof Error?cause.message:"the request failed"})))));
}
