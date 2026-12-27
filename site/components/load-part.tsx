"use client";
import { Component, createRef, lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Button } from "@/components/kit";

/** Stands in for a part of the page whose code did not arrive. In a tab from before a site update only a reload helps, so it offers both. */
export function LoadError({ name, onRetry }: { name: string; onRetry: () => void }) {
  return <div style={{ display: "grid", justifyItems: "start", gap: 12, paddingBlock: 12 }}>
    <p role="alert" style={{ margin: 0 }}>{name} couldn’t load. Check your connection and try again. If that doesn’t help, reload the page.</p>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      <Button weight="primary" onClick={onRetry}>Try again</Button>
      <Button onClick={() => window.location.reload()}>Reload page</Button>
    </div>
  </div>;
}

/** Shown while a part loads. A second request for the same code would only join the first, so after a long wait a reload is all that helps. */
function Waiting({ children }: { children: ReactNode }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setSlow(true), 15_000); return () => clearTimeout(timer); }, []);
  return <>
    {children}
    <p role="status" style={{ margin: slow ? "12px 0" : 0 }}>{slow && "This is taking longer than usual. Check your connection, or reload the page."}</p>
    {slow && <Button onClick={() => window.location.reload()}>Reload page</Button>}
  </>;
}

type Load<Props> = () => Promise<{ default: ComponentType<Props> }>;
// One lazy component for each part, shared by every place that shows it. One that failed never loads again, so it is thrown away.
const parts = new WeakMap<object, unknown>();
function partFrom<Props>(load: Load<Props>) {
  const known = parts.get(load) as ComponentType<Props> | undefined, part = known ?? lazy(load) as ComponentType<Props>;
  if (!known) parts.set(load, part);
  return part;
}

/** A style sheet that was not found has no rules, and one that failed without a connection does not let them be read. */
function arrived({ sheet }: HTMLLinkElement) { try { return !!sheet?.cssRules.length; } catch { return false; } }

type PartProps<Props> = { name: string; load: Load<Props>; loading: ReactNode; props: Props };

/** A part whose code loads when it is first shown. If it does not arrive, the page and the work in it stay, and only this part says so. */
export default class LoadPart<Props extends object> extends Component<PartProps<Props>, { Part: ComponentType<Props>; failed: boolean; again: boolean }> {
  state = { Part: partFrom(this.props.load), failed: false, again: false };
  box = createRef<HTMLDivElement>();

  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() {
    if (parts.get(this.props.load) === this.state.Part) parts.delete(this.props.load);
    // React draws a new box after a try that failed.
    if (this.state.again && document.activeElement === document.body) this.keepFocus();
  }

  /** The box has the focus while the pressed button gives way to the part. */
  keepFocus() { this.box.current?.focus({ preventScroll: true }); }

  retry = () => {
    // Loading the part again asks for its code only, so the style sheets that are missing are asked for here.
    document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]").forEach(link => { if (!arrived(link)) link.replaceWith(link.cloneNode()); });
    this.keepFocus();
    this.setState({ Part: partFrom(this.props.load), failed: false, again: true });
  };

  render() {
    const { name, loading, props } = this.props, { Part, failed, again } = this.state;
    const part = failed ? <LoadError name={name} onRetry={this.retry}/> : <Suspense fallback={<Waiting>{loading}</Waiting>}><Part {...props}/></Suspense>;
    return failed || again ? <div ref={this.box} role="group" aria-label={name} tabIndex={-1}>{part}</div> : part;
  }
}
