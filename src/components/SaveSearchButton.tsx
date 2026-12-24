"use client";

import { BookmarkPlus, Check } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import SaveLoginDialog from "@/components/SaveLoginDialog";
import { pushTrackingEvent } from "@/lib/analytics";
import { sanitizeHealthSearchParams } from "@/lib/search-intent";
import { createSupabaseBrowserClient, hasSupabaseBrowserConfig } from "@/lib/supabase/client";

type SaveSearchButtonProps = {
  category?: string;
  categoryLabel?: string;
  municipality?: string;
  query?: string;
};

function savedSearchName(query?: string, categoryLabel?: string, municipality?: string) {
  const subject = query?.trim() || categoryLabel?.trim() || "Recursos para familias";
  return `${subject}${municipality ? ` en ${municipality}` : ""}`.slice(0, 100);
}

export default function SaveSearchButton({ category, categoryLabel, municipality, query }: SaveSearchButtonProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const healthParams = sanitizeHealthSearchParams(new URLSearchParams(searchParams.toString()));
  const safeParams = healthParams ?? searchParams;
  const returnPath = `${pathname}${safeParams.size ? `?${safeParams.toString()}` : ""}`;
  const savedQuery = healthParams ? healthParams.get("tag") ?? undefined : query;
  const savedCategory = healthParams ? "salud-bienestar" : category;

  async function saveSearch() {
    if (loading || saved) return;
    if (!hasSupabaseBrowserConfig()) {
      setNotice("Guardar búsquedas no está disponible en este momento.");
      return;
    }

    setLoading(true);
    setNotice("");
    const supabase = createSupabaseBrowserClient();
    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) {
      setLoading(false);
      setLoginOpen(true);
      return;
    }

    const { error } = await supabase.from("saved_searches").upsert({
      user_id: authData.user.id,
      name: savedSearchName(savedQuery, healthParams ? "Salud y bienestar" : categoryLabel, municipality),
      search_path: returnPath.slice(0, 500),
      category_id: savedCategory ?? null,
      municipality: municipality ?? null
    }, { onConflict: "user_id,search_path" });

    if (error) {
      setNotice("No hemos podido guardar la búsqueda. Inténtalo de nuevo.");
      setLoading(false);
      return;
    }

    const { error: activityError } = await supabase.rpc("record_profile_activity", { next_onboarding_status: null });
    if (activityError) console.error("No se pudo registrar la actividad de búsqueda guardada", activityError.code);
    setSaved(true);
    setNotice("Búsqueda guardada. La encontrarás en tu área personal.");
    pushTrackingEvent("search_saved", { category, municipality });
    setLoading(false);
  }

  return (
    <>
      <div className="flex flex-col items-start gap-2">
        <button ref={triggerRef} type="button" className="btn-secondary" onClick={saveSearch} disabled={loading || saved} aria-pressed={saved}>
          {saved ? <Check size={18} aria-hidden /> : <BookmarkPlus size={18} aria-hidden />}
          {loading ? "Guardando..." : saved ? "Búsqueda guardada" : "Guardar búsqueda"}
        </button>
        {notice ? <p className="text-xs leading-5 text-muted" role="status">{notice}</p> : null}
      </div>
      {loginOpen ? (
        <SaveLoginDialog
          label="Búsquedas guardadas"
          title="Vuelve cuando quieras"
          description="Crea una cuenta o inicia sesión para recuperar esta búsqueda desde cualquier dispositivo."
          returnPath={returnPath}
          triggerRef={triggerRef}
          onDismiss={() => setLoginOpen(false)}
        />
      ) : null}
    </>
  );
}
