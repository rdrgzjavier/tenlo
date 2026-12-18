import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const outcomes = new Set(["information", "conversation", "proposal", "booking", "hired", "not_progressed"]);

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Formato no válido." }, { status: 415 });
  const body = (await request.json().catch(() => null)) as { requestId?: string; useful?: boolean; outcome?: string } | null;
  const requestId = String(body?.requestId || "");
  const outcome = String(body?.outcome || "");
  if (!/^[0-9a-f-]{36}$/i.test(requestId) || typeof body?.useful !== "boolean" || !outcomes.has(outcome)) {
    return NextResponse.json({ error: "Selecciona una valoración y un resultado." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return NextResponse.json({ error: "Sesión no válida." }, { status: 401 });
  const { data: ownedRequest } = await supabase.from("connection_requests").select("id").eq("id", requestId).eq("family_id", authData.user.id).maybeSingle();
  if (!ownedRequest) return NextResponse.json({ error: "No puedes valorar esta solicitud." }, { status: 403 });

  const rating = {
    useful: body.useful,
    outcome: outcome as "information" | "conversation" | "proposal" | "booking" | "hired" | "not_progressed"
  };
  const failed = () => NextResponse.json({ error: "No hemos podido guardar la valoración." }, { status: 500 });

  // PostgREST merge-upsert also updates the identity columns. RLS and the
  // column grants intentionally allow only useful/outcome to be updated.
  const { error: insertError } = await supabase.from("connection_feedback").insert({
    request_id: requestId,
    family_id: authData.user.id,
    ...rating
  });
  if (insertError?.code === "23505") {
    const { data: updated, error: updateError } = await supabase.from("connection_feedback")
      .update(rating)
      .eq("request_id", requestId)
      .eq("family_id", authData.user.id)
      .select("id")
      .maybeSingle();
    if (updateError || !updated) return failed();
  } else if (insertError) {
    return failed();
  }
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

