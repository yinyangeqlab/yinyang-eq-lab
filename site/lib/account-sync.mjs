import {PREF_KEY,capturePreferences,applyPreferences,PREFERENCE_STORAGE_KEYS} from './account-preferences.mjs';
import {SYNC_KEYS,validateSyncPayload} from './browser-sync.mjs';
export const ACCOUNT_SYNC_KEYS=SYNC_KEYS.filter(key=>!['target-lab-voter','target-lab-active-measurement'].includes(key));
export const ACCOUNT_ARRAY_KEYS=['target-lab-trials','target-lab-measurements','target-lab-private-targets','target-lab-library-eqs-v1','target-lab-browser-reviews','target-lab-personal-shootouts-v1'];
const voter='00000000-0000-4000-8000-000000000000';
// Saved JSON only: audio buffers, embedded files and browser handles cannot enter sync.
export function assertSavedDataOnly(value){
 const pending=[value];while(pending.length){const item=pending.pop();if(typeof item==='string'&&/^(?:data:[^,]*,|blob:https?:\/\/)/i.test(item))throw Error('Embedded files and browser file handles cannot be synced. Select music locally on each browser.');if(item&&typeof item==='object'){for(const [key,child]of Object.entries(item)){if(/^(?:audio(?:bytes|buffer|data)|music(?:bytes|buffer|data|file)|filehandles?|dataurl|objecturl)$/i.test(key))throw Error('Music/audio files and browser handles cannot be synced.');pending.push(child);}}}
}
export function validateAccountValues(values){
 if(!values||typeof values!=='object'||Array.isArray(values)||Object.keys(values).some(key=>!ACCOUNT_SYNC_KEYS.includes(key)))throw Error('Unsupported account sync data.');
 const valid=validateSyncPayload({version:1,values:{...values,'target-lab-voter':voter}},true).values;
 for(const value of Object.values(valid))if(value!==voter)assertSavedDataOnly(JSON.parse(value));delete valid['target-lab-voter'];return valid;
}
// Admin tests and submissions of an earlier account never leave the browser that holds them.
const staysHere=row=>!!(row?.adminTestOnly||row?.otherAccount);
export function captureAccountValues(storage){
 const values={};for(const key of ACCOUNT_SYNC_KEYS){let value=storage.getItem(key);if(value!==null){try{const rows=JSON.parse(value);if(Array.isArray(rows))value=JSON.stringify(rows.filter(row=>!staysHere(row)));}catch{}values[key]=value;}}
 const preferences=capturePreferences(storage);if(Object.keys(preferences).length)values[PREF_KEY]=JSON.stringify(preferences);else delete values[PREF_KEY];
 return validateAccountValues(values);
}
// Three-way merge, including deletion. Collections merge by stable item ID.
// An ambiguous collection or simultaneous edits to one item is a visible conflict.
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// Rows by their stable ID. Null for a list whose rows have none, or share one.
function rowIndex(rows){const map=new Map();for(const row of rows){const id=row&&typeof row==='object'?(row.id??row.context):typeof row==='string'?row:null;if(id===null||id===undefined||map.has(String(id)))return null;map.set(String(id),row);}return map;}
const rowIds=([base,local,remote])=>new Set([...remote.keys(),...local.keys(),...base.keys()]);
function mergeValue(base,local,remote){
 if(equal(local,base))return {value:remote};if(equal(remote,base)||equal(local,remote))return {value:local};
 if([base,local,remote].every(value=>Array.isArray(value))){
  const maps=[base,local,remote].map(rowIndex);if(maps.every(Boolean)){const merged=[];for(const id of rowIds(maps)){const result=mergeValue(...maps.map(map=>map.get(id)));if(result.conflict)return result;if(result.value!==undefined)merged.push(result.value);}return {value:merged};}
 }
 if([base,local,remote].every(value=>value&&typeof value==='object'&&!Array.isArray(value))){const merged=Object.create(null);for(const key of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){const result=mergeValue(base[key],local[key],remote[key]);if(result.conflict)return result;if(result.value!==undefined)merged[key]=result.value;}return {value:merged};}
 return {conflict:true};
}
// Absent collection means an empty collection only when all present values are arrays.
function parsedCopies(...raw){
 const parsed=raw.map(value=>{if(value===undefined)return undefined;try{return JSON.parse(value);}catch{return value;}});
 return parsed.some(Array.isArray)&&parsed.every(value=>value===undefined||Array.isArray(value))?parsed.map(value=>value??[]):parsed;
}
// The reserved profile has one name. Recreating it changes its subject and account key.
// Its old baseline identifies deleted rows even before the first new upload.
// A different listener's account must never inherit that deletion history.
// `deletion`: a submission was deleted since the last sync here.
export function syncBaseline(previous,account){
 if(!previous)return {base:null,reset:false};
 const replaced=previous.accountKey&&previous.accountKey!==account.accountKey;
 if(replaced){
  return previous.protectedAccount&&account.protectedAccount&&account.accountKey
   ?{base:previous,reset:true}:{base:null,reset:false};
 }
 if(!account.initialized||(!previous.accountKey&&!account.protectedAccount))return {base:null,reset:false};
 // Every change raises the revision, a deletion too. A lower one means that the server was restored from an earlier backup:
 // what the account lacks was lost there and not deleted.
 if(previous.revision>account.revision)return {base:null,reset:false};
 // A new epoch alone means that one submission was deleted. "Delete all" removes this account, so its next copy has another key.
 const deletion=previous.epoch!==account.epoch;
 return {base:previous,reset:deletion&&!Object.keys(account.values).length,deletion};
}

