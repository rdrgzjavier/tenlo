import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { ExternalLink, Mail, Phone } from "lucide-react";
import AnalyticsViewEvent from "@/components/AnalyticsViewEvent";
import { TrustBadge } from "@/components/Badge";
import Breadcrumbs from "@/components/Breadcrumbs";
import FavoriteButton from "@/components/FavoriteButton";
import ImageWithFallback from "@/components/ImageWithFallback";
import InformationTraceability from "@/components/InformationTraceability";
import JsonLd from "@/components/JsonLd";
import LocationCard from "@/components/LocationCard";
import ShareButton from "@/components/ShareButton";
import { trackingAttrs } from "@/lib/analytics";
import { loadDirectorySnapshot } from "@/lib/directory-repository";
import { schoolProfileCanonical } from "@/lib/school-canonical";
import { centerTypeLabel, religiousCharacterLabel, uniqueDisplayTags } from "@/lib/display-labels";

// The public catalog changes independently of app deployments.
export const revalidate = 3600;

const centerFallbackImage = "https://images.pexels.com/photos/5212320/pexels-photo-5212320.jpeg?auto=compress&cs=tinysrgb&w=1600";

export async function generateStaticParams() {
  const { centers } = await loadDirectorySnapshot();
  return centers.map((center) => ({ slug: center.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const { centers } = await loadDirectorySnapshot();
  const center = centers.find((item) => item.id === slug || item.slug === slug);
  if (!center) return { title: "Centro educativo | Tenlo" };
  const canonical = schoolProfileCanonical(center);
  return {
    title: `${center.name} en ${center.municipality} | Tenlo`,
    alternates: { canonical },
    description: `${center.name} en ${center.municipality}: ${centerTypeLabel(center.type).toLowerCase()}, ${center.stages.join(", ")}. Consulta su ubicación, datos de contacto y oferta educativa.`
  };
}

export default async function CenterDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { centers, listings } = await loadDirectorySnapshot();
  const center = centers.find((item) => item.id === slug || item.slug === slug);
  if (!center) notFound();
  if (slug !== center.slug) permanentRedirect(schoolProfileCanonical(center));
  const listing = listings.find((item) => item.canonicalPath === schoolProfileCanonical(center));

  const centerUrl = center.website?.startsWith("http") ? center.website : undefined;
  const centerEmail = center.email.includes("@") ? center.email : undefined;
  const quickLinks = ["Uniformes", "Puertas abiertas", "Becas", "Extraescolares", "Admisiones"];
  const typeLabel = centerTypeLabel(center.type);
  const religiousLabel = religiousCharacterLabel(center.religiousCharacter);
  const visibleTags = uniqueDisplayTags(center.tags, [typeLabel, religiousLabel]);

  return (
    <div className="page py-10">
      <AnalyticsViewEvent event="center_profile_viewed" params={{ center_id: center.id, category: "centros", municipality: center.municipality, trust_level: center.trustLevel }} />
      <Breadcrumbs items={[{ label: "Centros", href: "/centros" }, { label: center.name }]} />
      <JsonLd data={{
        "@context": "https://schema.org",
        "@type": "EducationalOrganization",
        name: center.name,
        description: center.description,
        address: cleanValue(center.address),
        areaServed: center.municipality,
        telephone: cleanValue(center.phone),
        email: centerEmail,
        url: centerUrl
      }} />

      <ImageWithFallback src={center.image} fallbackSrc={centerFallbackImage} alt={`Imagen ilustrativa para ${center.name}`} className="aspect-[16/7] w-full rounded-2xl border border-line object-cover" illustrative wrapperClassName="mb-6" />

      <div className="mt-4 flex items-start gap-3">
        <h1 className="detail-title text-ink">{center.name}</h1>
      </div>
      <p className="mt-3 max-w-3xl text-lg leading-8 text-slatecopy">{center.description}</p>

      <div className="mt-5 flex flex-wrap gap-2">
        <TrustBadge level={center.trustLevel} />
        <span className="rounded-full bg-soft px-3 py-1 text-xs font-semibold text-slatecopy">{typeLabel}</span>
        {religiousLabel ? <span className="rounded-full bg-soft px-3 py-1 text-xs font-semibold text-slatecopy">{religiousLabel}</span> : null}
        {visibleTags.map((tag) => <span key={tag} className="rounded-full bg-soft px-3 py-1 text-xs font-semibold text-slatecopy">{tag}</span>)}
      </div>

      <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {quickLinks.map((item) => (
          <Link key={item} href={`/buscar?centro=${center.id}`} className="inline-flex min-h-14 items-center justify-center rounded-2xl border border-ink bg-ink/5 px-4 py-3 text-center text-sm font-bold text-ink shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-ink hover:text-white hover:shadow-lift focus:outline-none focus:ring-2 focus:ring-ink focus:ring-offset-2 active:translate-y-0">
            {item}
          </Link>
        ))}
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="grid gap-5">
          <LocationCard name={center.name} municipality={center.municipality} address={center.address} itemId={center.id} itemType="center" />
          <InfoBlock title="Contacto" items={[
            ["Web oficial", centerUrl ? center.website : "No indicado"],
            ["Email", centerEmail ? center.email : "No indicado"],
            ["Teléfono", cleanValue(center.phone)]
          ]} />
          <InfoBlock title="Oferta educativa" items={[
            ["Etapas", center.stages.join(", ") || "No consta"],
            ["Idiomas", center.languages.join(", ") || "Pendiente de verificar"],
            ["Servicios", center.services.join(", ") || "Pendiente de verificar"]
          ]} />
          <InformationTraceability
            sourceName={center.source}
            sourceUrl={center.sourceUrl}
            lastReviewed={center.lastReviewed}
            verificationStatus={center.verificationStatus}
            trustLevel={center.trustLevel}
            correctionHref={`/sugerencias?context=centro&item=${center.slug}`}
          />
        </section>

        <aside className="card h-fit p-6">
          <h2 className="subsection-title text-ink">Contactar con el centro</h2>
          <p className="mt-2 text-sm leading-6 text-muted">Utiliza los datos públicos del centro y evita compartir información sensible de menores.</p>
          {cleanValue(center.phone) !== "No indicado" ? (
            <a href={`tel:${center.phone.replace(/\s/g, "")}`} className="btn-primary mt-5 w-full" {...trackingAttrs("contact_phone_clicked", { item: center.id, type: "center", category: "centros", municipality: center.municipality })}><Phone size={16} /> Llamar</a>
          ) : null}
          {centerUrl ? (
            <a href={centerUrl} target="_blank" rel="noreferrer" className="btn-secondary mt-3 w-full" {...trackingAttrs("contact_web_clicked", { item: center.id, type: "center", category: "centros", municipality: center.municipality })}><ExternalLink size={16} /> Web oficial</a>
          ) : null}
          {centerEmail ? (
            <a href={`mailto:${centerEmail}`} className="btn-secondary mt-3 w-full" {...trackingAttrs("contact_email_clicked", { item: center.id, type: "center", category: "centros", municipality: center.municipality })}><Mail size={16} /> Email</a>
          ) : null}
          {listing ? <>
            <Link href={`/solicitar?item=${listing.slug}`} className="btn-secondary mt-3 w-full" {...trackingAttrs("contact_started", { item: listing.id, type: "listing", category: "centros", municipality: center.municipality })}>Contactar mediante Tenlo</Link>
            <FavoriteButton category="centros" className="btn-secondary mt-3 w-full" label="Guardar favorito" municipality={center.municipality} targetId={listing.id} showLabel />
            <Link href={`/sugerencias?context=report_listing&item=${listing.slug}`} className="btn-secondary mt-3 w-full">Reportar publicación</Link>
          </> : null}
          <ShareButton category="centros" className="btn-secondary mt-3 w-full" itemId={center.id} itemType="center" municipality={center.municipality} title={center.name} />
          <div className="my-5 border-t border-line" />
          <h2 className="subsection-title text-ink">¿Representas este centro?</h2>
          <p className="mt-2 text-sm leading-6 text-muted">Si representas este centro, puedes corregir datos, aportar una imagen oficial o solicitar que el equipo de Tenlo valide la ficha.</p>
          <Link href={`/validar-ficha?tipo=centro&id=${center.slug}`} className="btn-primary mt-5 w-full" {...trackingAttrs("claim_started", { item: center.id, type: "center" })}>Gestionar esta ficha</Link>
        </aside>
      </div>
    </div>
  );
}

function InfoBlock({ title, items }: { title: string; items: string[][] }) {
  return (
    <section className="card p-6">
      <h2 className="subsection-title text-ink">{title}</h2>
      <dl className="mt-5 grid gap-4 sm:grid-cols-2">
        {items.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-line bg-soft p-4">
            <dt className="label">{label}</dt>
            <dd className="mt-2 break-words text-sm font-semibold text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function cleanValue(value?: string) {
  if (!value || value.toLowerCase().includes("pendiente")) return "No indicado";
  return value;
}
