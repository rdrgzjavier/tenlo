import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ADMIN_EMAIL, BRAND, MailProviderError, escapeHtml, sendMail, tenloEmailShell } from "@/lib/mail";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ error: "Formato no válido." }, { status: 415 });
  }

  const body = (await request.json().catch(() => null)) as { recordId?: unknown } | null;
  const recordId = String(body?.recordId || "");
  if (!/^[0-9a-f-]{36}$/i.test(recordId)) {
    return NextResponse.json({ error: "La solicitud no es válida." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return NextResponse.json({ error: "Sesión no válida." }, { status: 401 });

  const { data: adminProfile, error: adminError } = await supabase
    .from("profiles")
    .select("role,status")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (adminError || adminProfile?.role !== "tenlo_admin" || adminProfile.status !== "approved") {
    return NextResponse.json({ error: "No tienes permiso para avisar a proveedores." }, { status: 403 });
  }

  const { data: connectionRequest, error: requestError } = await supabase
    .from("connection_requests")
    .select("provider_id,target_id,category_id,municipality,status,provider_notified_at,provider_notification_claim")
    .eq("id", recordId)
    .maybeSingle();
  if (requestError) {
    console.error("No se pudo consultar la solicitud antes de avisar", requestError);
    return NextResponse.json({ error: "No hemos podido consultar la solicitud." }, { status: 500 });
  }
  if (!connectionRequest) return NextResponse.json({ error: "La solicitud ya no está disponible." }, { status: 404 });
  if (!connectionRequest.provider_id) {
    return NextResponse.json({ error: "Esta solicitud todavía no está asociada a una ficha profesional gestionada." }, { status: 409 });
  }
  if (connectionRequest.provider_notified_at) {
    return NextResponse.json({ error: "El proveedor ya fue avisado de esta solicitud." }, { status: 409 });
  }

  if (connectionRequest.provider_notification_claim) {
    return NextResponse.json({ error: "Ya hay un envío en curso o pendiente de verificar. No se ha reenviado el aviso." }, { status: 409 });
  }

  const { data: businessProfile, error: businessError } = await supabase
    .from("business_profiles")
    .select("business_name,contact_email,owner_id,status,accepts_requests")
    .eq("id", connectionRequest.provider_id)
    .maybeSingle();
  if (businessError) {
    console.error("No se pudo consultar la ficha profesional de la solicitud", businessError);
    return NextResponse.json({ error: "No hemos podido consultar la ficha profesional." }, { status: 500 });
  }
  if (!businessProfile || businessProfile.status !== "approved" || !businessProfile.accepts_requests) {
    return NextResponse.json({ error: "La ficha no está aprobada o no acepta solicitudes." }, { status: 409 });
  }

  let recipient = businessProfile.contact_email;
  if (!recipient) {
    const { data: ownerProfile } = await supabase
      .from("profiles")
      .select("contact_email")
      .eq("id", businessProfile.owner_id)
      .maybeSingle();
    recipient = ownerProfile?.contact_email ?? null;
  }
  if (!recipient) return NextResponse.json({ error: "La ficha no tiene un email de contacto disponible." }, { status: 409 });

  const html = tenloEmailShell(
    "Tienes una nueva solicitud en Tenlo",
    `<p style="margin:0 0 14px;line-height:1.6">Una familia ha enviado una solicitud a <strong>${escapeHtml(businessProfile.business_name)}</strong>.</p><p style="margin:0 0 14px;line-height:1.6">Puedes consultar la necesidad y responder desde tu bandeja privada. Tenlo no mostrará en ella la identidad, el email ni el teléfono de la familia.</p><p style="margin:20px 0"><a href="${escapeHtml(BRAND.siteUrl.replace(/\/$/, ""))}/solicitudes-profesionales" style="display:inline-block;border-radius:10px;background:#5B46FF;color:#fff;padding:12px 18px;font-weight:700;text-decoration:none">Revisar solicitud</a></p><p style="margin:0;color:#475569;font-size:14px;line-height:1.6">Categoría: ${escapeHtml(connectionRequest.category_id || "No indicada")} · Zona: ${escapeHtml(connectionRequest.municipality || "No indicada")}</p>`
  );

  // The conditional UPDATE is atomic. Only the winner contacts the mail provider.
  const claim = randomUUID();
  const { data: claimed, error: claimError } = await supabase
    .from("connection_requests")
    .update({ provider_notification_claim: claim })
    .eq("id", recordId)
    .eq("provider_id", connectionRequest.provider_id)
    .eq("status", connectionRequest.status)
    .is("provider_notified_at", null)
    .is("provider_notification_claim", null)
    .select("id")
    .maybeSingle();
  if (claimError) {
    console.error("No se pudo reservar el aviso al proveedor", claimError);
    return NextResponse.json({ error: "No hemos podido reservar el envío. No se ha enviado el aviso." }, { status: 500 });
  }
  if (!claimed) {
    return NextResponse.json({ error: "La solicitud cambió o ya hay un envío en curso. No se ha reenviado el aviso." }, { status: 409 });
  }

  async function releaseRejectedClaim() {
    const { data, error } = await supabase.from("connection_requests")
      .update({ provider_notification_claim: null })
      .eq("id", recordId)
      .eq("provider_notification_claim", claim)
      .is("provider_notified_at", null)
      .select("id")
      .maybeSingle();
    if (error || !data) console.error("No se pudo liberar una reserva de aviso rechazada", error);
    return !error && Boolean(data);
  }

  try {
    const result = await sendMail({
      to: recipient,
      subject: `Nueva solicitud para ${businessProfile.business_name}`,
      html,
      replyTo: ADMIN_EMAIL,
      timeoutMs: 10_000
    });
    if (!result.sent) {
      const released = await releaseRejectedClaim();
      return NextResponse.json({ error: released
        ? "No se ha enviado el email porque el proveedor de correo no está configurado."
        : "No se ha enviado el email. La reserva necesita revisión antes de reintentar." }, { status: 503 });
    }
  } catch (error) {
    // Whitelist explicit API rejections. Never assume a network error, request timeout
    // or 5xx means the provider did not accept the message.
    const rejected = error instanceof MailProviderError && [400, 401, 403, 404, 405, 413, 415, 422, 429].includes(error.status);
    const released = rejected && await releaseRejectedClaim();
    console.error("No se pudo confirmar el aviso al proveedor", error instanceof MailProviderError ? error.status : "transporte incierto");
    return NextResponse.json({ error: released
      ? "El proveedor de correo rechazó el envío. Puedes reintentarlo."
      : "No se pudo confirmar el envío. No reintentes hasta comprobar el correo; el aviso está bloqueado para evitar duplicados." }, { status: 502 });
  }

  const now = new Date().toISOString();
  const nextStatus = connectionRequest.status === "submitted" ? "delivered" : connectionRequest.status;
  const { data: updatedRequest, error: updateError } = await supabase
    .from("connection_requests")
    .update({ provider_notified_at: now, status: nextStatus, last_family_update_at: now, provider_notification_claim: null })
    .eq("id", recordId)
    .eq("provider_id", connectionRequest.provider_id)
    .eq("status", connectionRequest.status)
    .eq("provider_notification_claim", claim)
    .is("provider_notified_at", null)
    .select("id")
    .maybeSingle();
  if (updateError || !updatedRequest) {
    console.error("El aviso se envió, pero no se pudo registrar", updateError);
    return NextResponse.json({ error: "El email se ha enviado, pero no se pudo registrar el aviso. Revisa la solicitud antes de repetirlo." }, { status: 500 });
  }

  const { error: noteError } = await supabase.from("admin_queue_notes").insert({
    queue: "connection",
    record_id: recordId,
    note: `Aviso enviado al titular de ${businessProfile.business_name}.`,
    created_by: authData.user.id
  });
  if (noteError) console.error("El aviso se registró, pero no se pudo añadir la nota", noteError);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