/** `values` for this browser and `account` for the account. They differ only in the conflicting sections, which both keep. */
export function mergeAccountValues(base,local,remote){
 const values={},account={},conflicts=[];for(const key of ACCOUNT_SYNC_KEYS){
  const result=mergeValue(...parsedCopies(base[key],local[key],remote[key]));
  if(result.conflict){conflicts.push(key);if(local[key]!==undefined)values[key]=local[key];if(remote[key]!==undefined)account[key]=remote[key];}
  else if(result.value!==undefined)values[key]=account[key]=typeof result.value==='string'&&key==='target-lab-show-curves'?result.value:JSON.stringify(result.value);
 }
 return {values:validateAccountValues(values),account:validateAccountValues(account),conflicts};
}
/** What a sync with conflicts settled: the conflicting sections keep their last common copy. Without a revision the next check reads the account again. */
export function settledBase(saved,base,conflicts){
 const values={...saved.values};
 for(const key of conflicts){if(base[key]===undefined)delete values[key];else values[key]=base[key];}
 return {...saved,revision:-1,values};
}
/**
 * What a listener can choose for one section whose copies differ, and the section each choice leaves behind.
 * `merged`: nothing was changed on both sides, so both copies fit together and there is one answer.
 * `rows`: the rows that were changed on both sides. A choice settles these; every other row is merged.
 * Neither: only one copy exists, or the section is not a list with row IDs. The chosen copy is kept whole.
 */
