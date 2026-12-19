"use client";

import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { X, CookingPot } from "lucide-react";

export function Button(props: ComponentProps<"button">) {
  return <button type="button" className="button" {...props} />;
}

export function Card({ children }: { children: ReactNode }) {
  return <section className="card">{children}</section>;
}

export function Dialog({ children, dismiss }: { children: ReactNode; dismiss: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-labelledby="picker-title" onCancel={dismiss}>
    <Button className="close" aria-label="بستن" onClick={dismiss}><X /></Button>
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
