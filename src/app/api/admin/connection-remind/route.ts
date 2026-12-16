import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ADMIN_EMAIL, MailProviderError, sendMail, tenloActionEmail, tenloEmailLink } from "@/lib/mail";
import { categories } from "@/lib/mock-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Formato no válido." }, { status: 415 });
  const body = (await request.json().catch(() => null)) as { recordId?: unknown } | null;
  const recordId = String(body?.recordId || "");
  if (!/^[0-9a-f-]{36}$/i.test(recordId)) return NextResponse.json({ error: "La solicitud no es válida." }, { status: 400 });

  const supabase = await createSupabaseServerClient();
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return NextResponse.json({ error: "Sesión no válida." }, { status: 401 });
  const { data: admin } = await supabase.from("profiles").select("role,status").eq("id", authData.user.id).maybeSingle();
  if (admin?.role !== "tenlo_admin" || admin.status !== "approved") return NextResponse.json({ error: "No tienes permiso para enviar recordatorios." }, { status: 403 });

  const { data: connection, error: connectionError } = await supabase.from("connection_requests")
    .select("provider_id,category_id,municipality,status,provider_notified_at,provider_reminded_at")
    .eq("id", recordId).maybeSingle();
  if (connectionError) return NextResponse.json({ error: "No hemos podido consultar la solicitud." }, { status: 500 });
  if (!connection?.provider_id || !connection.provider_notified_at) return NextResponse.json({ error: "Primero debes enviar el aviso inicial al proveedor." }, { status: 409 });
  if (connection.provider_reminded_at) return NextResponse.json({ error: "Esta solicitud ya tiene un recordatorio registrado." }, { status: 409 });
  if (!new Set(["delivered", "viewed"]).has(connection.status)) return NextResponse.json({ error: "La solicitud ya no está pendiente de respuesta." }, { status: 409 });
  const eligibleAt = new Date(connection.provider_notified_at).getTime() + 48 * 60 * 60 * 1000;
  if (Date.now() < eligibleAt) return NextResponse.json({ error: "El recordatorio estará disponible 48 horas después del aviso inicial." }, { status: 409 });

  const { data: business } = await supabase.from("business_profiles")
    .select("business_name,contact_email,owner_id,status,accepts_requests")
    .eq("id", connection.provider_id).maybeSingle();
  if (!business || business.status !== "approved" || !business.accepts_requests) return NextResponse.json({ error: "La ficha ya no está disponible para recibir solicitudes." }, { status: 409 });
  let recipient = business.contact_email;
  if (!recipient && business.owner_id) {
    const { data: owner } = await supabase.from("profiles").select("contact_email").eq("id", business.owner_id).maybeSingle();
    recipient = owner?.contact_email ?? null;
  }
  if (!recipient) return NextResponse.json({ error: "La ficha no tiene un email de contacto." }, { status: 409 });

  const category = categories.find((item) => item.id === connection.category_id)?.name ?? "No indicada";
  const notification = tenloActionEmail("Recordatorio de solicitud pendiente", [
    `Tienes una solicitud pendiente de respuesta para ${business.business_name}.`,
    "Indica si puedes atenderla o si no tienes disponibilidad. La familia recibirá tu respuesta dentro de Tenlo sin que veas sus datos de contacto.",
    `Categoría: ${category} · Zona: ${connection.municipality || "No indicada"}`
  ], { label: "Responder solicitud", url: tenloEmailLink("/solicitudes-profesionales") });

  const claimId = randomUUID();
  const providerId = connection.provider_id;
  const setClaim = (action: "claim" | "rejected" | "accepted") => supabase.rpc("manage_provider_reminder_claim", {
    target_request_id: recordId, target_provider_id: providerId, claim_id: claimId, action_name: action
  });
  const { data: claimed, error: claimError } = await setClaim("claim");
  if (claimError) return NextResponse.json({ error: "No se pudo reservar el recordatorio. No se ha enviado." }, { status: 500 });
  if (!claimed) return NextResponse.json({ error: "La solicitud cambió o hay un recordatorio pendiente de verificar. No se ha reenviado." }, { status: 409 });

  async function releaseRejected() {
    const { data, error } = await setClaim("rejected");
    return !error && data === true;
  }

  try {
    const result = await sendMail({ to: recipient, subject: `Solicitud pendiente para ${business.business_name}`, ...notification, replyTo: ADMIN_EMAIL, timeoutMs: 10_000 });
    if (!result.sent) {
      const released = await releaseRejected();
      return NextResponse.json({ error: released
        ? "El servicio de correo no está configurado."
        : "No se envió el recordatorio. La reserva necesita revisión antes de reintentar." }, { status: 503 });
    }
  } catch (error) {
    const rejected = error instanceof MailProviderError && [400, 401, 403, 404, 405, 413, 415, 422, 429].includes(error.status);
    const released = rejected && await releaseRejected();
    return NextResponse.json({ error: released
      ? "El proveedor de correo rechazó el envío. Puedes reintentarlo."
      : "No se pudo confirmar el envío. No reintentes hasta comprobar el correo." }, { status: 502 });
  }

  const { data: updated, error: updateError } = await setClaim("accepted");
  if (updateError || !updated) return NextResponse.json({ error: "El email se envió, pero no se pudo registrar. No lo repitas sin revisar." }, { status: 500 });
  await supabase.from("admin_queue_notes").insert({ queue: "connection", record_id: recordId, note: `Recordatorio enviado al titular de ${business.business_name}.`, created_by: authData.user.id });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