export function sectionChoices(base,local,remote){
 if(local===undefined||remote===undefined)return {account:remote,browser:local};
 const copies=parsedCopies(base,local,remote),result=mergeValue(...copies);
 if(!result.conflict)return {merged:JSON.stringify(result.value)};
 const maps=copies.every(Array.isArray)?copies.map(rowIndex):[null];
 if(!maps.every(Boolean))return {account:remote,browser:local};
 const rows=[],account=[],browser=[];
 for(const id of rowIds(maps)){
  const [before,mine,theirs]=maps.map(map=>map.get(id)),row=mergeValue(before,mine,theirs);
  if(row.conflict)rows.push({account:theirs,browser:mine});
  for(const [list,value]of [[account,row.conflict?theirs:row.value],[browser,row.conflict?mine:row.value]])if(value!==undefined)list.push(value);
 }
 return {rows,account:JSON.stringify(account),browser:JSON.stringify(browser)};
}
/** The entries of a section that are gone or, without a row ID, different in the section that replaces it. */
export function removedEntries(from,next){
 if(from===undefined||from===next)return [];
 const [before,after]=[from,next].map(value=>value===undefined?undefined:JSON.parse(value));
 if(Array.isArray(before)){
  const rows=Array.isArray(after)?after:[],maps=[before,rows].map(rowIndex);
  if(maps.every(Boolean))return [...maps[0]].filter(([id])=>!maps[1].has(id)).map(([,row])=>row);
  const kept=new Set(rows.map(row=>JSON.stringify(row)));return before.filter(row=>!kept.has(JSON.stringify(row)));
 }
 if(before&&typeof before==='object')return Object.entries(before).filter(([key,value])=>!equal(value,after?.[key])).map(([key,value])=>({entry:key,value}));
 return [{entry:'',value:before}];
}
// A submission deleted in My Data must not come back from a browser that still holds it. Only the server knows which records
// it still has: unsentRecordIds says which ones to ask about, dropErasedRows takes the others out before the merge.
const TRIALS='target-lab-trials',REVIEWS='target-lab-browser-reviews';
const LINKS={'target-lab-measurements':'researchContributionId','target-lab-private-targets':'submissionId'};
const rowsOf=value=>JSON.parse(value??'[]');
const rowKey=row=>String(row&&typeof row==='object'?row.id??row.recordId??row.context??JSON.stringify(row):row);
/** The server confirmed that it has this result. One that is only `sent` may never have arrived. */
const confirmed=row=>row.recorded===true||row.researchRecorded===true;
/** Records on the server behind a saved row. Empty for a row that was only ever saved in a browser. */
function recordIds(key,row){
 if(!row||typeof row!=='object')return [];
 const ids=LINKS[key]?[row[LINKS[key]]]:key!=='target-lab-trials'?[]
  :row.recorded===true?[row.serverTrialId||row.id,row.id]:row.researchRecorded===true||row.sent===true?[row.id]:[];
 return ids.filter(id=>typeof id==='string'&&id);
}
/** Records behind the rows in this browser that the account copy does not name. */
export function unsentRecordIds(local,remote){
 const ids=new Set();
 for(const key of ACCOUNT_ARRAY_KEYS){
  if(local[key]===remote[key])continue;
  const sent=new Set(rowsOf(remote[key]).flatMap(row=>recordIds(key,row)));
  for(const row of rowsOf(local[key]))for(const id of recordIds(key,row))if(!sent.has(id))ids.add(id);
 }
 return [...ids];
}
/** A row whose submission is gone from the server is private again. */
function privateCopy(key,row){
 const copy={...row};
 if(LINKS[key])delete copy[LINKS[key]];
 else {delete copy.sent;Object.assign(copy,{recorded:false,researchRecorded:false});}
 return key==='target-lab-private-targets'?{...copy,status:'local',visibility:'private'}:copy;
}
/**
 * The three copies, ready to merge, once the submissions that are gone from the server (`erased`) are known.
 * A row that was synced before and that the account no longer has was deleted by the listener, so it leaves, a result together
 * with its review. For any other result nobody knows why its record is gone: it may be deleted, or lost in a restore. It is
 * taken out of the merge and named in `missing`, and the listener decides (parkMissingRows). A result whose arrival was never
 * confirmed is only `missing` if something was deleted since the last sync (`deletion`). Otherwise it never arrived.
 * A measurement or target stays as a private copy, and so does a result that the account copy still names.
 * After "delete all" (`reset`) everything that was synced before leaves, even if it was edited here since.
 */
