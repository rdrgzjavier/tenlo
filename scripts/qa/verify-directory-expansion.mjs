import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import vm from "node:vm";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), "utf8");
async function moduleFrom(path, mocks = {}) {
  const { outputText } = ts.transpileModule(await read(path), { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true
  }});
  const exports = {};
  vm.runInNewContext(outputText, { exports, require: (id) => mocks[id] ?? require(id), Intl, Date, URLSearchParams, URL });
  return exports;
}
const taxonomy = await moduleFrom("src/lib/mock-data.ts", {
  "./display-labels": { centerTypeLabel: (type) => type }
});
assert.deepEqual(Array.from(taxonomy.municipalities, x => x.id), ["las-rozas", "majadahonda", "pozuelo", "boadilla"]);
const category = taxonomy.findCategory("salud-bienestar");
assert.equal(category.name, "Salud y bienestar");
assert.equal(taxonomy.categories.filter(x => x.id === category.id).length, 1);

// Deterministic fixtures live only in this test, never in the app or production.
const zones = Array.from(taxonomy.municipalities, x => x.name);
const health = Array.from({ length: 135 }, (_, n) => ({
  id: `test-service-${n}`, slug: `test-service-${n}`,
  title: `QA Psicología ${n}`, description: "Fixture de prueba", status: "published",
  categoryId: "salud-bienestar", publicationType: "proveedor", municipality: zones[n % zones.length],
  tags: ["Psicología", "Infantil"], area: zones[n % zones.length], details: {}
}));
const centers = Array.from({ length: 40 }, (_, n) => ({
  id: `test-center-${n}`, name: `QA Centro ${n}`, type: n % 2 ? "concertado" : "publico",
  municipality: zones[n % zones.length]
}));
const schools = centers.map(c => ({ id: `ficha-${c.id}`, slug: c.id, centerId: c.id, title: c.name,
  description: "Fixture", categoryId: "centros", status: "published", publicationType: "centro",
  municipality: c.municipality, area: c.municipality, tags: [], details: {}
}));
const snapshot = { listings: [...health, ...schools], centers, providers: [] };
let directory = snapshot;
const nextLink = ({ children, href }) => h("a", { href }, children);
const pass = ({ children }) => children;
const listingCard = ({ listing }) => h("article", { "data-qa-listing": listing.id }, listing.title);
const filters = (await moduleFrom("src/components/Filters.tsx", {
  "next/link": nextLink, "@/components/ValidatedSearchForm": pass, "@/lib/mock-data": taxonomy
})).default;
const view = (await moduleFrom("src/components/CategoryPageView.tsx", {
  "next/link": nextLink, "@/components/Filters": filters,
  "@/components/ListingCard": listingCard, "@/components/ResponsiveFilterPanel": pass
})).default;
const categoryRoute = await moduleFrom("src/app/categoria/[slug]/page.tsx", {
  "next/navigation": { notFound: () => { throw Error("not found"); } },
  "@/components/CategoryPageView": view, "@/lib/mock-data": taxonomy,
  "@/lib/directory-repository": { loadDirectorySnapshot: async () => directory }
});
const params = Promise.resolve({ slug: "salud-bienestar" });
assert(categoryRoute.generateStaticParams().some(p => p.slug === "salud-bienestar"));
const categoryHTML = renderToStaticMarkup(await categoryRoute.default({ params }));
assert.match(categoryHTML, /Salud y bienestar/);
assert.match(categoryHTML, /value="salud-bienestar" selected=""/);
assert.match(categoryHTML, /value="test-center-39"/);
assert.equal((categoryHTML.match(/data-qa-listing=/g) || []).length, health.length);
assert.doesNotMatch(categoryHTML, /data-qa-listing="ficha-/);
assert.equal((await categoryRoute.generateMetadata({ params })).robots.index, true);
directory = { ...snapshot, listings: schools };
const emptyHTML = renderToStaticMarkup(await categoryRoute.default({ params }));
assert.match(emptyHTML, /Estamos revisando recursos/);
assert.equal((await categoryRoute.generateMetadata({ params })).robots.index, false);
directory = snapshot;

const age = await moduleFrom("src/lib/age-range.ts");
const intents = await moduleFrom("src/lib/search-intent.ts");
const searchRoute = await moduleFrom("src/app/buscar/page.tsx", {
  "next/link": nextLink, "next/navigation": { redirect: url => { throw Error(`Redirect: ${url}`); } },
  "@/components/Filters": filters, "@/components/ListingCard": listingCard,
  "@/components/LoadMoreGrid": pass, "@/components/ResponsiveFilterPanel": pass,
  "@/components/SearchEventRecorder": () => null, "@/components/SaveSearchButton": () => null,
  "@/components/ValidatedSearchForm": pass, "@/lib/directory-repository": { loadDirectorySnapshot: async () => directory },
  "@/lib/mock-data": taxonomy, "@/lib/analytics": { trackingAttrs: () => ({}) },
  "@/lib/age-range": age, "@/lib/search-intent": intents
});
const renderSearch = async searchParams => renderToStaticMarkup(await searchRoute.default({ searchParams: Promise.resolve(searchParams) }));
const all = await renderSearch({ categoria: "salud-bienestar" });
assert.match(all, /135 resultados/);
assert.equal((all.match(/data-qa-listing=/g) || []).length, health.length, "Los resultados no se deben recortar antes del control Cargar más");
const specific = await renderSearch({ categoria: "salud-bienestar", municipio: zones[0], tag: "psicologia" });
await assert.rejects(() => renderSearch({ tag: "psicólogo QA_PRIVATE_MARKER", municipio: zones[0] }), error => error.message.includes("categoria=salud-bienestar") && error.message.includes("tag=psicologia") && !error.message.includes("QA_PRIVATE_MARKER"));
const sanitized = intents.sanitizeHealthSearchParams(new URLSearchParams("tag=logopeda+QA_PRIVATE_MARKER&unexpected=QA_PRIVATE_MARKER"));
assert.equal(sanitized.toString(), "categoria=salud-bienestar&tag=logopedia");
assert.equal(intents.sanitizeHealthSearchParams(new URLSearchParams("tag=natacion")), null);
assert.equal(intents.healthAnalyticsUrl("https://tenlo.es/buscar?tag=logopeda+QA_PRIVATE_MARKER"), "https://tenlo.es/buscar");
assert.equal(intents.healthAnalyticsUrl("https://tenlo.es/buscar?tag=natacion"), undefined);
assert.equal((specific.match(/data-qa-listing=/g) || []).length, health.filter(s => s.municipality === zones[0]).length);
assert.doesNotMatch(specific, /data-qa-listing="ficha-/);
const schoolsHTML = await renderSearch({ categoria: "centros", tipo: "publico" });
assert.equal((schoolsHTML.match(/data-qa-listing=/g) || []).length, 20);
assert.match(schoolsHTML, /value="test-center-39"/);
assert.match(await read("src/app/centros/page.tsx"), /name="categoria" value="centros"/);
const grid = await read("src/components/LoadMoreGrid.tsx");
assert.match(grid, /visible < items.length/);
assert.match(grid, /Math.min\(value \+ step, items.length\)/);

const localRoute = await moduleFrom("src/app/[municipio]/[categoria]/page.tsx", {
  "next/navigation": { notFound: () => { throw Error("not found"); } },
  "@/components/Breadcrumbs": () => null, "@/components/ListingCard": listingCard,
  "@/components/JsonLd": () => null, "@/lib/mock-data": taxonomy,
  "@/lib/directory-repository": { loadDirectorySnapshot: async () => directory }
});
const localParams = Promise.resolve({ municipio: "las-rozas", categoria: "salud-bienestar" });
const localHTML = renderToStaticMarkup(await localRoute.default({ params: localParams }));
assert.equal((localHTML.match(/data-qa-listing=/g) || []).length, health.filter(s => s.municipality === zones[0]).length);
assert.equal((await localRoute.generateMetadata({ params: localParams })).robots.index, true);
const sitemap = await moduleFrom("src/app/sitemap.ts", {
  "@/lib/mock-data": taxonomy, "@/lib/site": { siteConfig: { currentDomain: "https://tenlo.es" } },
  "@/lib/directory-repository": { loadDirectorySnapshot: async () => directory }
});
assert.equal(sitemap.dynamic, "force-dynamic", "Sitemap público se genera a partir del catálogo vigente en cada petición");
assert.equal(sitemap.revalidate, undefined, "No volver a prerenderizar el XML con un catálogo antiguo");
assert.equal(categoryRoute.revalidate, 3600);
assert.equal(localRoute.revalidate, 3600);
// Simulate a change in the public catalog without a deployment. Verify both the
// individual canonical URLs and all five category/locality entry points.
directory = { ...snapshot, listings: schools };
assert.equal((await localRoute.generateMetadata({ params: localParams })).robots.index, false);
const before = new Set((await sitemap.default()).map(row => row.url));
assert(!before.has("https://tenlo.es/categoria/salud-bienestar"));
const newServices = health.slice(0, zones.length);
const newProviders = newServices.map(service => ({ id: service.id }));
directory = { ...snapshot, providers: newProviders, listings: [...schools, ...newServices.map(service => ({ ...service, canonicalPath: `/servicios/${service.id}` }))] };
const after = Array.from(await sitemap.default(), row => row.url);
const guideUrls = ["https://tenlo.es/categoria/salud-bienestar", ...Array.from(taxonomy.municipalities, zone => `https://tenlo.es/${zone.slug}/salud-bienestar`)];
for (const url of guideUrls) assert(after.includes(url) && !before.has(url));
for (const service of newServices) {
  const canonical = `https://tenlo.es/servicios/${service.id}`;
  assert(after.includes(canonical) && !before.has(canonical));
  assert(!after.includes(`https://tenlo.es/anuncios/${service.slug}`));
}
assert.equal(new Set(after).size, after.length, "El sitemap no debe contener duplicados");
directory = { ...snapshot, listings: schools };
const removed = new Set((await sitemap.default()).map(row => row.url));
for (const service of newServices) assert(!removed.has(`https://tenlo.es/servicios/${service.id}`));
for (const url of guideUrls) assert(!removed.has(url));

const template = await moduleFrom("src/lib/provider-profile-template.ts", { "./age-range": age });
const support = { category: "Apoyo familiar", businessName: "QA Orientación", tags: ["Orientación"], municipality: zones[0], serviceArea: zones[0] };
const mental = { ...support, category: "Psicología infantil" };
assert.equal(template.providerTemplateLabel(support), "Apoyo y orientación familiar");
assert.equal(template.providerTemplateLabel({ ...support, tags: ["Psicología"] }), "Apoyo y orientación familiar");
assert.equal(template.providerTemplateLabel(mental), "Salud mental y bienestar familiar");
assert(!template.providerProfileSections(support).some(section => section.fields.some(field => field.label === "Colegiación o acreditación")));
assert.match(await read("src/app/page.tsx"), /name: "Salud y bienestar", href: "\/categoria\/salud-bienestar"/);
assert.match(await read("src/components/ValidatedSearchForm.tsx"), /tag.value = health.tag \?\? ""/);
assert.match(await read("src/components/SaveSearchButton.tsx"), /const safeParams = healthParams \?\? searchParams/);
assert.match(await read("src/components/SearchEventRecorder.tsx"), /const safeQuery = healthSearch \? null : privacySafeQuery\(query\)/);
console.log("PASS: categorías, menú, 135 recursos, filtro de centro real, categoría local, sitemap, noindex vacío y privacidad básica de búsqueda sanitaria.");
