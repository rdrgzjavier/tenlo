import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

const [loginRegistration, passwordRecovery, passwordReset, accountSettings, profilePreferences, logoutButton, internalAnalyticsControl, consentBanner, consentSettings, consentMode, consentLibrary, analyticsLibrary, directoryEventRoute, invitationSetup, turnstileChallenge, providerSections, servicePage, centerPage, performanceReport, providerReport, providerRequestsPage, providerPrivateReport, providerProfilePage, connectionWorkflow, searchPage, savedSearchPage, savedSearchButton, providerSuggestionForm, claimForm, adminPage, validatedSearchForm, usersReport, demandReport, adminExport, accountExport, providerSuggestionRoute, feedbackRoute, adminStatusControl, adminStatusRoute] = await Promise.all([
  read("src/components/LoginRegistration.tsx"),
  read("src/components/PasswordRecoveryRequest.tsx"),
  read("src/components/PasswordResetForm.tsx"),
  read("src/components/AccountSettings.tsx"),
  read("src/lib/profile-preferences.ts"),
  read("src/components/LogoutButton.tsx"),
  read("src/components/InternalAnalyticsControl.tsx"),
  read("src/components/ConsentBanner.tsx"),
  read("src/components/CookieSettingsButton.tsx"),
  read("src/components/ConsentMode.tsx"),
  read("src/lib/consent.ts"),
  read("src/lib/analytics.ts"),
  read("src/app/api/analytics/directory-event/route.ts"),
  read("src/components/InvitationSetupForm.tsx"),
  read("src/components/TurnstileChallenge.tsx"),
  read("src/components/ProviderProfileSections.tsx"),
  read("src/app/servicios/[id]/page.tsx"),
  read("src/app/centros/[slug]/page.tsx"),
  read("src/app/admin/rendimiento/page.tsx"),
  read("src/app/admin/proveedores/page.tsx"),
  read("src/app/solicitudes-profesionales/page.tsx"),
  read("src/app/rendimiento-profesional/page.tsx"),
  read("src/app/mi-ficha-profesional/page.tsx"),
  read("src/components/ConnectionWorkflow.tsx"),
  read("src/app/buscar/page.tsx"),
  read("src/app/busquedas-guardadas/page.tsx"),
  read("src/components/SaveSearchButton.tsx"),
  read("src/components/ProviderSuggestionForm.tsx"),
  read("src/components/ClaimProfileForm.tsx"),
  read("src/app/admin/page.tsx"),
  read("src/components/ValidatedSearchForm.tsx"),
  read("src/app/admin/usuarios/page.tsx"),
  read("src/app/admin/demanda/page.tsx"),
  read("src/app/api/admin/export/route.ts"),
  read("src/app/api/account/export/route.ts"),
  read("src/app/api/provider-suggestion/route.ts"),
  read("src/app/api/feedback/route.ts"),
  read("src/components/AdminStatusControl.tsx"),
  read("src/app/api/admin/status/route.ts")
]);

