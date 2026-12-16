import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Activity, AlertTriangle, ArrowRight, BarChart3, BriefcaseBusiness, CheckCircle2, ClipboardCheck, Download, ExternalLink, FileCheck2, Flag, History, Inbox, Mail, Phone, UsersRound } from "lucide-react";
import PrivateAreaUnavailable from "@/components/PrivateAreaUnavailable";
import AdminStatusControl from "@/components/AdminStatusControl";
import AdminNotes from "@/components/AdminNotes";
import ConnectionWorkflow from "@/components/ConnectionWorkflow";
import AdminProviderSuggestionReview from "@/components/AdminProviderSuggestionReview";
import { feedbackContextParts, moderationStatusLabel } from "@/lib/adminFeedback";
import { createSupabaseServerClient, hasSupabaseServerConfig } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Operación del piloto | Tenlo",
  robots: { index: false, follow: false }
};

function dateLabel(value?: string | null) {
  if (!value) return "Sin fecha";
  return new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function isOlderThanHours(value: string | null | undefined, hours: number) {
  if (!value) return false;
  return Date.now() > new Date(value).getTime() + hours * 60 * 60 * 1000;
}

function businessDeadline(value: string | null | undefined, businessDays: number) {
  if (!value) return null;
  const deadline = new Date(value);
  let added = 0;
  while (added < businessDays) {
    deadline.setDate(deadline.getDate() + 1);
    const day = deadline.getDay();
    if (day !== 0 && day !== 6) added += 1;
  }
  return deadline;
}

function isPastBusinessDaySla(value: string | null | undefined, businessDays: number) {
  const deadline = businessDeadline(value, businessDays);
  return deadline ? Date.now() > deadline.getTime() : false;
}

function staleReviewCutoff(days = 180) {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  return cutoff.toISOString().slice(0, 10);
}

function recordPayload(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function payloadText(payload: Record<string, unknown>, key: string, fallback = "No indicado") {
  const value = payload[key];
  return typeof value === "string" && value.trim() ? value : fallback;
}

function submissionTypeLabel(value: string) {
  const labels: Record<string, string> = {
    account_deletion: "Baja de cuenta",
    service_offer: "Oferta de servicio",
    family_resource: "Recurso familiar",
    community_content: "Contenido de comunidad",
    informational_profile: "Ficha informativa"
  };
  return labels[value] || value;
}

function listLabel(value: unknown, fallback = "No indicado") {
  return Array.isArray(value) && value.every((item) => typeof item === "string") && value.length
    ? value.join(", ")
    : fallback;
}

function locationVisibilityLabel(value?: string | null) {
  const labels: Record<string, string> = {
    exact: "Dirección exacta con coordenadas verificadas",
    approximate: "Ubicación aproximada",
    service_area: "Solo zona de servicio",
    hidden: "Ubicación oculta"
  };
  return labels[value || ""] || "No indicada";
}

function contactPreferenceLabel(value: string) {
  return ({ tenlo: "Solicitud en Tenlo", phone: "Llamada", email: "Email", website: "Web oficial" } as Record<string, string>)[value] || value;
}

function requestTargetHref(type?: string | null, id?: string | null) {
  if (!id) return null;
  if (type === "center") return `/centros/${encodeURIComponent(id)}`;
  if (type === "provider") return `/servicios/${encodeURIComponent(id)}`;
  return `/anuncios/${encodeURIComponent(id)}`;
}

function queueLabel(value?: string | null) {
  const labels: Record<string, string> = {
    claim: "Reclamación de ficha",
    connection: "Solicitud de contacto",
    submission: "Publicación",
    business_profile: "Alta profesional",
    feedback: "Aviso o incidencia"
  };
  return labels[value || ""] || "Tarea administrativa";
}

function PriorityFlag({ visible, label }: { visible: boolean; label: string }) {
  if (!visible) return null;
  return <span className="inline-flex items-center gap-1 rounded-full bg-coral/10 px-2.5 py-1 text-xs font-bold text-coral"><AlertTriangle size={14} aria-hidden />{label}</span>;
}

function QueueSection({ title, count, children, Icon }: { title: string; count: number; children: React.ReactNode; Icon: typeof Inbox }) {
  return (
    <section className="card p-5 md:p-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Icon size={22} className="text-ink" aria-hidden />
          <h2 className="subsection-title text-ink">{title}</h2>
        </div>
        <span className="chip">{count}</span>
      </div>
      <div className="mt-5 grid gap-3">{children}</div>
    </section>
  );
}

export default async function AdminPage() {
  if (!hasSupabaseServerConfig()) return <PrivateAreaUnavailable />;

  const supabase = await createSupabaseServerClient();
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) redirect("/login?next=/admin");

  const { data: profile } = await supabase.from("profiles").select("role,status").eq("id", authData.user.id).maybeSingle();
  if (profile?.role !== "tenlo_admin" || profile.status !== "approved") redirect("/area-personal");

  const reviewCutoff = staleReviewCutoff();
  const [claimsResult, requestsResult, submissionsResult, businessProfilesResult, providerSuggestionsResult, feedbackResult, connectionFeedbackResult, auditResult, exportAuditResult, notesResult, staleServicesResult, staleCentersResult] = await Promise.all([
    supabase.from("claim_requests").select("id,entity_type,entity_id,entity_name,requester_name,requester_email,requester_phone,role_description,corrections,official_website,image_url,status,created_at").order("created_at", { ascending: false }).limit(100),
    supabase.from("connection_requests").select("id,family_id,target_type,target_id,category_id,municipality,message,contact_preference,status,provider_notified_at,provider_reminded_at,provider_response_summary,alternative_summary,first_response_at,created_at").order("created_at", { ascending: false }).limit(100),
    supabase.from("submissions").select("id,user_id,submission_type,payload,review_notes,status,created_at").order("created_at", { ascending: false }).limit(100),
    supabase.from("business_profiles").select("id,owner_id,business_name,website,address,municipality,service_area,category,subtype,description,phone,contact_email,status,trust_level,completeness_percent,details,latitude,longitude,location_visibility,service_municipalities,accepts_requests,contact_preferences,created_at").in("status", ["pending_review", "rejected"]).order("created_at", { ascending: false }).limit(100),
    supabase.from("provider_suggestions").select("id,provider_name,website,location,service,notes,submitter_name,submitter_email,status,converted_profile_id,created_at").order("created_at", { ascending: false }).limit(100),
    supabase.from("feedback_requests").select("id,context,item_id,name,email,message,status,created_at").order("created_at", { ascending: false }).limit(100),
    supabase.from("connection_feedback").select("request_id,useful,outcome,updated_at").order("updated_at", { ascending: false }).limit(500),
    supabase.from("admin_queue_audit").select("id,queue,record_id,previous_status,new_status,changed_by,changed_at").order("changed_at", { ascending: false }).limit(30),
    supabase.from("data_export_audit").select("id,export_scope,record_count,created_at").order("created_at", { ascending: false }).limit(20),
    supabase.from("admin_queue_notes").select("id,queue,record_id,note,created_at").order("created_at", { ascending: false }).limit(500),
    supabase.from("services").select("id,title,municipality,last_reviewed").eq("status", "approved").or(`last_reviewed.is.null,last_reviewed.lt.${reviewCutoff}`).order("last_reviewed", { ascending: true, nullsFirst: true }).limit(50),
    supabase.from("centers").select("id,name,municipality,last_reviewed").or(`last_reviewed.is.null,last_reviewed.lt.${reviewCutoff}`).order("last_reviewed", { ascending: true, nullsFirst: true }).limit(50)
  ]);

  const familyIds = [...new Set((requestsResult.data ?? []).map((request) => request.family_id).filter(Boolean))];
  const requestProfilesResult = familyIds.length
    ? await supabase.from("profiles").select("id,public_name,display_name,contact_email,phone").in("id", familyIds)
    : { data: [], error: null };

  const queryError = claimsResult.error || requestsResult.error || requestProfilesResult.error || submissionsResult.error || businessProfilesResult.error || providerSuggestionsResult.error || feedbackResult.error || connectionFeedbackResult.error || auditResult.error || exportAuditResult.error || notesResult.error || staleServicesResult.error || staleCentersResult.error;
  const claims = claimsResult.data ?? [];
  const requests = requestsResult.data ?? [];
  const submissions = submissionsResult.data ?? [];
  const businessProfiles = businessProfilesResult.data ?? [];
  const providerSuggestions = providerSuggestionsResult.data ?? [];
  const feedback = feedbackResult.data ?? [];
  const connectionFeedback = new Map((connectionFeedbackResult.data ?? []).map((item) => [item.request_id, item]));
  const requestProfiles = new Map((requestProfilesResult.data ?? []).map((item) => [item.id, item]));
  const audit = auditResult.data ?? [];
  const exportAudit = exportAuditResult.data ?? [];
  const notes = notesResult.data ?? [];
  const notesFor = (queue: "claim" | "connection" | "submission" | "feedback" | "business_profile", recordId: string) => notes.filter((item) => item.queue === queue && item.record_id === recordId);
  const staleServices = staleServicesResult.data ?? [];
  const staleCenters = staleCentersResult.data ?? [];
  const overdueClaims = claims.filter((item) => ["draft", "pending_review"].includes(item.status) && isPastBusinessDaySla(item.created_at, 4));
  const overdueRequests = requests.filter((item) => !["responded", "declined", "closed"].includes(item.status) && isOlderThanHours(item.created_at, 48));
  const overdueSubmissions = submissions.filter((item) => ["draft", "pending_review"].includes(item.status) && isPastBusinessDaySla(item.created_at, 4));
  const overdueBusinessProfiles = businessProfiles.filter((item) => ["draft", "pending_review"].includes(item.status) && isPastBusinessDaySla(item.created_at, 4));
  const overdueFeedback = feedback.filter((item) => ["draft", "pending_review"].includes(item.status) && isPastBusinessDaySla(item.created_at, 4));
  const staleTotal = staleServices.length + staleCenters.length;
  const overdueTotal = overdueClaims.length + overdueRequests.length + overdueSubmissions.length + overdueBusinessProfiles.length + overdueFeedback.length + staleTotal;
  const completedRequests = requests.filter((item) => ["responded", "declined", "closed"].includes(item.status));
  const usefulConnections = [...connectionFeedback.values()].filter((item) => item.useful).length;
  const responseHours = requests
    .filter((item) => item.first_response_at)
    .map((item) => (new Date(item.first_response_at!).getTime() - new Date(item.created_at).getTime()) / 3_600_000)
    .filter((hours) => Number.isFinite(hours) && hours >= 0)
    .sort((a, b) => a - b);
  const medianResponseHours = responseHours.length
    ? responseHours.length % 2
      ? responseHours[Math.floor(responseHours.length / 2)]
      : (responseHours[responseHours.length / 2 - 1] + responseHours[responseHours.length / 2]) / 2
    : null;

  return (
    <main className="section-shell">
      <p className="label">Acceso restringido</p>
      <h1 className="page-title">Operación del piloto</h1>
      <div className="flex flex-col items-start gap-4 md:flex-row md:items-end md:justify-between">
        <p className="lead max-w-4xl">Cola privada para revisar reclamaciones, solicitudes y tareas recibidas. Los datos de contacto se usan solo para gestionar cada petición.</p>
        <div className="flex flex-wrap gap-3">
          <Link href="/admin/rendimiento" className="btn-secondary shrink-0">
            <Activity size={18} aria-hidden />
            Ver fichas
          </Link>
          <Link href="/admin/demanda" className="btn-secondary shrink-0">
            <BarChart3 size={18} aria-hidden />
            Ver demanda
          </Link>
          <Link href="/admin/usuarios" className="btn-secondary shrink-0">
            <UsersRound size={18} aria-hidden />
            Ver usuarios
          </Link>
          <Link href="/admin/proveedores" className="btn-secondary shrink-0">
            <BriefcaseBusiness size={18} aria-hidden />
            Ver proveedores
          </Link>
          <a href="/api/admin/export" className="btn-secondary shrink-0" download>
            <Download size={18} aria-hidden />
            Exportar CSV
          </a>
        </div>
      </div>
      <p className="mt-3 max-w-4xl text-sm leading-6 text-muted">La exportación contiene datos operativos y de contacto. Guárdala solo mientras sea necesaria y no la compartas fuera de la gestión del piloto.</p>
      {queryError ? <p className="mt-6 rounded-2xl border border-coral/30 bg-coral/10 p-4 text-sm font-semibold text-coral">No se ha podido cargar una parte de la cola. Revisa las políticas y vuelve a intentarlo.</p> : null}
      <section className="card mt-6 p-5 md:p-6" aria-labelledby="pilot-summary-title">
        <div className="flex items-center gap-3">
          <BarChart3 size={22} className="text-ink" aria-hidden />
          <div>
            <h2 id="pilot-summary-title" className="subsection-title text-ink">Resumen del piloto</h2>
            <p className="mt-1 text-sm text-muted">Indicadores operativos de las solicitudes cargadas en esta cola.</p>
          </div>
        </div>
        <dl className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-line bg-soft p-4"><dt className="text-sm font-semibold text-muted">Solicitudes recibidas</dt><dd className="mt-2 text-3xl font-black text-ink">{requests.length}</dd></div>
          <div className="rounded-2xl border border-line bg-soft p-4"><dt className="text-sm font-semibold text-muted">Con gestión cerrada</dt><dd className="mt-2 text-3xl font-black text-ink">{completedRequests.length}</dd><p className="mt-1 text-xs text-muted">Respondidas, rechazadas o cerradas</p></div>
          <div className="rounded-2xl border border-line bg-soft p-4"><dt className="text-sm font-semibold text-muted">Conexiones útiles</dt><dd className="mt-2 flex items-center gap-2 text-3xl font-black text-ink"><CheckCircle2 size={24} aria-hidden />{usefulConnections}</dd><p className="mt-1 text-xs text-muted">Confirmadas por las familias</p></div>
          <div className="rounded-2xl border border-line bg-soft p-4"><dt className="text-sm font-semibold text-muted">Mediana de primera respuesta</dt><dd className="mt-2 text-3xl font-black text-ink">{medianResponseHours === null ? "Sin datos" : medianResponseHours < 24 ? `${Math.round(medianResponseHours)} h` : `${(medianResponseHours / 24).toFixed(1)} d`}</dd><p className="mt-1 text-xs text-muted">Desde la solicitud hasta la respuesta</p></div>
        </dl>
      </section>
      {overdueTotal > 0 ? (
        <section className="mt-6 rounded-2xl border border-coral/30 bg-coral/10 p-4" aria-label="Alertas de plazo">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 shrink-0 text-coral" size={22} aria-hidden />
            <div>
              <h2 className="text-base font-bold text-ink">{overdueTotal} {overdueTotal === 1 ? "tarea requiere" : "tareas requieren"} atención</h2>
              <p className="mt-1 text-sm leading-6 text-slatecopy">Solicitudes abiertas durante más de 48 horas, revisiones pendientes que superan cuatro días laborables o fichas sin revisar en los últimos 180 días.</p>
            </div>
          </div>
        </section>
      ) : null}

      <div className="mt-8 grid gap-5 xl:grid-cols-2">
        <QueueSection title="Proveedores propuestos" count={providerSuggestions.length} Icon={BriefcaseBusiness}>
          <p className="rounded-2xl border border-line bg-white p-4 text-sm leading-6 text-slatecopy">Una propuesta nunca se publica automáticamente. Contrasta la web, evita duplicados y completa una descripción profesional antes de crear la ficha.</p>
          {providerSuggestions.length ? providerSuggestions.map((suggestion) => (
            <article key={suggestion.id} className="rounded-2xl border border-line bg-soft p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-ink">{suggestion.provider_name}</strong><span className="chip">{moderationStatusLabel(suggestion.status)}</span></div>
              <p className="mt-2 text-slatecopy">{suggestion.service || "Servicio no indicado"} · {suggestion.location}</p>
              {suggestion.website ? <a href={suggestion.website} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 break-all font-semibold text-ink underline">{suggestion.website} <ExternalLink size={13} aria-hidden /></a> : null}
              {suggestion.notes ? <p className="mt-3 whitespace-pre-wrap leading-6 text-muted">{suggestion.notes}</p> : null}
              <p className="mt-2 text-xs text-muted">Propuesta: {dateLabel(suggestion.created_at)}{suggestion.submitter_email ? ` · ${suggestion.submitter_email}` : ""}</p>
              {suggestion.status === "pending_review" && !suggestion.converted_profile_id ? <AdminProviderSuggestionReview id={suggestion.id} name={suggestion.provider_name} website={suggestion.website} location={suggestion.location} service={suggestion.service} notes={suggestion.notes} /> : null}
              {suggestion.converted_profile_id ? <Link href={`/servicios/suggestion-${suggestion.id.replaceAll("-", "")}`} className="mt-3 inline-flex font-bold text-ink underline">Ver ficha creada</Link> : null}
            </article>
          )) : <p className="text-sm text-muted">No hay proveedores propuestos.</p>}
        </QueueSection>
        <QueueSection title="Reclamaciones" count={claims.length} Icon={FileCheck2}>
          <p className="rounded-2xl border border-line bg-white p-4 text-sm leading-6 text-slatecopy">Comprueba la relación de la persona con la entidad, contrasta la web oficial y revisa cada cambio antes de aprobar o rechazar la reclamación.</p>
          {claims.length ? claims.map((claim) => (
            <article key={claim.id} className="rounded-2xl border border-line bg-soft p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-ink">{claim.entity_name}</strong><span className="chip">{moderationStatusLabel(claim.status)}</span></div>
              <div className="mt-2"><PriorityFlag visible={overdueClaims.some((item) => item.id === claim.id)} label="Más de 4 días laborables" /></div>
              <p className="mt-3 line-clamp-3 leading-6 text-slatecopy">{claim.corrections || "No se han indicado cambios concretos."}</p>
              <p className="mt-2 font-semibold text-ink">{claim.requester_name} · {claim.role_description}</p>
              <div className="mt-2 flex flex-wrap gap-3">
                <a className="inline-flex items-center gap-1.5 font-semibold text-ink underline" href={`mailto:${claim.requester_email}`}><Mail size={15} aria-hidden />{claim.requester_email}</a>
                {claim.requester_phone ? <a className="inline-flex items-center gap-1.5 font-semibold text-ink underline" href={`tel:${claim.requester_phone.replace(/[^+\d]/g, "")}`}><Phone size={15} aria-hidden />{claim.requester_phone}</a> : null}
              </div>
              <details className="mt-4 rounded-xl border border-line bg-white p-3">
                <summary className="cursor-pointer font-bold text-ink">Ver información aportada</summary>
                <dl className="mt-3 grid gap-2 text-xs text-muted">
                  <div><dt className="inline font-bold text-ink">Tipo y referencia: </dt><dd className="inline break-all">{claim.entity_type} · {claim.entity_id}</dd></div>
                  <div><dt className="inline font-bold text-ink">Cambios solicitados: </dt><dd className="inline whitespace-pre-wrap">{claim.corrections || "No indicados"}</dd></div>
                  {claim.official_website ? <div><dt className="inline font-bold text-ink">Web oficial: </dt><dd className="inline"><a href={claim.official_website} target="_blank" rel="noreferrer" className="break-all underline">{claim.official_website} <ExternalLink className="inline" size={13} aria-hidden /></a></dd></div> : null}
                  {claim.image_url ? <div><dt className="inline font-bold text-ink">Imagen sugerida: </dt><dd className="inline break-all">{claim.image_url}</dd></div> : null}
                </dl>
              </details>
              <p className="mt-2 text-xs text-muted">{dateLabel(claim.created_at)}</p>
              <AdminNotes queue="claim" recordId={claim.id} notes={notesFor("claim", claim.id)} />
              <AdminStatusControl queue="claim" recordId={claim.id} currentStatus={claim.status} />
            </article>
          )) : <p className="text-sm text-muted">No hay reclamaciones.</p>}
        </QueueSection>

        <div id="solicitudes" className="scroll-mt-24"><QueueSection title="Solicitudes" count={requests.length} Icon={ClipboardCheck}>
          {requests.length ? requests.map((request) => (
            <article key={request.id} className="rounded-2xl border border-line bg-soft p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-ink">Solicitud para {request.target_id ?? "una opción sin identificar"}</strong><span className="chip">{moderationStatusLabel(request.status)}</span></div>
              <div className="mt-2"><PriorityFlag visible={overdueRequests.some((item) => item.id === request.id)} label="Más de 48 horas" /></div>
              <p className="mt-3 whitespace-pre-wrap leading-6 text-slatecopy">{request.message || "La familia no añadió un mensaje."}</p>
              <p className="mt-2 text-muted">{request.category_id ?? "Sin categoría"} · {request.municipality ?? "Sin municipio"}</p>
              <p className="mt-1 text-xs text-muted">Canal preferido: {request.contact_preference === "phone" ? "Teléfono" : request.contact_preference === "email" ? "Email" : "A través de Tenlo"}</p>
              {requestProfiles.get(request.family_id) ? <div className="mt-3 rounded-xl border border-line bg-white p-3"><p className="text-xs font-bold uppercase tracking-wide text-muted">Cuenta familiar</p><p className="mt-1 font-semibold text-ink">{requestProfiles.get(request.family_id)?.public_name || requestProfiles.get(request.family_id)?.display_name || "Familia registrada"}</p><div className="mt-2 flex flex-wrap gap-3 text-xs">{requestProfiles.get(request.family_id)?.contact_email ? <a className="inline-flex items-center gap-1.5 font-semibold text-ink underline" href={`mailto:${requestProfiles.get(request.family_id)?.contact_email}`}><Mail size={14} aria-hidden />{requestProfiles.get(request.family_id)?.contact_email}</a> : null}{requestProfiles.get(request.family_id)?.phone ? <a className="inline-flex items-center gap-1.5 font-semibold text-ink underline" href={`tel:${requestProfiles.get(request.family_id)?.phone?.replace(/[^+\d]/g, "")}`}><Phone size={14} aria-hidden />{requestProfiles.get(request.family_id)?.phone}</a> : null}</div></div> : null}
              {connectionFeedback.get(request.id) ? <div className="mt-3 rounded-xl border border-line bg-white p-3"><p className="text-xs font-bold uppercase tracking-wide text-muted">Valoración de la familia</p><p className="mt-1 font-bold text-ink">{connectionFeedback.get(request.id)?.useful ? "Conexión útil" : "No resultó útil"}</p><p className="mt-1 text-xs text-muted">Resultado: {({ information: "Información obtenida", conversation: "Conversación", proposal: "Propuesta", booking: "Reserva", hired: "Contratación", not_progressed: "No avanzó" } as Record<string, string>)[connectionFeedback.get(request.id)?.outcome ?? ""] ?? "Sin resultado"}</p></div> : null}
              {requestTargetHref(request.target_type, request.target_id) ? <Link href={requestTargetHref(request.target_type, request.target_id)!} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-white px-4 py-2 font-bold text-ink">Abrir ficha <ExternalLink size={15} aria-hidden /></Link> : null}
              <p className="mt-2 text-xs text-muted">{dateLabel(request.created_at)}</p>
              <AdminNotes queue="connection" recordId={request.id} notes={notesFor("connection", request.id)} />
              <ConnectionWorkflow recordId={request.id} currentStatus={request.status} providerNotifiedAt={request.provider_notified_at} providerRemindedAt={request.provider_reminded_at} responseSummary={request.provider_response_summary} alternativeSummary={request.alternative_summary} />
            </article>
          )) : <p className="text-sm text-muted">No hay solicitudes.</p>}
        </QueueSection></div>

        <QueueSection title="Altas profesionales" count={businessProfiles.length} Icon={FileCheck2}>
          <p className="rounded-2xl border border-line bg-white p-4 text-sm leading-6 text-slatecopy">Revisa la identidad profesional, la descripción, la zona y las evidencias declaradas. Aprobar la ficha no eleva por sí solo su nivel de confianza ni crea servicios públicos.</p>
          {businessProfiles.length ? businessProfiles.map((businessProfile) => {
            const details = recordPayload(businessProfile.details);
            return <article key={businessProfile.id} className="rounded-2xl border border-line bg-soft p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-ink">{businessProfile.business_name}</strong><span className="chip">{moderationStatusLabel(businessProfile.status)}</span></div>
              <div className="mt-2"><PriorityFlag visible={overdueBusinessProfiles.some((item) => item.id === businessProfile.id)} label="Más de 4 días laborables" /></div>
              <p className="mt-3 whitespace-pre-wrap leading-6 text-slatecopy">{businessProfile.description || "No se añadió una descripción."}</p>
              <p className="mt-2 text-muted">{businessProfile.category}{businessProfile.subtype ? ` · ${businessProfile.subtype}` : ""} · {businessProfile.municipality || "Municipio no indicado"}</p>
              <div className="mt-2 flex flex-wrap gap-3">
                {businessProfile.contact_email ? <a className="inline-flex items-center gap-1.5 font-semibold text-ink underline" href={`mailto:${businessProfile.contact_email}`}><Mail size={15} aria-hidden />{businessProfile.contact_email}</a> : null}
                {businessProfile.phone ? <a className="inline-flex items-center gap-1.5 font-semibold text-ink underline" href={`tel:${businessProfile.phone.replace(/[^+\d]/g, "")}`}><Phone size={15} aria-hidden />{businessProfile.phone}</a> : null}
              </div>
              <details className="mt-4 rounded-xl border border-line bg-white p-3">
                <summary className="cursor-pointer font-bold text-ink">Ver información profesional</summary>
                <dl className="mt-3 grid gap-2 text-xs text-muted">
                  <div><dt className="inline font-bold text-ink">Zona: </dt><dd className="inline">{businessProfile.service_area || "No indicada"}</dd></div>
                  <div><dt className="inline font-bold text-ink">Municipios de servicio: </dt><dd className="inline">{listLabel(businessProfile.service_municipalities)}</dd></div>
                  <div><dt className="inline font-bold text-ink">Dirección declarada: </dt><dd className="inline">{businessProfile.address || "No indicada"}</dd></div>
                  <div><dt className="inline font-bold text-ink">Visibilidad solicitada: </dt><dd className="inline">{locationVisibilityLabel(businessProfile.location_visibility)}</dd></div>
                  <div><dt className="inline font-bold text-ink">Coordenadas: </dt><dd className="inline">{businessProfile.latitude !== null && businessProfile.longitude !== null ? `${businessProfile.latitude}, ${businessProfile.longitude}` : "Pendientes de verificar"}</dd></div>
                  <div><dt className="inline font-bold text-ink">Web: </dt><dd className="inline break-all">{businessProfile.website ? <a href={businessProfile.website} target="_blank" rel="noreferrer" className="underline">{businessProfile.website} <ExternalLink className="inline" size={13} aria-hidden /></a> : "No indicada"}</dd></div>
                  <div><dt className="inline font-bold text-ink">Modalidad: </dt><dd className="inline">{payloadText(details, "modality")}</dd></div>
                  <div><dt className="inline font-bold text-ink">Edades: </dt><dd className="inline">{payloadText(details, "age_range")}</dd></div>
                  <div><dt className="inline font-bold text-ink">Disponibilidad: </dt><dd className="inline">{payloadText(details, "availability")}</dd></div>
                  <div><dt className="inline font-bold text-ink">Credencial declarada: </dt><dd className="inline">{payloadText(details, "credential")}</dd></div>
                  <div><dt className="inline font-bold text-ink">Verificación declarada: </dt><dd className="inline">{payloadText(details, "verification_info")}</dd></div>
                  <div><dt className="inline font-bold text-ink">Relación confirmada: </dt><dd className="inline">{details.relationship_confirmed === true ? `Sí${payloadText(details, "relationship_confirmation_at", "") ? ` · ${dateLabel(payloadText(details, "relationship_confirmation_at"))}` : ""}` : "No consta"}</dd></div>
                  <div><dt className="inline font-bold text-ink">Acepta solicitudes: </dt><dd className="inline">{businessProfile.accepts_requests ? "Sí" : "No"}</dd></div>
                  <div><dt className="inline font-bold text-ink">Vías de contacto: </dt><dd className="inline">{businessProfile.contact_preferences?.length ? businessProfile.contact_preferences.map(contactPreferenceLabel).join(", ") : "No indicadas"}</dd></div>
                  <div><dt className="inline font-bold text-ink">Confianza actual: </dt><dd className="inline">{businessProfile.trust_level === "collected" ? "No verificada" : businessProfile.trust_level}</dd></div>
                  <div><dt className="inline font-bold text-ink">Completitud: </dt><dd className="inline">{businessProfile.completeness_percent}%</dd></div>
                </dl>
              </details>
              <p className="mt-2 text-xs text-muted">Recibida: {dateLabel(businessProfile.created_at)}</p>
              <AdminNotes queue="business_profile" recordId={businessProfile.id} notes={notesFor("business_profile", businessProfile.id)} />
              <AdminStatusControl queue="business_profile" recordId={businessProfile.id} currentStatus={businessProfile.status} />
            </article>;
          }) : <p className="text-sm text-muted">No hay altas profesionales pendientes.</p>}
        </QueueSection>

        <QueueSection title="Publicaciones y bajas" count={submissions.length} Icon={Inbox}>
          <div className="rounded-2xl border border-line bg-white p-4 text-sm leading-6 text-slatecopy">
            <strong className="text-ink">Cómo gestionar las bajas</strong>
            <p className="mt-1">Comprueba la identidad y el alcance, anota la actuación y marca como Aprobada solo después de completar la eliminación o anonimización según el procedimiento. Cambiar el estado no borra la cuenta automáticamente.</p>
          </div>
          {submissions.length ? submissions.map((submission) => {
            const payload = recordPayload(submission.payload);
            const isAccountDeletion = submission.submission_type === "account_deletion";
            return <article key={submission.id} className="rounded-2xl border border-line bg-soft p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-ink">{isAccountDeletion ? "Solicitud de baja de cuenta" : payloadText(payload, "title", "Publicación sin título")}</strong><span className="chip">{moderationStatusLabel(submission.status)}</span></div>
              <div className="mt-2"><PriorityFlag visible={overdueSubmissions.some((item) => item.id === submission.id)} label="Más de 4 días laborables" /></div>
              <p className="mt-3 line-clamp-3 leading-6 text-slatecopy">{isAccountDeletion ? `Cuenta: ${payloadText(payload, "display_name", "Sin nombre público")}` : payloadText(payload, "description", "No se añadió una descripción.")}</p>
              <p className="mt-2 text-muted">{isAccountDeletion ? payloadText(payload, "email", "Email no disponible") : `${payloadText(payload, "category")} · ${payloadText(payload, "municipality")}`}</p>
              <details className="mt-4 rounded-xl border border-line bg-white p-3">
                <summary className="cursor-pointer font-bold text-ink">{isAccountDeletion ? "Ver datos de la solicitud" : "Ver datos de publicación"}</summary>
                <dl className="mt-3 grid gap-2 text-xs text-muted">
                  <div><dt className="inline font-bold text-ink">Tipo: </dt><dd className="inline">{submissionTypeLabel(submission.submission_type)}</dd></div>
                  {isAccountDeletion ? <>
                    <div><dt className="inline font-bold text-ink">Cuenta: </dt><dd className="inline">{payloadText(payload, "display_name", "Sin nombre público")}</dd></div>
                    <div><dt className="inline font-bold text-ink">Email: </dt><dd className="inline break-all">{payloadText(payload, "email", "No disponible")}</dd></div>
                    <div><dt className="inline font-bold text-ink">Origen: </dt><dd className="inline">{payloadText(payload, "requested_from", "Datos de cuenta")}</dd></div>
                    <div><dt className="inline font-bold text-ink">Referencia interna: </dt><dd className="inline break-all">{submission.id}</dd></div>
                  </> : <>
                    <div><dt className="inline font-bold text-ink">Centro: </dt><dd className="inline">{payloadText(payload, "center")}</dd></div>
                    <div><dt className="inline font-bold text-ink">Edad: </dt><dd className="inline">{payloadText(payload, "recommended_age")}</dd></div>
                    <div><dt className="inline font-bold text-ink">Precio: </dt><dd className="inline">{payloadText(payload, "price")}</dd></div>
                    <div><dt className="inline font-bold text-ink">Contacto: </dt><dd className="inline break-all">{payloadText(payload, "contact")}</dd></div>
                    <div><dt className="inline font-bold text-ink">Fuente: </dt><dd className="inline">{payloadText(payload, "source")}</dd></div>
                  </>}
                  {submission.review_notes ? <div><dt className="inline font-bold text-ink">Notas de revisión: </dt><dd className="inline">{submission.review_notes}</dd></div> : null}
                </dl>
              </details>
              <p className="mt-2 text-xs text-muted">{dateLabel(submission.created_at)}</p>
              <AdminNotes queue="submission" recordId={submission.id} notes={notesFor("submission", submission.id)} />
              <AdminStatusControl queue="submission" recordId={submission.id} currentStatus={submission.status} context={isAccountDeletion ? "account_deletion" : "publication"} />
            </article>;
          }) : <p className="text-sm text-muted">No hay publicaciones ni bajas pendientes.</p>}
        </QueueSection>

        <QueueSection title="Avisos e incidencias" count={feedback.length} Icon={Flag}>
          <div className="rounded-2xl border border-line bg-white p-4 text-sm leading-6 text-slatecopy">
            <strong className="text-ink">Cómo gestionar esta cola</strong>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Abre la incidencia y comprueba el mensaje y la ficha relacionada.</li>
              <li>Contacta con la persona si falta información.</li>
              <li>Márcala como Resuelta, Descartada o Archivada.</li>
            </ol>
          </div>
          {feedback.length ? feedback.map((item) => (
            <article key={item.id} className="rounded-2xl border border-line bg-soft p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-ink">{feedbackContextParts(item.context).title}</strong><span className="chip">{moderationStatusLabel(item.status)}</span></div>
              <div className="mt-2"><PriorityFlag visible={overdueFeedback.some((overdueItem) => overdueItem.id === item.id)} label="Más de 4 días laborables" /></div>
              <p className="mt-3 line-clamp-3 leading-6 text-slatecopy">{item.message}</p>
              <dl className="mt-3 grid gap-1 text-xs text-muted">
                <div><dt className="inline font-bold text-ink">Enviado por: </dt><dd className="inline break-all">{item.name || item.email || "Usuario no identificado"}{item.name && item.email ? ` · ${item.email}` : ""}</dd></div>
                <div><dt className="inline font-bold text-ink">Recibido: </dt><dd className="inline">{dateLabel(item.created_at)}</dd></div>
                {item.item_id ? <div><dt className="inline font-bold text-ink">Referencia: </dt><dd className="inline break-all">{item.item_id}</dd></div> : null}
              </dl>
              <Link href={`/admin/incidencias/${item.id}`} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-white px-4 py-2 font-bold text-ink hover:border-ink">
                Ver incidencia completa <ArrowRight size={16} aria-hidden />
              </Link>
              <AdminNotes queue="feedback" recordId={item.id} notes={notesFor("feedback", item.id)} />
              <AdminStatusControl queue="feedback" recordId={item.id} currentStatus={item.status} />
            </article>
          )) : <p className="text-sm text-muted">No hay avisos pendientes.</p>}
        </QueueSection>
      </div>

      <section className="card mt-5 p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle size={22} className="text-ink" aria-hidden />
            <h2 className="subsection-title text-ink">Fichas pendientes de actualización</h2>
          </div>
          <span className="chip">{staleTotal}</span>
        </div>
        <p className="mt-2 text-sm leading-6 text-muted">Fichas publicadas sin fecha de revisión o cuya última revisión supera 180 días. La alerta no cambia su visibilidad automáticamente.</p>
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {staleServices.map((service) => (
            <article key={`service-${service.id}`} className="rounded-2xl border border-line bg-soft p-4 text-sm">
              <strong className="text-ink">{service.title}</strong>
              <p className="mt-1 text-slatecopy">Servicio · {service.municipality}</p>
              <p className="mt-2 text-xs text-muted">Última revisión: {service.last_reviewed ? dateLabel(service.last_reviewed) : "No indicada"}</p>
            </article>
          ))}
          {staleCenters.map((center) => (
            <article key={`center-${center.id}`} className="rounded-2xl border border-line bg-soft p-4 text-sm">
              <strong className="text-ink">{center.name}</strong>
              <p className="mt-1 text-slatecopy">Centro · {center.municipality}</p>
              <p className="mt-2 text-xs text-muted">Última revisión: {center.last_reviewed ? dateLabel(center.last_reviewed) : "No indicada"}</p>
            </article>
          ))}
          {!staleTotal ? <p className="text-sm text-muted">No hay fichas que superen el umbral de revisión.</p> : null}
        </div>
      </section>

      <section className="card mt-5 p-5 md:p-6">
        <div className="flex items-center gap-3">
          <History size={22} className="text-ink" aria-hidden />
          <h2 className="subsection-title text-ink">Últimos cambios de estado</h2>
        </div>
        <p className="mt-2 text-sm leading-6 text-muted">Registro interno de las últimas acciones realizadas desde esta cola.</p>
        <div className="mt-5 grid gap-3">
          {audit.length ? audit.map((entry) => (
            <article key={entry.id} className="rounded-2xl border border-line bg-soft p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-ink">{queueLabel(entry.queue)}</strong>
                <span className="text-xs text-muted">{dateLabel(entry.changed_at)}</span>
              </div>
              <p className="mt-2 text-slatecopy"><span className="chip">{moderationStatusLabel(entry.previous_status)}</span> <span aria-hidden>→</span> <span className="chip">{moderationStatusLabel(entry.new_status)}</span></p>
              <details className="mt-3 text-xs text-muted">
                <summary className="cursor-pointer font-bold text-ink">Ver referencia técnica</summary>
                <p className="mt-2 break-all">Registro: {entry.record_id}</p>
                <p className="mt-1 break-all">Responsable: {entry.changed_by ? "Administrador de Tenlo" : "Sistema"}</p>
              </details>
            </article>
          )) : <p className="text-sm text-muted">Todavía no hay cambios de estado registrados.</p>}
        </div>
      </section>

      <section className="card mt-5 p-5 md:p-6">
        <div className="flex items-center gap-3">
          <Download size={22} className="text-ink" aria-hidden />
          <h2 className="subsection-title text-ink">Últimas exportaciones de datos</h2>
        </div>
        <p className="mt-2 text-sm leading-6 text-muted">Trazabilidad de descargas. El historial registra el ámbito y volumen, pero nunca copia el contenido exportado.</p>
        <div className="mt-5 grid gap-3">
          {exportAudit.length ? exportAudit.map((entry) => (
            <article key={entry.id} className="flex flex-col gap-1 rounded-2xl border border-line bg-soft p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
              <div><strong className="text-ink">{entry.export_scope === "admin_operation" ? "Operación del piloto" : "Portabilidad de cuenta"}</strong><p className="mt-1 text-xs text-muted">{entry.record_count} {entry.record_count === 1 ? "registro incluido" : "registros incluidos"}</p></div>
              <time className="text-xs text-muted" dateTime={entry.created_at}>{dateLabel(entry.created_at)}</time>
            </article>
          )) : <p className="text-sm text-muted">Todavía no se ha registrado ninguna exportación.</p>}
        </div>
      </section>
    </main>
  );
}
