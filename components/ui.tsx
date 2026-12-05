"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ArrowDownRight, Building2, Layers3, Search, X } from "lucide-react";
import type { Stage } from "@/lib/model";

export function Brand() {
  return <div className="brand"><span className="brand-mark"><Layers3 size={22} strokeWidth={2.3} /></span>
    <div><strong>Relay</strong><small>Marketing coordination</small></div></div>;
}

export function StageBadge({ status }: { status: Stage }) {
  return <span className="stage-badge" data-stage={status}>{status}</span>;
}

export function Availability({ available }: { available: boolean }) {
  return <span className={available ? "availability available" : "availability busy"}>
    <span />{available ? "Available" : "Being handled"}
  </span>;
}

export function EmptyState({ title, text, search = false }: { title: string; text: string; search?: boolean }) {
  return <div className="empty-state">
    <div className="empty-icon">{search ? <Search size={23} /> : <Building2 size={23} />}</div>
    <strong>{title}</strong><p>{text}</p>
  </div>;
}

export function Decoration() {
  return <div className="hero-art" aria-hidden="true">
    <div className="hero-grid" />
    <div className="orbit orbit-outer" /><div className="orbit orbit-middle" /><div className="orbit orbit-inner" />
    <div className="orbit-dot dot-one" /><div className="orbit-dot dot-two" /><div className="orbit-dot dot-three" />
    <div className="hero-symbol"><Search size={57} strokeWidth={1.45} /><ArrowDownRight size={15} className="symbol-corner" /></div>
  </div>;
}

export function Modal({ title, description, close, children }: {
  title: string; description: string; close: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="modal" aria-labelledby="modal-title" onClose={close}>
    <div className="modal-heading">
      <div><h2 id="modal-title">{title}</h2><p>{description}</p></div>
      <button type="button" className="icon-button" aria-label="Close dialog" onClick={close}><X size={20} /></button>
    </div>
    {children}
  </dialog>;
}