const checks = [
  [loginRegistration.includes('autoComplete="current-password"'), "El acceso debe identificar la contraseña actual para gestores de contraseñas."],
  [(loginRegistration.match(/autoComplete="new-password"/g) || []).length >= 2, "El registro debe identificar ambos campos de contraseña nueva."],
  [loginRegistration.includes('name="registration_middle_name"') && loginRegistration.includes('failure_reason: "honeypot_filled"'), "El registro debe conservar la primera barrera antiabuso medible."],
  [loginRegistration.includes("captchaToken: loginCaptchaToken") && loginRegistration.includes("captchaToken: registerCaptchaToken"), "Acceso y registro deben enviar el token CAPTCHA cuando esté configurado."],
  [loginRegistration.includes('NEXT_PUBLIC_GOOGLE_AUTH_ENABLED !== "false"') && loginRegistration.includes("process.env.NEXT_PUBLIC_SITE_URL ?? window.location.origin"), "Google OAuth debe mostrarse salvo desactivación explícita y volver al dominio oficial configurado."],
  [passwordRecovery.includes("captchaToken: captchaToken"), "La recuperación debe enviar el token CAPTCHA cuando esté configurado."],
  [passwordRecovery.includes("Abre el mensaje más reciente de Tenlo.") && passwordRecovery.includes("toca los tres puntos dentro del mensaje para ver el enlace"), "La confirmación de recuperación explica cómo mostrar un mensaje oculto en Gmail."],
  [turnstileChallenge.includes("NEXT_PUBLIC_TURNSTILE_SITE_KEY") && turnstileChallenge.includes("challenges.cloudflare.com/turnstile"), "Turnstile debe permanecer opcional y usar el servicio oficial."],
  [(passwordReset.match(/autoComplete="new-password"/g) || []).length >= 2, "El restablecimiento debe identificar ambos campos de contraseña nueva."],
  [passwordReset.includes('type={showPassword ? "text" : "password"}') && passwordReset.includes('type={showConfirmation ? "text" : "password"}') && passwordReset.includes('aria-controls="new-password" aria-pressed={showPassword}') && passwordReset.includes('aria-controls="new-password-confirmation" aria-pressed={showConfirmation}'), "El restablecimiento permite mostrar cada contraseña por separado, con controles accesibles."],
  [accountSettings.includes('autoComplete="current-password"'), "El área personal debe identificar la contraseña actual."],
  [(accountSettings.match(/autoComplete="new-password"/g) || []).length >= 2, "El área personal debe identificar ambos campos de contraseña nueva."],
  [accountSettings.includes("passwordAccessEnabled ?") && accountSettings.includes("Esta cuenta no utiliza una contraseña de Tenlo") && accountSettings.includes("Continuar con Google"), "Las cuentas OAuth no deben mostrar un cambio de contraseña imposible."],
  [accountSettings.includes("Google y contraseña") && accountSettings.includes("googleAccessEnabled"), "Las cuentas con identidades vinculadas deben mostrar todos sus métodos de acceso."],
  [loginRegistration.includes("profileInterestOptions") && loginRegistration.includes("interests,") && accountSettings.includes("Guardar intereses"), "El registro debe recoger intereses opcionales y permitir modificarlos desde Datos de cuenta."],
  [profilePreferences.includes("sanitizeProfileInterests") && profilePreferences.includes("allowedInterestIds") && accountSettings.includes("no sustituyen tu consentimiento de marketing"), "Los intereses deben limitarse a valores canónicos privados y permanecer separados del consentimiento comercial."],
  [logoutButton.includes("supabase.auth.signOut()") && logoutButton.includes('router.replace("/")') && logoutButton.includes("Cerrar sesión"), "El área personal debe ofrecer un cierre de sesión visible y completo."],
  [internalAnalyticsControl.includes("tenlo_internal_traffic") && analyticsLibrary.includes("!isInternalAnalyticsTraffic()") && directoryEventRoute.includes("excluded: true"), "La exclusión de tráfico interno debe bloquear analítica en cliente y servidor."],
  [directoryEventRoute.includes('tenlo_analytics_consent=accepted') && directoryEventRoute.includes('.from("directory_events").insert(events)'), "La persistencia propia debe exigir consentimiento y limitarse a INSERT bajo RLS."],
  [consentBanner.includes('choose("rejected")') && consentBanner.includes('choose("accepted")'), "El consentimiento debe permitir rechazar o aceptar la analítica sin publicidad."],
  [consentBanner.includes("Configurar") && consentBanner.includes("Guardar selección") && consentBanner.includes("Permitir cookies analíticas"), "La primera capa debe ofrecer configuración directa y el panel debe guardar una selección granular."],
  [consentSettings.includes("Estado actual") && consentSettings.includes("analyticsConsentChangedEvent"), "El gestor debe mostrar y actualizar la preferencia de consentimiento vigente."],
  [consentMode.includes('readAnalyticsConsent() === "accepted"') && consentMode.includes('analytics_storage: analyticsGranted ? "granted" : "denied"'), "GTM y GA4 deben permanecer denegados hasta recibir consentimiento estadístico."],
  [consentMode.includes("window.__tenloAnalyticsReady = true") && analyticsLibrary.includes("window.__tenloAnalyticsReady === true"), "Los eventos de producto deben esperar a que la etiqueta base de GA4 esté preparada."],
  [analyticsLibrary.includes("send_to: ga4MeasurementId") && analyticsLibrary.includes("NEXT_PUBLIC_GA4_MEASUREMENT_ID"), "Los eventos centrales deben indicar explícitamente el destino GA4 para no depender del enrutado interno de GTM."],
  [validatedSearchForm.includes("pushNavigationTrackingEvent") && analyticsLibrary.includes("pendingNavigationEventKey") && analyticsLibrary.includes("flushPendingNavigationTrackingEvent"), "Los eventos que navegan deben conservarse temporalmente y vaciarse una sola vez cuando GA4 esté preparado en el destino."],
  [consentLibrary.includes("Max-Age=31536000") && consentLibrary.includes("SameSite=Lax; Secure") && consentLibrary.includes('name === "_ga"'), "La preferencia propia debe ser limitada, segura y retirar cookies de GA al rechazar."],
  [(invitationSetup.match(/autoComplete="new-password"/g) || []).length >= 2, "La activación de invitaciones debe identificar ambos campos de contraseña nueva."],
  [providerSections.includes("href={`tel:${phone}`}"), "La información específica del proveedor debe permitir llamar."],
  [servicePage.includes("href={`tel:${provider.phone.replace(/\\s/g, \"\")}`}"), "La ficha de servicio debe permitir llamar."],
  [centerPage.includes("href={`tel:${center.phone.replace(/\\s/g, \"\")}`}"), "La ficha de centro debe permitir llamar."],
  [performanceReport.includes('{ name: "claim", label: "Reclamación"') && performanceReport.includes('.select("id,external_key,claim_status")'), "El informe de rendimiento debe filtrar por reclamación usando el estado privado de la ficha."],
  [performanceReport.includes("analyticsAvailable ? totalImpressions") && performanceReport.includes("requestsAvailable ? requests.length") && performanceReport.includes('feedbackAvailable ? confirmedOutcomes'), "El informe de rendimiento debe distinguir un cero observado de una fuente sin dato."],
  [usersReport.includes('name: "channel"') && usersReport.includes('name: "campaign"') && usersReport.includes("filteredProfileIds.has(event.user_id)"), "El informe de usuarios debe segmentar adquisición y consentimiento por canal y campaña."],
  [usersReport.includes('profilesAvailable ? filteredProfiles.length : "Sin dato"') && usersReport.includes('consentAvailable ? recentGranted : "Sin dato"'), "El informe de usuarios debe distinguir el cero observado de una fuente sin dato."],
  [usersReport.includes("rankInterests") && usersReport.includes("privateSegmentMinimum = 3") && usersReport.includes("Intereses declarados"), "El informe de usuarios debe agregar intereses privados y ocultar segmentos con menos de tres cuentas."],
  [demandReport.includes('searchAvailable ? events.length : "Sin dato"') && demandReport.includes('journeyAvailable ? (viewedSearchIds.size') && demandReport.includes('"No aplica"'), "El informe de demanda debe separar cero, fuente sin dato y tasa no aplicable."],
  [providerReport.includes("Activas 30 d") && providerReport.includes("active30OwnerIds"), "El informe de proveedores debe separar oferta publicada, disponible y activa por segmento."],
  [providerReport.includes('name: "status"') && providerReport.includes("profile.status === activeStatus"), "El informe de proveedores debe filtrar todas sus métricas por estado de ficha."],
  [providerReport.includes('businessAvailable ? businesses.length : "Sin dato"') && providerReport.includes('connectionsAvailable ? requests.length : "Sin dato"') && providerReport.includes('return "No aplica"'), "El informe de proveedores debe separar cero, fuente sin dato y tasa no aplicable."],
  [providerPrivateReport.includes('rpc("get_provider_private_performance"') && providerPrivateReport.includes("Últimos 30 días comparados con los 30 anteriores"), "El proveedor debe ver rendimiento privado y una comparación temporal sin datos familiares."],
  [providerPrivateReport.includes('rpc("get_provider_private_outcomes"') && providerPrivateReport.includes("Resultados declarados por las familias") && providerPrivateReport.includes("currentWindowStart"), "El informe privado debe limitar solicitudes a 30 días y mostrar resultados familiares solo de forma agregada."],
  [providerPrivateReport.includes("recommendations") && providerPrivateReport.includes(".slice(0, 3)") && providerPrivateReport.includes("Siguientes mejoras recomendadas"), "El informe privado debe limitar a tres las mejoras vinculadas con señales observadas."],
  [providerProfilePage.includes("profileFreshness.stale") && providerProfilePage.includes("90") && providerPrivateReport.includes("hasStaleProfile"), "El proveedor debe recibir un recordatorio no intrusivo cuando su información lleve 90 días sin actualizarse."],
  [providerPrivateReport.includes("<PrintProviderReportButton") && providerPrivateReport.includes("Cómo interpretar este informe") && providerRequestsPage.includes('href="/rendimiento-profesional"'), "El informe compartible del proveedor debe ser agregado, imprimible, accesible desde su bandeja y explicar los límites de las métricas."],
  [connectionWorkflow.includes('fetch("/api/admin/connection-remind"') && connectionWorkflow.includes("providerRemindedAt"), "El backoffice debe ofrecer un único recordatorio auditable sin sustituir el seguimiento de alternativas."],
  [searchPage.includes("<SaveSearchButton") && savedSearchButton.includes('.from("saved_searches").upsert'), "El buscador debe permitir guardar criterios persistentes tras autenticar al usuario."],
  [savedSearchPage.includes('.from("saved_searches")') && savedSearchPage.includes("<SavedSearchActions"), "El área privada debe permitir recuperar y gestionar búsquedas guardadas."],
  [providerSuggestionForm.includes('fetch("/api/provider-suggestion"') && adminPage.includes("<AdminProviderSuggestionReview"), "Las propuestas de proveedor deben quedar estructuradas y exigir revisión administrativa antes de crear una ficha."],
  [claimForm.includes('pushTrackingEvent("claim_started"') && claimForm.includes('pushTrackingEvent("claim_submitted"'), "El embudo de reclamación debe medir por separado inicio y envío sin datos personales."],
  [providerSuggestionForm.includes('name="middleName"') && providerSuggestionForm.includes('data.get("middleName")') && providerSuggestionRoute.includes('text("middleName", 200)') && providerSuggestionRoute.includes("{ ok: true }"), "Las propuestas públicas de proveedor deben incluir una barrera antispam no visible y validada en servidor."],
  [providerSuggestionRoute.includes('includes("application/json")') && feedbackRoute.includes('includes("application/json")') && feedbackRoute.includes("status: 415"), "Las entradas públicas estructuradas deben rechazar formatos de contenido inesperados."],
  [adminExport.includes('return "Sin dato"') && adminExport.includes('return "No aplica"') && adminExport.includes("applicableColumnsByQueue"), "La exportación administrativa debe distinguir datos ausentes de campos no aplicables."],
  [adminExport.includes('"contact_use_scope"') && adminExport.includes('"legal_basis_status"') && adminExport.includes("no habilita marketing") && adminExport.includes("Pendiente de validar antes de prospección"), "La exportación operativa no debe presentar un dato de contacto como autorización comercial."],
  [accountExport.includes("supabase.auth.getUser()") && accountExport.includes('status: 401'), "La portabilidad de cuenta debe exigir una sesión válida."],
  [accountExport.includes('.eq("id", user.id)') && accountExport.includes('.eq("owner_id", user.id)') && accountExport.includes('.eq("family_id", user.id)') && accountExport.includes('.eq("user_id", user.id)'), "La portabilidad debe limitar todas las colecciones privadas al propietario autenticado."],
  [accountExport.includes('"Cache-Control": "private, no-store, max-age=0"') && accountExport.includes('"X-Content-Type-Options": "nosniff"'), "La descarga de datos personales debe impedir caché compartida y detección insegura del tipo de contenido."],
  [accountExport.includes('.from("data_export_audit").insert') && accountExport.includes('export_scope: "account_portability"'), "Cada exportación de cuenta debe dejar una traza de auditoría sin copiar su contenido."],
  [adminStatusControl.includes("completionConfirmed") && adminStatusRoute.includes("body.completionConfirmed !== true") && adminStatusRoute.includes("eliminación o anonimización ya se ha ejecutado"), "El cierre de una baja debe exigir en cliente y servidor que la supresión efectiva ya se ejecutó."]
];