export function dropErasedRows({base,local,remote,erased,reset=false,deletion=false}){
 const next={...local},gone=new Set(),missing=new Set();
 const erasedRow=(key,row)=>{const records=recordIds(key,row);return records.length>0&&records.every(record=>erased.has(record));};
 for(const key of ACCOUNT_ARRAY_KEYS){
  if(local[key]===undefined)continue;
  const synced=new Set(rowsOf(base[key]).map(rowKey)),kept=new Set(rowsOf(remote[key]).map(rowKey)),rest=[];
  let changed=false;
  for(const row of rowsOf(local[key])){
   const id=rowKey(row),removed=synced.has(id)&&!kept.has(id),deleted=erasedRow(key,row);
   if(gone.has(row?.recordId)||removed&&(deleted||reset)){gone.add(id);changed=true;}
   else if(missing.has(row?.recordId)||deleted&&!LINKS[key]&&!kept.has(id)&&(confirmed(row)||deletion)){missing.add(id);changed=true;}
   else if(deleted&&(LINKS[key]||confirmed(row))){rest.push(privateCopy(key,row));changed=true;}
   else rest.push(row);
  }
  if(changed){if(rest.length||remote[key]!==undefined)next[key]=JSON.stringify(rest);else delete next[key];}
 }
 if(reset)for(const key of Object.keys(base))if(!ACCOUNT_ARRAY_KEYS.includes(key))delete next[key];
 const account={...remote};
 for(const key of [...Object.keys(LINKS),TRIALS])if(remote[key]!==undefined)
  account[key]=JSON.stringify(rowsOf(remote[key]).map(row=>erasedRow(key,row)&&(LINKS[key]||confirmed(row))?privateCopy(key,row):row));
 return {base:reset?{}:base,local:next,remote:account,...missing.size&&{missing}};
}
const storedRows=(storage,key)=>{try{const rows=JSON.parse(storage.getItem(key)||'[]');return Array.isArray(rows)?rows:[];}catch{return [];}};
// Results that wait for the listener's answer, with their reviews, have a place of their own. A tab that was opened before
// update287 uploads everything it finds in the ordinary lists, so a mark in those lists would not hold it back.
// `decided` names the ones that are answered or confirmed already. They only have to move back to the ordinary lists.
const WAITING='yinyang-sync-waiting-v1';
function waitingRows(storage){
 let saved=null;try{saved=JSON.parse(storage.getItem(WAITING)||'null');}catch{/* Unreadable: nothing can be asked about. */}
 return {trials:Array.isArray(saved?.trials)?saved.trials:[],reviews:Array.isArray(saved?.reviews)?saved.reviews:[],decided:Array.isArray(saved?.decided)?saved.decided:[]};
}
function waitingText({trials,reviews,decided}){
 const open=decided.filter(id=>trials.some(row=>row?.id===id));
 return trials.length||reviews.length?JSON.stringify({trials,reviews,...open.length&&{decided:open}}):null;
}
const NO_SPACE='This browser is out of saved-data space. Existing browser data and the account copy are retained. Free browser storage or use a browser with more space, then retry.';
// A move between these lists takes several writes, and the browser can close after each of them. So the copy is written first and
// the original leaves last. If the copy does not fit, nothing has left yet. Making room first would lose the only copy.
function put(storage,key,value){
 if(storage.getItem(key)===value)return false;
 if(value===null)storage.removeItem(key);
 else try{storage.setItem(key,value);}
 catch(error){throw error?.name==='QuotaExceededError'?Object.assign(Error(NO_SPACE),{name:error.name,noSpace:true}):error;}
 return true;
}
/** A move needs room for a second copy of its rows. If all of them do not fit at once, smaller groups follow each other. */
function inParts(ids,move){
 try{return move(new Set(ids));}
 catch(error){
  if(ids.length<2||!error?.noSpace)throw error;
  const half=ids.length>>1,first=inParts(ids.slice(0,half),move);return inParts(ids.slice(half),move)||first;
 }
}
// A listed copy of a waiting result answers the question if another browser kept it or the server confirmed it. One that was only
// sent answers nothing: it was being set aside when the browser closed, or another tab wrote it back.
const undecided=row=>row?.sent===true&&!confirmed(row);
const rowsById=rows=>new Map(rows.map(row=>[row?.id,row]));
const added=(rows,more)=>{const known=new Set(rows.map(row=>JSON.stringify(row)));return [...rows,...more.filter(row=>!known.has(JSON.stringify(row)))];};
/** Move listed results to the waiting ones, with their reviews. */
function setAside(storage,ids){
 const waiting=waitingRows(storage),trials=storedRows(storage,TRIALS),reviews=storedRows(storage,REVIEWS);
 const next=[...waiting.trials.filter(row=>!ids.has(row?.id)),...waiting.trials.filter(row=>ids.has(row?.id)&&!trials.some(item=>item?.id===row.id)),...trials.filter(row=>ids.has(row?.id))];
 const all=new Set(next.map(row=>row?.id)),apart=row=>all.has(row?.recordId);
 let changed=put(storage,WAITING,waitingText({...waiting,trials:next,reviews:added(waiting.reviews,reviews.filter(apart))}));
 if(trials.some(row=>ids.has(row?.id)))changed=put(storage,TRIALS,JSON.stringify(trials.filter(row=>!ids.has(row?.id))))||changed;
 if(reviews.some(apart))changed=put(storage,REVIEWS,JSON.stringify(reviews.filter(row=>!apart(row))))||changed;
 return changed;
}
/** Move waiting results back to the list, with their reviews. */
function bringBack(storage,ids){
 const waiting=waitingRows(storage),answered=rowsById(waiting.trials.filter(row=>waiting.decided.includes(row?.id))),trials=rowsOf(storage.getItem(TRIALS)),listed=rowsById(trials);
 const back=waiting.trials.filter(row=>ids.has(row?.id)),rest=waiting.trials.filter(row=>!ids.has(row?.id)),left=rowsById(rest);
 const notes=waiting.reviews.filter(row=>!left.has(row?.recordId)),before=storage.getItem(REVIEWS);
 if(notes.length)put(storage,REVIEWS,JSON.stringify(added(rowsOf(before),notes)));
 // A copy that an older tab wrote back does not take the place of the answer.
 try{put(storage,TRIALS,JSON.stringify([...trials.map(row=>ids.has(row?.id)&&undecided(row)?answered.get(row.id)??row:row),...back.filter(row=>!listed.has(row.id))]));}
 catch(error){try{put(storage,REVIEWS,before);}catch{/* The next check does it. */}throw error;}
 return put(storage,WAITING,waitingText({...waiting,trials:rest,reviews:waiting.reviews.filter(row=>left.has(row?.recordId))}));
}
const withoutRows=({trials,reviews,decided},ids)=>({decided,trials:trials.filter(row=>!ids.has(row?.id)),reviews:reviews.filter(row=>!ids.has(row?.recordId))});
/** What is not in its place yet: results that are `settled` and go back to the list, and ones to set aside `again`, because
 * they or a review of them are listed. */
