"use client";

import { Heart } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import SaveLoginDialog from "@/components/SaveLoginDialog";
import { pushTrackingEvent } from "@/lib/analytics";
import { createSupabaseBrowserClient, hasSupabaseBrowserConfig } from "@/lib/supabase/client";

type FavoriteButtonProps = {
  category?: string;
  className?: string;
  label?: string;
  municipality?: string;
  showLabel?: boolean;
  targetId: string;
  targetType?: "listing" | "center" | "provider";
  initialSaved?: boolean;
};

export default function FavoriteButton({ category, className = "icon-button", label = "Guardar favorito", municipality, showLabel = false, targetId, targetType = "listing", initialSaved = false }: FavoriteButtonProps) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(initialSaved);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (initialSaved || !hasSupabaseBrowserConfig()) return;
    let active = true;
    const supabase = createSupabaseBrowserClient();

    async function loadSavedState() {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData.user || !active) return;
      const { data } = await supabase
        .from("favorites")
        .select("id")
        .eq("user_id", authData.user.id)
        .eq("target_type", targetType)
        .eq("target_id", targetId)
        .maybeSingle();
      if (active) setSaved(Boolean(data));
    }

    void loadSavedState();
    return () => { active = false; };
  }, [initialSaved, targetId, targetType]);

  async function handleClick() {
    if (loading) return;
    if (!hasSupabaseBrowserConfig()) {
      setNotice("Favoritos no está disponible en este momento.");
      return;
    }

    setLoading(true);
    setNotice("");
    const supabase = createSupabaseBrowserClient();
    const { data: authData } = await supabase.auth.getUser();

    if (!authData.user) {
      setLoading(false);
      setOpen(true);
      return;
    }

    const query = supabase
      .from("favorites")
      .delete()
      .eq("user_id", authData.user.id)
      .eq("target_type", targetType)
      .eq("target_id", targetId);
    const result = saved
      ? await query
      : await supabase.from("favorites").upsert({ user_id: authData.user.id, target_type: targetType, target_id: targetId }, { onConflict: "user_id,target_type,target_id" });

    if (result.error) {
      setNotice("No hemos podido actualizar tus favoritos. Inténtalo de nuevo.");
      setLoading(false);
      return;
    }

    const { error: activityError } = await supabase.rpc("record_profile_activity", { next_onboarding_status: null });
    if (activityError) console.error("No se pudo registrar la actividad de favoritos", activityError.code);

    const nextSaved = !saved;
    setSaved(nextSaved);
    setNotice(nextSaved ? "Guardado en tus favoritos." : "Eliminado de tus favoritos.");
    pushTrackingEvent(nextSaved ? "provider_saved" : "provider_unsaved", { item: targetId, type: targetType, category, municipality });
    setLoading(false);
    router.refresh();
  }

  const buttonLabel = saved ? `Quitar ${label.toLowerCase().replace(/^guardar /, "")}` : label;

  return (
    <>
      <button ref={triggerRef} type="button" className={className} aria-label={buttonLabel} aria-pressed={saved} onClick={handleClick} disabled={loading}>
        <Heart size={19} fill={saved ? "currentColor" : "none"} aria-hidden />
        {showLabel ? <span>{loading ? "Guardando..." : saved ? "Quitar favorito" : label}</span> : null}
      </button>
      {notice ? <span className="sr-only" role="status">{notice}</span> : null}
      {open ? (
        <SaveLoginDialog
          label="Favoritos"
          title="Guarda tus recursos"
          description="Crea una cuenta o inicia sesión para guardar servicios, centros y recursos en tu zona."
          returnPath={pathname}
          triggerRef={triggerRef}
          onDismiss={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