for (const [condition, message] of checks) {
  assert(condition, message);
  console.log(`OK ${message}`);
}

const { submitContactRequest } = await import("../src/lib/submit-contact-request.ts");
const inquiry = { targetId: "qa-listing", message: "Consulta ficticia para la prueba", contactPreference: "tenlo", adultConfirmation: true };
const contactFailure = async (send) => {
  let attempts = 0;
  const result = await submitContactRequest(inquiry, (...args) => { attempts += 1; return send(...args); });
  assert.equal(attempts, 1, "No se debe reintentar un envío de resultado incierto automáticamente.");
  assert.equal(result.status, "error");
  assert.match(result.error, /Revisa Mis solicitudes/);
};
await contactFailure(async () => { throw new TypeError("fetch failed"); });
await contactFailure(async () => new Response("<html>502</html>", { status: 502 }));
await contactFailure(async () => Response.json({ error: "Fallo temporal" }, { status: 503 }));
await contactFailure(async () => Response.json({ ok: true, eventId: 123 }));
assert.deepEqual(await submitContactRequest(inquiry, async () => new Response("No autorizado", { status: 401 })), { status: "login" });
assert.deepEqual(await submitContactRequest(inquiry, async () => Response.json({ error: "Canal no válido" }, { status: 400 })), { status: "error", error: "Canal no válido" });
assert.deepEqual(await submitContactRequest(inquiry, async (url, init) => {
  assert.equal(url, "/api/connection-request");
  assert.equal(init.method, "POST");
  assert.deepEqual(JSON.parse(init.body), inquiry);
  return Response.json({ eventId: "qa-event-id" });
}), { status: "sent", eventId: "qa-event-id" });
const contactRequestForm = await read("src/components/ContactRequestForm.tsx");
assert.match(contactRequestForm, /if \(result\.status === "error"\)\s*\{\s*setStatus\("error"\);\s*setError\(result\.error\);/);
assert.match(contactRequestForm, /role="alert".*href="\/solicitudes"/);
console.log("OK La solicitud familiar recupera el formulario ante fallos de red o respuesta y no reintenta automáticamente.");

const { schoolListingCanonical, serviceListingCanonical, withCanonicalPaths, listingDetailPath } = await import("../src/lib/school-canonical.ts");
const auditedSchools = [
  "st-michaels-school-boadilla",
  "colegio-monte-tabor-pozuelo",
  "colegio-everest-pozuelo",
  "colegio-engage-majadahonda"
];
for (const slug of auditedSchools) {
  const center = { id: `center-${slug}`, slug };
  const proxy = { id: `ficha-${center.id}`, centerId: center.id, slug, userId: "tenlo", categoryId: "centros", publicationType: "centro", status: "published" };
  assert.equal(schoolListingCanonical(proxy, [center]), `/centros/${slug}`);
  assert.equal(schoolListingCanonical(proxy, []), undefined);
  assert.equal(schoolListingCanonical(proxy, [{ ...center, id: "another-school" }]), undefined);
  assert.equal(schoolListingCanonical({ ...proxy, publicationType: "proveedor" }, [center]), undefined);
  assert.equal(schoolListingCanonical({ ...proxy, status: "draft" }, [center]), undefined);
  assert.equal(schoolListingCanonical({ ...proxy, slug: "unrelated-school" }, [center]), undefined);
}
const service = { id: "p-hanky-sala-1", slug: "hanky-sala-1", userId: "hanky-sala-1", title: "Hanky Sala 1", municipality: "Las Rozas de Madrid", publicationType: "proveedor", status: "published" };
const business = { id: "hanky-sala-1", userId: "hanky-sala-1", businessName: "Hanky Sala 1", municipality: "Las Rozas de Madrid" };
assert.equal(serviceListingCanonical(service, [business]), "/servicios/hanky-sala-1");
assert.equal(serviceListingCanonical(service, [{...business, userId: "another-owner"}]), undefined);
assert.equal(serviceListingCanonical({...service, publicationType: "comunidad"}, [business]), undefined);
assert.equal(serviceListingCanonical({...service, status: "draft"}, [business]), undefined);
assert.equal(serviceListingCanonical({...service, id: "a-different-listing"}, [business]), undefined);
const sibling = { ...service, id: "p-hanky-sala-2", slug: "hanky-sala-2", title: "Hanky Sala 2" };
assert.equal(serviceListingCanonical(sibling, [business]), undefined);
const community = { ...service, id: "a-family-post", slug: "a-family-post", publicationType: "familia" };
assert.deepEqual(withCanonicalPaths([service, sibling, community], [], [business]).map(listingDetailPath), ["/servicios/hanky-sala-1", "/anuncios/hanky-sala-2", "/anuncios/a-family-post"]);
const { ageLabel, matchesKnownAge, educationalStageAgeRange } = await import("../src/lib/age-range.ts");
assert.equal(ageLabel({}), "Pendiente de verificar");
assert.equal(matchesKnownAge({}, 3, 6), false);
assert.equal(matchesKnownAge({ recommendedAgeMin: 3 }, 3, 6), false);
assert.equal(matchesKnownAge({ recommendedAgeMin: 4, recommendedAgeMax: 12 }, 3, 6), true);
assert.equal(matchesKnownAge({ recommendedAgeMin: 12, recommendedAgeMax: 30 }, 0, 3), false);
assert.match(ageLabel({ recommendedAgeMin: 3 }), /Desde 3 años/);
assert.deepEqual(educationalStageAgeRange(["0-3 años", "Infantil", "Primaria"]), { recommendedAgeMin: 0, recommendedAgeMax: 12 });
assert.deepEqual(educationalStageAgeRange(["FP"]), {});
assert.deepEqual(educationalStageAgeRange(["Infantil", "ESO"]), {});
console.log("OK Canónicas solo para copias con identidad exacta; salas separadas y publicaciones familiares conservadas; edades desconocidas no coinciden con filtros.");

const { directoryMode, requirePublicRows } = await import("../src/lib/directory-safety.ts");
assert.equal(directoryMode("mock", "development", false), "mock");
assert.equal(directoryMode(undefined, undefined, false), "mock");
assert.throws(() => directoryMode("mock", "production", true));
assert.throws(() => directoryMode("supabase", "production", false));
assert.equal(directoryMode("supabase", "production", true), "supabase");
assert.throws(() => requirePublicRows({ data: null, error: "timeout" }));
assert.throws(() => requirePublicRows({ data: [], error: "timeout" }));
assert.throws(() => requirePublicRows({ data: null, error: null }));
assert.deepEqual(requirePublicRows({ data: [], error: null }), []);
assert.deepEqual(requirePublicRows({ data: [{ slug: "real-center" }], error: null }), [{ slug: "real-center" }]);
console.log("OK Directorio real: ante un fallo no se exponen datos de demostración; catálogo vacío legítimo conservado.");

// Render the family inbox against healthy and failed data reads.
await import("./qa/verify-family-request-list.mjs");
await import("./qa/verify-directory-expansion.mjs");

// Navigation and accessibility contracts, rebased on current public catalog.
{
  const [home, zone, localCategory, rootLayout, header, contact, sitemap] = await Promise.all([
    read("src/app/page.tsx"), read("src/app/zona/[slug]/page.tsx"), read("src/app/[municipio]/[categoria]/page.tsx"),
    read("src/app/layout.tsx"), read("src/components/Header.tsx"), read("src/app/solicitar/page.tsx"), read("src/app/sitemap.ts")
  ]);
  assert.ok(home.includes('aria-label="Guías por municipio"') && home.includes('href={`/zonas/${municipality.slug}`}' ));
  assert.ok(zone.includes('listing.status === "published" && listing.municipality === municipality.name') && zone.includes('availableCategoryIds.has(category.id)') && zone.includes('href={`/${municipality.slug}/${category.slug}`}' ));
  assert.ok(localCategory.includes('listing.status === "published"') && localCategory.includes('href: `/zonas/${municipality.slug}`'));
  assert.ok(sitemap.includes('export const dynamic = "force-dynamic"'));
  assert.ok(rootLayout.includes('href="#main-content"') && rootLayout.includes('<main id="main-content" tabIndex={-1}>'));
  assert.ok(!/<main(?:\s|>)/.test(contact) && contact.includes("listingDetailPath(listing)"));
  assert.ok(header.includes('(min-width: 64rem)') && header.includes('aria-expanded={open}') && header.includes('event.key !== "Escape"') && header.includes('menuToggle.current?.focus()'));
  assert.ok(searchPage.includes('aria-labelledby="search-results-heading"') && searchPage.includes('id="search-results-heading"'));
  assert.ok(searchPage.includes('key !== "region" && Boolean(value)') && searchPage.includes("{hasAnalyticsSearchIntent ? ("));
  console.log("OK Guías locales, sitemap dinámico, landmarks, menú y serialización de búsqueda.");
}