function unfinished(storage,missing=new Set()){
 const {trials,reviews,decided}=waitingRows(storage),listed=rowsById(storedRows(storage,TRIALS)),reviewed=new Set(storedRows(storage,REVIEWS).map(row=>row?.recordId));
 const waits=rowsById(trials),ids=trials.map(row=>row?.id),answered=id=>decided.includes(id);
 const settled=ids.filter(id=>answered(id)||listed.has(id)&&!missing.has(id)&&!undecided(listed.get(id)));
 return {settled,again:ids.filter(id=>!settled.includes(id)&&(listed.has(id)?undecided(listed.get(id)):reviewed.has(id))),stray:reviews.some(row=>!waits.has(row?.recordId))};
}
/** Whether the next `parkMissingRows` has something to finish. */
export function hasUnfinishedMoves(storage){
 if(storage.getItem(WAITING)===null)return false;
 const {settled,again,stray}=unfinished(storage);
 return stray||settled.length>0||again.length>0;
}
/**
 * Results that the server no longer has (`missing`) stay in this browser, with their reviews, until the listener decides.
 * Every check calls this first without any. That finishes a move that was interrupted: a waiting result that is decided, or whose
 * listed copy settles the question (`undecided` says which do not), waits no longer. Any other is set aside again, and so is a
 * review of it that is still listed.
 * A tab from before update287 must not sync between two of these writes: see `holdOlderTabs` in account-sync-cache.mjs.
 * Returns whether anything changed. Throws with `noSpace` if this browser has no room; every row is then still there.
 */
