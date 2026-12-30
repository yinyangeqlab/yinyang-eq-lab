"use client";
import { writeEarSetup, type Polarity } from "@/lib/ear-setup";
import { useEarSetup } from "@/lib/use-ear-setup";
import { POLARITY_HINT, polarityOptions, SWAP_HINT } from "./ear-setup-fields";
import { Row, Select, Switch } from "./kit";

/** The same setting as rows, for the pages whose sound options are a list. */
export default function EarSetupRows({ disabled = false }: { disabled?: boolean }) {
  const { swap, polarity } = useEarSetup(), locked = "Locked during a blind session";
  return <>
    <Row label="Swap Left and Right" hint={disabled ? locked : SWAP_HINT}>
      <Switch label="Swap Left and Right" disabled={disabled} checked={swap} onChange={value => writeEarSetup({ swap: value })}/>
    </Row>
    <Row label="Polarity" hint={disabled ? locked : POLARITY_HINT}>
      <Select aria-label="Polarity" disabled={disabled} value={polarity} onChange={event => writeEarSetup({ polarity: event.target.value as Polarity })}>{polarityOptions}</Select>
    </Row>
  </>;
}
