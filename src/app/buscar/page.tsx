import { matchesKnownAge } from "@/lib/age-range";
import type { Metadata } from "next";
import Link from "next/link";
import Filters from "@/components/Filters";
import ListingCard from "@/components/ListingCard";
import LoadMoreGrid from "@/components/LoadMoreGrid";
import ResponsiveFilterPanel from "@/components/ResponsiveFilterPanel";
import SearchEventRecorder from "@/components/SearchEventRecorder";
import SaveSearchButton from "@/components/SaveSearchButton";
import ValidatedSearchForm from "@/components/ValidatedSearchForm";
import { loadDirectorySnapshot } from "@/lib/directory-repository";
import { categories, municipalities } from "@/lib/mock-data";
import { classifySearchIntent, healthSearchCriteria, sanitizeHealthSearchParams } from "@/lib/search-intent";
import { redirect } from "next/navigation";
import { trackingAttrs } from "@/lib/analytics";

type SearchParams = Record<string, string | string[] | undefined>;

function value(params: SearchParams, key: string) {
  const raw = params[key];
  return Array.isArray(raw) ? raw[0] : raw;
}

const keywordAliases: Record<string, string[]> = {
  profesor: ["profesor", "profesora", "clase", "clases", "apoyo", "academia"],
  profesores: ["profesor", "profesora", "clase", "clases", "apoyo", "academia"],
  matematicas: ["matematicas", "matemáticas", "mates"],
  mates: ["matematicas", "matemáticas", "mates"],
  canguro: ["canguro", "canguros", "babysitter", "cuidador"],
  cumpleanos: ["cumpleanos", "cumpleaños", "fiestas", "eventos", "sala"],
  tecnologia: ["tecnologia", "tecnología", "robotica", "robótica", "programacion", "programación"],
  psicologo: ["psicólogo", "psicóloga", "psicología", "psicólogos", "psicólogas"],
  psicologos: ["psicólogo", "psicóloga", "psicología", "psicólogos", "psicólogas"],
  logopeda: ["logopeda", "logopedas", "logopedia"],
  logopedas: ["logopeda", "logopedas", "logopedia"]
};

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function queryTokenGroups(query: string) {
  return normalize(query)
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => (keywordAliases[token] ?? [token]).map(normalize));
}

const availabilityAliases: Record<string, string[]> = {
  semana: ["esta semana", "semanal", "lunes", "martes", "miercoles", "jueves", "viernes"],
  tardes: ["tarde", "tardes"],
  "fin-semana": ["fin de semana", "sabado", "domingo"],
  plazas: ["plazas abiertas", "plazas disponibles", "inscripcion abierta"]
};