export function parkMissingRows(storage,missing=new Set()){
 if(!missing.size&&storage.getItem(WAITING)===null)return false;
 const {settled,again,stray}=unfinished(storage,missing);
 const changed=(settled.length>0||stray)&&inParts(settled,ids=>bringBack(storage,ids));
 return inParts([...new Set([...missing,...again])].filter(id=>!settled.includes(id)),ids=>setAside(storage,ids))||changed;
}
/** The results that wait for the listener's answer. */
export function missingRows(storage){
 const {trials,decided}=waitingRows(storage);if(!trials.length)return trials;
 const listed=rowsById(storedRows(storage,TRIALS));
 return trials.filter(row=>row&&typeof row==='object'&&!decided.includes(row.id)&&(!listed.has(row.id)||undecided(listed.get(row.id))));
}
/** Every result that is kept apart, also one that is decided and on its way back. */
export const setAsideRows=storage=>waitingRows(storage).trials.filter(row=>row&&typeof row==='object');
/** Write down what is decided about waiting results. It is one write, so there is no half answer and no list shows a part of it. */
function decide(storage,ids,copy){
 const waiting=waitingRows(storage);
 put(storage,WAITING,waitingText({...waiting,trials:waiting.trials.map(row=>ids.has(row?.id)?copy(row):row),decided:[...new Set([...waiting.decided,...ids])]}));
}
/**
 * The answer: these results leave this browser with their reviews, or they stay as private ones and sync like any other.
 * Kept ones return to the ordinary list with the next `parkMissingRows`, which the caller asks for.
 */
export function settleMissingRows(storage,ids,keep){
 const wanted=new Set(ids),{trials,decided}=waitingRows(storage),answered=trials.map(row=>row?.id).filter(id=>wanted.has(id)&&!decided.includes(id));
 if(!answered.length)return;
 if(keep)decide(storage,new Set(answered),row=>privateCopy(TRIALS,row));
 else dropSetAsideRows(storage,answered);
}
/** Remove results that are kept apart, with their reviews, whether they are decided or not. */
export function dropSetAsideRows(storage,ids){
 const gone=new Set(setAsideRows(storage).map(row=>row.id).filter(id=>ids.includes(id)));
 if(!gone.size)return;
 const listed=withoutRows({trials:storedRows(storage,TRIALS),reviews:storedRows(storage,REVIEWS)},gone);
 if(storage.getItem(TRIALS)!==null)put(storage,TRIALS,JSON.stringify(listed.trials));
 if(storage.getItem(REVIEWS)!==null)put(storage,REVIEWS,JSON.stringify(listed.reviews));
 put(storage,WAITING,waitingText(withoutRows(waitingRows(storage),gone)));
}
/**
 * Save what a listening page learned about a result that it stored before. One that was deleted meanwhile stays deleted. One that
 * waits for the listener's answer goes on waiting, also while it is sent again, until the server confirms that it has it. The next
 * `parkMissingRows` then lists it again.
 */
