import type { ProfilePayload } from "@/lib/yinyangeq-records";
export default function ProfileEntry({entry}:{
  entry:Omit<ProfilePayload,"files">&{files:(ProfilePayload["files"][number]&{url?:string})[]}
}){
  return <article className="profile-entry">
    <h2>{entry.title}</h2>
    <small>{entry.at?new Date(entry.at).toLocaleDateString():"Saved activity"}</small>
    <details>
      <summary>Listening setup and details</summary>
      <dl>{Object.entries(entry.details).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
    </details>
    {entry.files.map(file=>file.url?<a key={file.key} className="account-quiet-link" href={file.url}>{file.label}</a>:<p key={file.key}>{file.label}</p>)}
  </article>;
}
