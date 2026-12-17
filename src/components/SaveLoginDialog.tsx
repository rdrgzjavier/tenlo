"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { useEffect, useId, useRef, type RefObject } from "react";

type SaveLoginDialogProps = {
  label: string;
  title: string;
  description: string;
  returnPath: string;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onDismiss: () => void;
};

export default function SaveLoginDialog({ label, title, description, returnPath, triggerRef, onDismiss }: SaveLoginDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const href = `/login?next=${encodeURIComponent(returnPath)}`;

  useEffect(() => {
    const dialog = dialogRef.current;
    const trigger = triggerRef.current;
    if (!dialog) return;
    dialog.showModal();
    closeRef.current?.focus();

    return () => {
      if (dialog.open) dialog.close();
      if (trigger?.isConnected && !trigger.disabled) trigger.focus();
    };
  }, [triggerRef]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="m-auto w-[calc(100%-2.5rem)] max-w-sm rounded-[24px] border border-line bg-panel p-6 shadow-lift backdrop:bg-slate-950/55 backdrop:backdrop-blur-sm"
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="chip">{label}</p>
          <h2 id={titleId} className="mt-3 text-2xl font-bold text-slatecopy">{title}</h2>
        </div>
        <button ref={closeRef} type="button" className="icon-button h-9 w-9 rounded-xl" aria-label="Cerrar" onClick={onDismiss}>
          <X size={17} aria-hidden />
        </button>
      </div>
      <p id={descriptionId} className="mt-4 text-sm leading-6 text-muted">{description}</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Link href={href} className="btn-primary">Registrarme</Link>
        <Link href={href} className="btn-secondary">Entrar</Link>
      </div>
    </dialog>
  );
}