export function saveSentRow(storage,row){
 const ids=new Set([row.id]);
 if(missingRows(storage).some(item=>item.id===row.id)){
  if(confirmed(row))decide(storage,ids,stored=>{const {sent:_,...rest}=stored;return {...rest,recorded:row.recorded===true,researchRecorded:row.researchRecorded===true};});
  return;
 }
 if(waitingRows(storage).decided.includes(row.id)){decide(storage,ids,()=>row);return;}
 const trials=rowsOf(storage.getItem(TRIALS));
 if(trials.some(item=>item?.id===row.id))put(storage,TRIALS,JSON.stringify([...trials.filter(item=>item?.id!==row.id),row]));
}
/**
 * Submissions belong to the account that sent them, and linking a browser moves none of them. The account copy refuses such a
 * row, so it is marked with this account and stays here, together with its review. Marks for another account are removed.
 * That holds for ranked results and for every other one that was sent, such as an Open comparison. Of those the server also
 * has early ones without a recorded owner (`unowned`). Nobody else claims them, so they sync as before.
 * A measurement or target can be in the account already and be submitted from another account later. The account's own version
 * (`account` holds its values) then takes its place in the same write, so the merge does not read it as deleted, and the
 * submitted copy goes on under an ID of its own. Returns whether anything changed.
 */
export function markOtherAccountRows(storage,accountKey,elsewhere=null,account={}){
 const kept=new Set();let changed=false;
 for(const key of [...Object.keys(LINKS),'target-lab-trials','target-lab-browser-reviews']){
  let rows;try{rows=JSON.parse(storage.getItem(key)||'null');}catch{continue;}
  if(!Array.isArray(rows))continue;
  let edited=false;
  const inAccount=new Map(LINKS[key]?rowsOf(account[key]).map(row=>[rowKey(row),row]):[]);
  const next=rows.flatMap(row=>{
   if(!row||typeof row!=='object')return row;
   const ids=recordIds(key,row),anyOwner=!!LINKS[key]||row.recorded===true;
   const theirs=id=>elsewhere.foreign.has(id)&&(anyOwner||!elsewhere.unowned.has(id));
   const here=row.otherAccount===accountKey||kept.has(row.recordId)
    ||!!elsewhere&&ids.some(theirs)&&ids.every(id=>theirs(id)||elsewhere.erased.has(id));
   if(here&&key==='target-lab-trials')kept.add(row.id);
   if(here===(row.otherAccount===accountKey)&&(here||!row.otherAccount))return row;
   edited=true;const {otherAccount:_,...rest}=row;if(!here)return rest;
   const own=inAccount.get(rowKey(row));
   return own?[own,{...rest,id:crypto.randomUUID(),otherAccount:accountKey}]:{...rest,otherAccount:accountKey};
  });
  if(edited){storage.setItem(key,JSON.stringify(next));changed=true;}
 }
 return changed;
}
/** How many saved entries stay in this browser because an earlier account submitted them. */
export function otherAccountRowCount(storage){
 let count=0;
 for(const key of [...Object.keys(LINKS),'target-lab-trials']){try{count+=JSON.parse(storage.getItem(key)||'[]').filter(row=>row?.otherAccount).length;}catch{/* Unreadable data is reported by the check itself. */}}
 return count;
}
// Only managed keys change. Rows that stay in this browser are put back.
export function applyAccountValues(storage,raw){
 const values=validateAccountValues(raw),backup=Object.fromEntries([...ACCOUNT_SYNC_KEYS,...PREFERENCE_STORAGE_KEYS].map(key=>[key,storage.getItem(key)]));
 try{for(const key of ACCOUNT_SYNC_KEYS){let value=values[key];let tests=[];try{const rows=JSON.parse(backup[key]||'null');if(Array.isArray(rows))tests=rows.filter(staysHere);}catch{}if(tests.length){const incoming=JSON.parse(value||'[]');if(!Array.isArray(incoming))throw Error('Cannot replace local test collection.');value=JSON.stringify([...incoming,...tests]);}if(value===undefined)storage.removeItem(key);else storage.setItem(key,value);}applyPreferences(storage,JSON.parse(values[PREF_KEY]||'{}'));}
 catch(error){
  // Full storage: make room first, or putting the old values back can fail as well.
  for(const key of Object.keys(backup))storage.removeItem(key);for(const key of Object.keys(backup))if(backup[key]!==null)storage.setItem(key,backup[key]);if(error?.name==='QuotaExceededError')throw Error(NO_SPACE);throw error;}
}
