export const ACCOUNT_SYNC_KEYS:string[];
export const ACCOUNT_ARRAY_KEYS:string[];
export function assertSavedDataOnly(value:unknown):void;
export function validateAccountValues(values:unknown):Record<string,string>;
export function captureAccountValues(storage:Pick<Storage,'getItem'>):Record<string,string>;
export function mergeAccountValues(base:Record<string,string>,local:Record<string,string>,remote:Record<string,string>):{values:Record<string,string>;account:Record<string,string>;conflicts:string[]};
export function settledBase<State extends {values:Record<string,string>}>(saved:State,base:Record<string,string>,conflicts:string[]):State;
export type SectionChoices={merged?:string;rows?:{account?:unknown;browser?:unknown}[];account?:string;browser?:string};
export function sectionChoices(base:string|undefined,local:string|undefined,remote:string|undefined):SectionChoices;
export function removedEntries(from:string|undefined,next:string|undefined):unknown[];
export function unsentRecordIds(local:Record<string,string>,remote:Record<string,string>):string[];
export function dropErasedRows(copies:{base:Record<string,string>;local:Record<string,string>;remote:Record<string,string>;erased:Set<string>;reset?:boolean;deletion?:boolean}):{base:Record<string,string>;local:Record<string,string>;remote:Record<string,string>;missing?:Set<string>};
export function parkMissingRows(storage:Pick<Storage,'getItem'|'setItem'|'removeItem'>,missing?:Set<string>):boolean;
/** Throws an error with `noSpace` if this browser has no room. */
export function saveSentRow(storage:Pick<Storage,'getItem'|'setItem'|'removeItem'>,row:{id:string;recorded?:boolean;researchRecorded?:boolean}):void;
export function hasUnfinishedMoves(storage:Pick<Storage,'getItem'>):boolean;
export type MissingRow={id:string;pairNames?:string[];createdAt?:number};
export function missingRows(storage:Pick<Storage,'getItem'>):MissingRow[];
export function setAsideRows(storage:Pick<Storage,'getItem'>):MissingRow[];
export function dropSetAsideRows(storage:Pick<Storage,'getItem'|'setItem'|'removeItem'>,ids:readonly string[]):void;
export function settleMissingRows(storage:Pick<Storage,'getItem'|'setItem'|'removeItem'>,ids:readonly string[],keep:boolean):void;
/** Record IDs that only this browser names: deleted ones, and ones that this account did not submit. No account is known for the `unowned` ones among those. */
export type ElsewhereRecords={erased:Set<string>;foreign:Set<string>;unowned:Set<string>};
export function markOtherAccountRows(storage:Pick<Storage,'getItem'|'setItem'>,accountKey:string,elsewhere?:ElsewhereRecords|null,account?:Record<string,string>):boolean;
export function otherAccountRowCount(storage:Pick<Storage,'getItem'>):number;
export function applyAccountValues(storage:Pick<Storage,'getItem'|'setItem'|'removeItem'>,values:unknown):void;

type BaselineAccount = { epoch:string; revision?:number; protectedAccount?:boolean; accountKey?:string; initialized:boolean; values:Record<string,string> };
export function syncBaseline<T extends BaselineAccount>(previous:T|null,account:BaselineAccount):{base:T|null;reset:boolean;deletion?:boolean};
