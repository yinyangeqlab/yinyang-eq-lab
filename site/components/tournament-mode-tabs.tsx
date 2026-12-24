"use client";

import "./tournament-mode-tabs.css";
import { BLIND_EQ_COMPARE_PATH } from "@/lib/blind-eq";
import ModeIllustration from "./mode-illustration";
type Mode="personal"|"research"|"open";
export default function TournamentModeTabs({active,onResearch,onOpen}:{active:Mode;onResearch?:()=>void;onOpen?:()=>void}) {
  const modes=[
    {id:"personal" as const,label:"Personal Tournament",hint:"Find my favorites",href:"/shootout/personal"},
    {id:"research" as const,label:"Blind Tests",hint:"Help build shared rankings",href:"/shootout?mode=blind"},
    {id:"open" as const,label:"Open Comparison",hint:"Choose targets · unranked",href:"/shootout?mode=open"},
    {id:"eq" as const,label:"A/B EQs",hint:"Compare saved or uploaded presets",href:BLIND_EQ_COMPARE_PATH}
  ];
  return <nav className="tournament-modes" aria-label="Listening modes">
    {modes.map(({id,label,hint,href})=>{
      const contents=<>
        <span className="mode-hover-halo" aria-hidden="true"/>
        <ModeIllustration kind={id==="research"?"blind":id} compact/>
        <span className="tournament-mode-copy">
          <span className="tournament-mode-label">{label}</span>
          <small className="tournament-mode-hint">{hint}</small>
        </span>
      </>;
      const onClick=id==="research"?onResearch:id==="open"?onOpen:undefined;
      return onClick
        ?<button key={id} type="button" className={`tournament-mode mode-with-art mode-${id}`} aria-pressed={active===id} onClick={onClick}>{contents}</button>
        :<a key={id} className={`tournament-mode mode-with-art mode-${id}`} href={href} aria-current={active===id?"page":undefined}>
          {contents}
        </a>;
    })}
  </nav>;
}
