import { NextResponse } from "next/server";
import { loadDirectorySnapshot } from "@/lib/directory-repository";
import { ADMIN_EMAIL, escapeHtml, rows, sendMail, tenloEmailShell } from "@/lib/mail";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const contactPreferences = new Set(["tenlo", "email", "phone"]);

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Formato no válido." }, { status: 415 });
  const body = (await request.json().catch(() => null)) as { targetId?: unknown; message?: unknown; contactPreference?: unknown; adultConfirmation?: unknown; idempotencyKey?: unknown } | null;
  const targetId = String(body?.targetId || "").trim();
  const message = String(body?.message || "").trim();
  const contactPreference = String(body?.contactPreference || "tenlo");

  const idempotencyKey = typeof body?.idempotencyKey === "string" ? body.idempotencyKey.toLowerCase() : null;
  if (body?.idempotencyKey !== undefined && (!idempotencyKey || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(idempotencyKey))) {
    return NextResponse.json({ error: "El identificador de la solicitud no es válido." }, { status: 400 });
  }

  if (body?.adultConfirmation !== true) return NextResponse.json({ error: "Debes confirmar que eres una persona adulta." }, { status: 400 });
  if (message.length < 10 || message.length > 1500) return NextResponse.json({ error: "El mensaje debe tener entre 10 y 1.500 caracteres." }, { status: 400 });
  if (!contactPreferences.has(contactPreference)) return NextResponse.json({ error: "Selecciona un canal de contacto válido." }, { status: 400 });

  const { listings } = await loadDirectorySnapshot();
  const listing = listings.find((item) => item.id === targetId || item.slug === targetId);
  if (!listing) return NextResponse.json({ error: "La ficha indicada no existe." }, { status: 404 });

  const supabase = await createSupabaseServerClient();
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return NextResponse.json({ error: "Necesitas iniciar sesión para enviar la solicitud." }, { status: 401 });

  const eventId = crypto.randomUUID();
  const { error: insertError } = await supabase.from("connection_requests").insert({
    event_id: eventId,
    ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    schema_version: "1.0",
    family_id: authData.user.id,
    target_type: "listing",
    target_id: listing.id,
    category_id: listing.categoryId,
    municipality: listing.municipality,
    message,
    contact_preference: contactPreference,
    adult_confirmation: true,
    status: "submitted"
  });
  if (insertError?.code === "23505" && idempotencyKey) {
    const { data: existing, error: replayError } = await supabase.from("connection_requests")
      .select("event_id,target_id,message,contact_preference")
      .eq("family_id", authData.user.id)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();
    if (replayError || !existing) {
      return NextResponse.json({ error: "No hemos podido confirmar el envío. Revisa Mis solicitudes antes de volver a intentarlo." }, { status: 503 });
    }
    if (existing.target_id !== listing.id || existing.message !== message || existing.contact_preference !== contactPreference) {
      return NextResponse.json({ error: "El identificador ya corresponde a otra solicitud. Revisa Mis solicitudes antes de volver a intentarlo." }, { status: 409 });
    }
    // Only the request that performed the insert may send the notifications.
    return NextResponse.json({ ok: true, eventId: existing.event_id, replayed: true }, { headers: { "Cache-Control": "no-store" } });
  }
  if (insertError) {
    console.error("No se pudo registrar la solicitud", insertError.code);
    return NextResponse.json({ error: "No hemos podido enviar la solicitud. Inténtalo de nuevo." }, { status: 400 });
  }

  const { error: activityError } = await supabase.rpc("record_profile_activity", { next_onboarding_status: null });
  if (activityError) console.error("No se pudo registrar la actividad de la solicitud", activityError.code);

  const { data: profile } = await supabase.from("profiles").select("public_name,display_name,contact_email,phone").eq("id", authData.user.id).maybeSingle();
  const familyEmail = profile?.contact_email || authData.user.email || null;
  const adminHtml = tenloEmailShell("Nueva solicitud protegida", rows({
    Ficha: listing.title,
    Categoría: listing.categoryId,
    Municipio: listing.municipality,
    "Canal preferido": contactPreference,
    "Nombre de cuenta": profile?.public_name || profile?.display_name,
    "Email de cuenta": familyEmail,
    "Teléfono de cuenta": profile?.phone,
    Mensaje: message
  }));

  let emailSent = false;
  try {
    const adminResult = await sendMail({ to: ADMIN_EMAIL, subject: `NUEVA SOLICITUD + ${listing.title}`, html: adminHtml, replyTo: familyEmail || undefined });
    if (familyEmail) {
      const userHtml = tenloEmailShell("Solicitud recibida", `<p style="margin:0 0 14px;line-height:1.6">Hemos registrado tu solicitud para <strong>${escapeHtml(listing.title)}</strong>.</p><p style="margin:0;line-height:1.6">Puedes seguir su estado y consultar la respuesta desde <a href="https://tenlo.es/solicitudes">Mis solicitudes</a>. Nuestro objetivo durante el piloto es responder u ofrecer una alternativa en un máximo de 48 horas.</p>`);
      await sendMail({ to: familyEmail, subject: "Hemos recibido tu solicitud en Tenlo", html: userHtml });
    }
    emailSent = adminResult.sent;
  } catch (mailError) {
    console.error("Solicitud guardada, pero no se pudo enviar el aviso", mailError);
  }

  return NextResponse.json({ ok: true, eventId, emailSent }, { headers: { "Cache-Control": "no-store" } });
}
