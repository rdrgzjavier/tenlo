"use client";

import { FormEvent, ReactNode, useId, useState } from "react";
import { pushNavigationTrackingEvent } from "@/lib/analytics";
import { healthSearchCriteria } from "@/lib/search-intent";

type ValidatedSearchFormProps = {
  action?: string;
  className?: string;
  children: ReactNode;
  message?: string;
  trackingEvent?: "filter_applied" | "search_started";
  trackingPlacement?: string;
};

export default function ValidatedSearchForm({
  action = "/buscar",
  className,
  children,
  message = "Completa al menos un campo para buscar o filtrar.",
  trackingEvent,
  trackingPlacement
}: ValidatedSearchFormProps) {
  const [error, setError] = useState("");
  const errorId = useId();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    if (action === "/buscar") {
      const initial = new FormData(form);
      const health = healthSearchCriteria(String(initial.get("tag") ?? initial.get("q") ?? ""), String(initial.get("categoria") ?? ""));
      if (health) {
        const tag = form.elements.namedItem("tag") as HTMLInputElement | null;
        if (tag) tag.value = health.tag ?? "";
        const q = form.elements.namedItem("q") as HTMLInputElement | null;
        if (q) q.value = "";
        let category = form.elements.namedItem("categoria") as HTMLInputElement | HTMLSelectElement | null;
        if (!category) {
          category = document.createElement("input");
          category.type = "hidden";
          category.name = "categoria";
          form.append(category);
        }
        category.value = health.category;
      }
    }
    const data = new FormData(form);
    const hasValue = Array.from(data.entries()).some(([, value]) => String(value).trim().length > 0);
    if (!hasValue) {
      event.preventDefault();
      setError(message);
      return;
    }
    setError("");
    if (trackingEvent) {
      const searchId = window.crypto.randomUUID();
      let searchIdInput = form.elements.namedItem("search_id") as HTMLInputElement | null;
      if (!searchIdInput) {
        searchIdInput = document.createElement("input");
        searchIdInput.type = "hidden";
        searchIdInput.name = "search_id";
        form.append(searchIdInput);
      }
      searchIdInput.value = searchId;
      const activeFields = Array.from(data.entries()).filter(([, value]) => String(value).trim().length > 0);
      event.preventDefault();
      const trackedEvent = pushNavigationTrackingEvent(trackingEvent, {
        search_id: searchId,
        placement: trackingPlacement,
        category: String(data.get("categoria") ?? "") || undefined,
        municipality: String(data.get("municipio") ?? "") || undefined,
        filter_count: activeFields.length,
        has_keyword: Boolean(String(data.get("tag") ?? data.get("q") ?? "").trim())
      }, () => form.submit());
      if (!trackedEvent) form.submit();
    }
  }

  return (
    <form action={action} className={className} onSubmit={handleSubmit} aria-describedby={error ? errorId : undefined}>
      {children}
      {error ? <p id={errorId} className="text-sm font-semibold text-coral" role="alert">{error}</p> : null}
    </form>
  );
}