export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }): Promise<Metadata> {
  const resolvedSearchParams = await searchParams;
  const cat = value(resolvedSearchParams, "categoria");
  const mun = value(resolvedSearchParams, "municipio");
  const tag = value(resolvedSearchParams, "tag");

  let title = "Buscar recursos para familias en Madrid noroeste | Tenlo";
  const categoryLabel = categories.find((category) => category.id === cat)?.name ?? cat;
  if (healthSearchCriteria(tag, cat)) title = municipalities.some((municipality) => municipality.name === mun) ? `Salud y bienestar en ${mun} | Tenlo` : "Salud y bienestar para familias | Tenlo";
  else if (categoryLabel && mun) title = `${categoryLabel} en ${mun} | Tenlo`;
  else if (categoryLabel) title = `${categoryLabel} para familias | Tenlo`;
  else if (mun) title = `Recursos para familias en ${mun} | Tenlo`;
  else if (tag) title = classifySearchIntent(tag) === "health" ? "Salud y bienestar para familias | Tenlo" : `${tag} cerca del colegio | Tenlo`;

  return {
    title,
    description: "Filtra recursos por categoría, municipio, centro educativo, edad recomendada, precio y verificación.",
    alternates: { canonical: "/buscar" },
    openGraph: {
      title,
      description: "Resultados de búsqueda de Tenlo para servicios, centros y recursos familiares en Madrid noroeste.",
      url: "/buscar"
    }
  };
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const resolvedSearchParams = await searchParams;
  const rawCriteria = new URLSearchParams(Object.entries(resolvedSearchParams).flatMap(([key, raw]) => {
    const values = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
    return values.map((value): [string, string] => [key, value]);
  }));
  const safeHealthCriteria = sanitizeHealthSearchParams(rawCriteria);
  if (safeHealthCriteria) {
    // Canonicalize before rendering or analytics mount, also for old links.
    rawCriteria.sort();
    safeHealthCriteria.sort();
    if (rawCriteria.toString() !== safeHealthCriteria.toString()) redirect(`/buscar?${safeHealthCriteria}`);
  }
  const { listings, centers } = await loadDirectorySnapshot();
  const selected = {
    categoria: value(resolvedSearchParams, "categoria"),
    municipio: value(resolvedSearchParams, "municipio"),
    centro: value(resolvedSearchParams, "centro"),
    edad: value(resolvedSearchParams, "edad"),
    precio: value(resolvedSearchParams, "precio"),
    tipo: value(resolvedSearchParams, "tipo"),
    verificado: value(resolvedSearchParams, "verificado"),
    disponibilidad: value(resolvedSearchParams, "disponibilidad"),
    tag: value(resolvedSearchParams, "tag"),
    region: value(resolvedSearchParams, "region")
  };
  const searchId = value(resolvedSearchParams, "search_id");

  const [ageMin, ageMax] = selected.edad?.split("-").map(Number) ?? [];
  const filtered = listings.filter((listing) => {
    if (selected.categoria && listing.categoryId !== selected.categoria) return false;
    if (selected.municipio && listing.municipality !== selected.municipio) return false;
    if (selected.centro && listing.centerId !== selected.centro) return false;
    if (selected.tipo && ["publico", "concertado", "privado"].includes(selected.tipo)) {
      if (listing.publicationType !== "centro" || !centers.some((center) => center.id === listing.centerId && center.type === selected.tipo)) return false;
    } else if (selected.tipo && listing.publicationType !== selected.tipo) return false;
    if (selected.verificado === "1" && !listing.verified) return false;
    if (selected.tag) {
      const needleGroups = queryTokenGroups(selected.tag);
      const haystack = normalize([listing.title, listing.description, listing.categoryId, listing.municipality, listing.area, ...listing.tags].join(" "));
      if (!needleGroups.every((group) => group.some((needle) => haystack.includes(needle)))) return false;
    }
    if (selected.edad && typeof ageMin === "number" && typeof ageMax === "number") {
      if (!matchesKnownAge(listing, ageMin, ageMax)) return false;
    }
    if (selected.precio === "gratis" && listing.price !== 0 && !listing.priceLabel?.toLowerCase().includes("gratis")) return false;
    if (selected.precio === "25" && (listing.price === undefined || listing.price > 25)) return false;
    if (selected.precio === "75" && (listing.price === undefined || listing.price <= 25 || listing.price > 75)) return false;
    if (selected.precio === "mas-75" && (listing.price === undefined || listing.price <= 75)) return false;
    if (selected.disponibilidad) {
      const availabilityTerms = availabilityAliases[selected.disponibilidad] ?? [];
      const availabilityHaystack = normalize([listing.availability, ...listing.tags, ...Object.values(listing.details)].filter(Boolean).join(" "));
      if (!availabilityTerms.some((term) => availabilityHaystack.includes(normalize(term)))) return false;
    }
    return true;
  }).sort((first, second) => {
    if (selected.tag) {
      const term = normalize(selected.tag);
      const firstTitle = normalize(first.title);
      const secondTitle = normalize(second.title);
      const firstScore = firstTitle === term ? 0 : firstTitle.startsWith(term) ? 1 : firstTitle.includes(term) ? 2 : 3;
      const secondScore = secondTitle === term ? 0 : secondTitle.startsWith(term) ? 1 : secondTitle.includes(term) ? 2 : 3;
      if (firstScore !== secondScore) return firstScore - secondScore;
    }
    return first.title.localeCompare(second.title, "es", { sensitivity: "base" });
  });
  const providerResults = filtered.filter((listing) => listing.publicationType === "proveedor");
  const availableProviderCount = providerResults.filter((listing) => listing.acceptsRequests).length;
  const hasOnlyUnconfirmedProviders = providerResults.length > 0 && availableProviderCount === 0;
  const selectedCategoryLabel = categories.find((category) => category.id === selected.categoria)?.name;
  const hasSearchCriteria = Boolean(Object.values(selected).some(Boolean));
  // Match SearchEventRecorder’s existing intent gate before serializing results.
  const hasAnalyticsSearchIntent = Object.entries(selected).some(([key, value]) => key !== "region" && Boolean(value));

  return (
    <div className="section-shell">
      {hasAnalyticsSearchIntent ? (
        <SearchEventRecorder
          query={selected.tag}
          category={selected.categoria}
          municipality={selected.municipio}
          filters={selected}
          searchId={searchId}
          resultsCount={filtered.length}
          results={filtered.map((listing) => ({ id: listing.id, category: listing.categoryId, municipality: listing.municipality, isProvider: listing.publicationType === "proveedor", acceptsRequests: listing.acceptsRequests === true }))}
        />
      ) : null}
      <p className="label">Marketplace local moderado</p>
      <h1 className="page-title">{selected.region === "madrid" ? "Oferta para familias en Madrid" : "Buscar recursos"}</h1>
      <p className="lead">Encuentra publicaciones y servicios alrededor del centro, filtrados por zona y necesidades familiares no identificativas.</p>
      <p className="mt-2 text-sm text-muted">Busca por servicio o especialidad, sin escribir datos personales, síntomas ni información clínica de menores.{selected.categoria === "salud-bienestar" ? " Contacta directamente con la entidad para valorar la atención." : ""}</p>
      <ValidatedSearchForm className="card mt-8 grid gap-3 p-4 md:grid-cols-[1fr_0.72fr_0.72fr_auto]" message="Escribe qué buscas o selecciona una zona o categoría." trackingEvent="search_started" trackingPlacement="search_page">
        <label className="field-label">Qué buscas<input name="tag" defaultValue={selected.tag ?? ""} className="field font-normal placeholder:text-muted" placeholder="Actividad, servicio o nombre" /></label>
        <label className="field-label">Zona<select name="municipio" defaultValue={selected.municipio ?? ""} className="field font-normal"><option value="">Todas las zonas</option>{municipalities.map((municipality) => <option key={municipality.id} value={municipality.name}>{municipality.name}</option>)}</select></label>
        <label className="field-label">Categoría<select name="categoria" defaultValue={selected.categoria ?? ""} className="field font-normal"><option value="">Todas las categorías</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        <button className="btn-primary self-end" type="submit">Buscar</button>
      </ValidatedSearchForm>
      {selected.region === "madrid" ? (
        <div className="mt-6 flex flex-wrap gap-3">
          {municipalities.map((municipality) => (
            <Link key={municipality.id} href={`/buscar?municipio=${encodeURIComponent(municipality.name)}`} className="btn-secondary">
              {municipality.name}
            </Link>
          ))}
        </div>
      ) : null}
      <div className="mt-8 grid gap-6 lg:grid-cols-[300px_1fr]">
        <ResponsiveFilterPanel>
          <Filters selected={selected} centers={centers} />
        </ResponsiveFilterPanel>
        <section aria-labelledby="search-results-heading">
          <h2 id="search-results-heading" className="sr-only">Resultados de búsqueda</h2>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-semibold text-slatecopy">{filtered.length} resultado{filtered.length === 1 ? "" : "s"}</p>
            <details className="text-right text-xs text-muted">
              <summary className="cursor-pointer font-semibold text-ink underline underline-offset-4">Cómo se ordenan</summary>
              <p className="mt-2 max-w-md text-left leading-5">Primero se aplican tus filtros. Si escribes un término, aparecen antes las coincidencias en el nombre; después, el orden es alfabético. El plan comercial y el nivel de confianza no compran una mejor posición.</p>
            </details>
          </div>
          {hasSearchCriteria ? (
            <div className="mb-5">
              <SaveSearchButton category={selected.categoria} categoryLabel={selectedCategoryLabel} municipality={selected.municipio} query={selected.tag} />
            </div>
          ) : null}
          {selected.edad ? <p className="mb-4 text-sm text-muted">El filtro por edad solo incluye servicios con un intervalo documentado y centros por etapas educativas orientativas. Otras fichas pueden admitir esas edades; consulta sus condiciones sin este filtro.</p> : null}
          {hasOnlyUnconfirmedProviders ? (
            <div className="mb-4 rounded-2xl border border-line bg-soft p-4 text-sm leading-6 text-slatecopy" role="status">
              Hay opciones informativas, pero estos proveedores todavía no han confirmado que acepten solicitudes desde Tenlo. Puedes consultar sus fichas y canales públicos mientras completamos el piloto.
            </div>
          ) : null}
          {filtered.length > 0 ? (
            <LoadMoreGrid className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((listing, index) => <ListingCard key={listing.id} listing={listing} searchPosition={index + 1} />)}
            </LoadMoreGrid>
          ) : (
            <div className="card p-6 md:p-8">
              <h2 className="text-2xl font-semibold text-ink">Todavía no tenemos una opción que encaje</h2>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">Prueba a quitar algún filtro o cuéntanos qué necesitas. Las búsquedas sin resultados nos ayudan a decidir qué proveedores debemos incorporar.</p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <Link href="/buscar" className="btn-primary">Limpiar filtros</Link>
                <Link href="/contacto" className="btn-secondary" {...trackingAttrs("search_zero_results", { category: selected.categoria, municipality: selected.municipio, placement: "help_cta" })}>Pedir ayuda a Tenlo</Link>
                <Link href={`/sugerencias?context=provider_suggestion&location=${encodeURIComponent(selected.municipio ?? "")}&service=${encodeURIComponent(selected.categoria === "salud-bienestar" || classifySearchIntent(selected.tag) === "health" ? "salud-bienestar" : selected.tag ?? selected.categoria ?? "")}`} className="btn-secondary" {...trackingAttrs("provider_suggestion_started", { category: selected.categoria, municipality: selected.municipio })}>Proponer proveedor</Link>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
