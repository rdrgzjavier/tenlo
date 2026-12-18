import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ClipboardCheck } from "lucide-react";
import PrivateAreaUnavailable from "@/components/PrivateAreaUnavailable";
import RequestOutcomeFeedback from "@/components/RequestOutcomeFeedback";
import ResponseViewedTracker from "@/components/ResponseViewedTracker";
import { listings } from "@/lib/mock-data";
import { createSupabaseServerClient, hasSupabaseServerConfig } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mis solicitudes | Tenlo",
  description: "Consulta el estado de las solicitudes enviadas desde Tenlo."
};

const statusLabels: Record<string, string> = {
  submitted: "Enviada",
  delivered: "Entregada",
  viewed: "Vista por el proveedor",
  responded: "Respondida",
  declined: "Sin disponibilidad",
  alternative_requested: "Alternativa solicitada",
  alternative_offered: "Alternativa disponible",
  closed: "Cerrada"
};

const statusExplanations: Record<string, string> = {
  submitted: "Tenlo ha recibido tu solicitud y la está revisando.",
  delivered: "La solicitud ya se ha trasladado al proveedor.",
  viewed: "El proveedor ha consultado la solicitud.",
  responded: "Hay una respuesta disponible.",
  declined: "El proveedor no tiene disponibilidad para esta solicitud.",
  alternative_requested: "Estamos buscando otra opción adecuada.",
  alternative_offered: "Tenlo ha localizado una posible alternativa.",
  closed: "El seguimiento de esta solicitud ha finalizado."
};

export default async function RequestsPage() {
  if (!hasSupabaseServerConfig()) return <PrivateAreaUnavailable />;

  const supabase = await createSupabaseServerClient();
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) redirect("/login?next=/solicitudes");

  const [requestsResult, feedbackResult] = await Promise.all([
    supabase.from("connection_requests").select("id,target_id,category_id,municipality,status,provider_notified_at,provider_response_summary,alternative_summary,last_family_update_at,created_at").eq("family_id", authData.user.id).order("created_at", { ascending: false }),
    supabase.from("connection_feedback").select("request_id,useful,outcome").eq("family_id", authData.user.id)
  ]);
  if (requestsResult.error || !requestsResult.data) {
    return (
      <div className="section-shell">
        <p className="label">Área personal</p>
        <h1 className="page-title">Mis solicitudes</h1>
        <div role="alert" className="mt-6 max-w-2xl rounded-2xl border border-coral/30 bg-coral/10 p-4 text-sm text-slatecopy">
          <p className="font-semibold">No hemos podido cargar tus solicitudes.</p>
          <p className="mt-1">Recarga esta página antes de volver a enviar una solicitud.</p>
        </div>
      </div>
    );
  }
  const requests = requestsResult.data;
  const feedbackUnavailable = Boolean(feedbackResult.error);
  const feedbackByRequest = new Map((feedbackResult.data ?? []).map((item) => [item.request_id, item]));
  const hasRequests = Boolean(requests?.length);

  return (
    <div className="section-shell">
      <p className="label">Área personal</p>
      <h1 className="page-title">Mis solicitudes</h1>
      <p className="lead max-w-4xl">Aquí podrás seguir el estado de los contactos iniciados dentro de Tenlo.</p>
      {feedbackUnavailable && hasRequests ? (
        <p role="alert" className="mt-6 rounded-2xl border border-coral/30 bg-coral/10 p-4 text-sm text-slatecopy">
          Puedes leer tus solicitudes y respuestas, pero no hemos podido cargar las valoraciones. Recarga la página para volver a intentarlo.
        </p>
      ) : null}
      {hasRequests ? (
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {requests?.map((request) => {
            const listing = listings.find((item) => item.id === request.target_id);
            const feedback = feedbackByRequest.get(request.id);
            const canReportOutcome = ["responded", "declined", "alternative_offered", "closed"].includes(request.status);
            return (
              <article key={request.id} className="card p-5">
                {request.provider_response_summary || request.alternative_summary ? <ResponseViewedTracker requestId={request.id} status={request.status} hasResponse={Boolean(request.provider_response_summary)} hasAlternative={Boolean(request.alternative_summary)} /> : null}
                <span className="chip">{statusLabels[request.status] ?? request.status}</span>
                <h2 className="mt-4 text-lg font-bold text-slatecopy">{listing?.title ?? "Solicitud de información"}</h2>
                <p className="mt-2 text-sm text-muted">{request.municipality ?? listing?.municipality ?? "Zona pendiente"}</p>
                <p className="mt-3 text-sm leading-6 text-slatecopy">{statusExplanations[request.status] ?? "Estamos revisando el estado de la solicitud."}</p>
                {request.provider_response_summary ? <div className="mt-4 rounded-2xl border border-line bg-soft p-4"><p className="text-xs font-bold uppercase tracking-wide text-muted">Respuesta</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slatecopy">{request.provider_response_summary}</p></div> : null}
                {request.alternative_summary ? <div className="mt-3 rounded-2xl border border-ink/20 bg-ink/5 p-4"><p className="text-xs font-bold uppercase tracking-wide text-ink">Alternativa de Tenlo</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slatecopy">{request.alternative_summary}</p></div> : null}
                {request.last_family_update_at ? <p className="mt-3 text-xs text-muted">Última actualización: {new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short" }).format(new Date(request.last_family_update_at))}</p> : null}
                <p className="mt-3 text-xs text-muted">Enviada el {new Intl.DateTimeFormat("es-ES", { dateStyle: "medium" }).format(new Date(request.created_at))}</p>
                {canReportOutcome && !feedbackUnavailable ? <RequestOutcomeFeedback requestId={request.id} initialUseful={feedback?.useful} initialOutcome={feedback?.outcome} /> : null}
                {listing ? <Link href={`/anuncios/${listing.slug}`} className="btn-secondary mt-5 w-full">Ver ficha</Link> : null}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="mt-8 max-w-2xl rounded-[24px] border border-line bg-panel p-8 text-center shadow-soft">
          <ClipboardCheck className="mx-auto text-ink" size={32} aria-hidden />
          <h2 className="mt-4 text-2xl font-bold text-slatecopy">Todavía no tienes solicitudes</h2>
          <p className="mt-3 text-sm leading-6 text-muted">Cuando contactes con un centro o servicio desde su ficha, podrás seguirlo aquí.</p>
          <Link href="/buscar" className="btn-primary mt-6">Buscar opciones</Link>
        </div>
      )}
    </div>
  );
}
