"use client";

import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { X, CookingPot } from "lucide-react";

export function Button(props: ComponentProps<"button">) {
  return <button type="button" className="button" {...props} />;
}

export function Card({ children }: { children: ReactNode }) {
  return <section className="card">{children}</section>;
}

export function Dialog({ children, dismiss, title, busy }: {
  children: ReactNode; dismiss: () => void; title?: string; busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-labelledby={title ? "dialog-title" : "picker-title"}
    onCancel={event => busy ? event.preventDefault() : dismiss()}>
    <Button className="close" aria-label="بستن" disabled={busy} onClick={dismiss}><X /></Button>
    {title && <h2 id="dialog-title">{title}</h2>}
    {children}
  </dialog>;
}

export function Unfinished({ title }: { title: string }) {
  return <Card>
    <CookingPot aria-hidden size={44} />
    <h1>{title}</h1>
    <p>این بخش هنوز آماده نیست.</p>
  </Card>;
}
