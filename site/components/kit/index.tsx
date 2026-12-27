"use client";
// The glass kit: the small set of parts the rebuilt screens are made of. Each part is a thin wrapper
// over a native element and a .yy- class from kit.css; the look comes from ./theme.css.
import "./kit.css";
import { useEffect, useLayoutEffect, useRef, type ButtonHTMLAttributes, type ComponentPropsWithRef, type HTMLAttributes, type MouseEvent, type ReactNode, type SelectHTMLAttributes } from "react";

const join = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");

export function Surface({ flat, className, ...rest }: HTMLAttributes<HTMLDivElement> & { flat?: boolean }) {
  return <div {...rest} data-flat={flat || undefined} className={join("yy-surface", className)} />;
}

type ButtonProps = ComponentPropsWithRef<"button"> & { weight?: "primary" | "quiet"; tone?: "a" | "b"; wide?: boolean };
export function Button({ weight, tone, wide, className, type = "button", ...rest }: ButtonProps) {
  return <button {...rest} type={type} data-weight={weight} data-tone={tone} data-wide={wide || undefined} className={join("yy-button", className)} />;
}

export function Segmented<T extends string>({ label, value, options, onChange, className }: { label: string; value: T; options: readonly { value: T; label: ReactNode; disabled?: boolean }[]; onChange: (value: T) => void; className?: string }) {
  return <div role="group" aria-label={label} className={join("yy-segmented", className)}>
    {options.map(option => <button key={option.value} type="button" aria-pressed={option.value === value} disabled={option.disabled} onClick={() => onChange(option.value)}>{option.label}</button>)}
  </div>;
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (checked: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className="yy-switch" onClick={() => onChange(!checked)} />;
}

/** One line: what it is on the left, its control or value on the right. Give `href` to make the whole row a link. */
export function Row({ label, hint, href, children, className }: { label: ReactNode; hint?: ReactNode; href?: string; children?: ReactNode; className?: string }) {
  const body = <><span>{label}{hint && <small>{hint}</small>}</span>{children !== undefined && <span className="yy-row-end">{children}</span>}</>;
  return href ? <a href={href} className={join("yy-row", className)}>{body}</a> : <div className={join("yy-row", className)}>{body}</div>;
}

export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...rest} className={join("yy-select", className)} />;
}

type TileProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & { tone: "a" | "b"; active: boolean; title: ReactNode; caption?: ReactNode };
export function Tile({ tone, active, title, caption, className, ...rest }: TileProps) {
  return <button {...rest} type="button" data-tone={tone} aria-pressed={active} className={join("yy-tile", className)}>{title}{caption && <small>{caption}</small>}</button>;
}

export function Chip({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span {...rest} className={join("yy-chip", className)} />;
}

/**
 * "wide" makes room for a browser such as the Jukebox. "describedBy" is the id of a line that screen readers say after
 * the title. "closeLabel" names the close button and "closeDisabled" turns it off, for example while saving.
 */
type SheetProps = { open: boolean; onClose: () => void; title: string; children?: ReactNode; actions?: ReactNode; wide?: boolean; describedBy?: string; closeLabel?: string; closeDisabled?: boolean };

/**
 * A question with at most two answers, built on the native dialog for focus handling. The parent owns
 * whether it is open: Escape, the backdrop and the close button all only ask, through onClose, and the
 * sheet stays open until `open` turns false. A parent that is saving can ignore the request.
 */
export function Sheet({ open, onClose, title, children, actions, wide, describedBy, closeLabel = "Close", closeDisabled }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const wanted = useRef(open);
  const ask = useRef(onClose);
  const ownClose = useRef(false);
  const pressedBeside = useRef(false);
  const opener = useRef<Element | null>(null);
  const removedOpen = useRef(false);
  useEffect(() => { wanted.current = open; ask.current = onClose; });
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) { opener.current = document.activeElement; dialog.showModal(); }
    else if (!open && dialog.open) { ownClose.current = true; dialog.close(); }
  }, [open]);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // Escape: keep the dialog open and let the parent decide. A file window that is cancelled sends the same event from inside.
    const cancel = (event: Event) => { if (event.target !== dialog) return; event.preventDefault(); ask.current(); };
    // Browsers may still close it (a second Escape can skip the cancel event). If the parent still wants it
    // open once it has answered, show it again so an error or retry inside is never hidden.
    const closed = () => {
      if (ownClose.current) { ownClose.current = false; return; }
      if (!wanted.current || !dialog.isConnected) return;
      ask.current();
      setTimeout(() => { if (wanted.current && dialog.isConnected && !dialog.open) dialog.showModal(); }, 0);
    };
    dialog.addEventListener("cancel", cancel);
    dialog.addEventListener("close", closed);
    return () => { dialog.removeEventListener("cancel", cancel); dialog.removeEventListener("close", closed); };
  }, []);
  // A parent that accepts by unmounting the sheet removes the dialog while it is open, which skips the
  // browser's focus return. Closing it first, before React removes it, puts focus back where it was.
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => { if (dialog?.open) { removedOpen.current = ownClose.current = true; dialog.close(); } };
  }, []);
  // A page that was inert behind the sheet cannot take the focus at that moment. It gets it once React has finished.
  useEffect(() => () => {
    if (removedOpen.current && document.activeElement === document.body && opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true });
    removedOpen.current = false;
  }, []);
  // A press beside the sheet closes it. One on its own edge does not, nor a drag that began inside, as when selecting text.
  const beside = (event: MouseEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    return event.target === event.currentTarget
      && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom);
  };
  return <dialog ref={ref} className="yy-sheet" data-wide={wide || undefined} role="dialog" aria-modal={open || undefined} aria-label={title} aria-describedby={describedBy}
    onMouseDown={event => { pressedBeside.current = beside(event); }} onClick={event => { if (pressedBeside.current && beside(event)) onClose(); }}>
    <div className="yy-sheet-head"><h2>{title}</h2><button type="button" className="yy-sheet-close" aria-label={closeLabel} disabled={closeDisabled} onClick={onClose}>×</button></div>
    {children}
    {actions && <div className="yy-sheet-actions">{actions}</div>}
  </dialog>;
}
