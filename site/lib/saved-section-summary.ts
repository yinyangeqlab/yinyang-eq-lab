const sectionNames: Record<string, string> = {
  'target-lab-trials': 'Listening results',
  'target-lab-measurements': 'Measurements',
  'target-lab-private-targets': 'Private targets',
  'target-lab-library-eqs-v1': 'Saved EQs',
  'target-lab-music-shortlist-v1': 'Music shortlist',
  'target-lab-browser-reviews': 'Listening reviews',
  'target-lab-show-curves': 'Curve display',
  'target-lab-synced-preferences-v1': 'Site preferences',
  'target-lab-personal-shootouts-v1': 'Personal tournaments',
  'target-lab-personal-playback-v1': 'Personal playback settings',
  'target-lab-personal-music-tokens-v1': 'Saved music details',
  'personal-tuning-v1': 'Personal EQ tuning',
  'preference-tuning-axis-v1': 'Preference Tuning',
};
export function savedSectionName(key: string): string {
  return sectionNames[key] ?? key.replace(/^target-lab-/, '').replace(/-v\d+$/, '').replaceAll('-', ' ');
}
export function savedSectionSummary(raw: string | undefined): { description: string; entries: string[] } {
  if (raw === undefined) return {description:"No copy in this location.",entries:[]};
  try { const value: unknown=JSON.parse(raw); const rows=Array.isArray(value)?value:value&&typeof value==="object"?Object.values(value):[value];
    const entries=rows.slice(0,8).map((row:unknown,index:number)=>{if(row&&typeof row==="object"){const item=row as Record<string,unknown>;const label=[item.name,item.title,item.device,item.targetName].find(v=>typeof v==="string"&&v.trim());return typeof label==="string"?label.slice(0,160):`Saved entry ${index+1}`;}return typeof row==="string"?row.slice(0,160):`Saved value ${index+1}`;});
    return {description:`${rows.length} ${rows.length===1?"entry":"entries"} in this section. ${rows.length>8?"First 8 shown.":""}`,entries};
  } catch { return {description:"Saved value could not be summarized. Review technical details before deciding.",entries:[]}; }
}
