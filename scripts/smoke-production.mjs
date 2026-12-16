const baseUrl = (process.env.TENLO_BASE_URL || "https://tenlo.es").replace(/\/$/, "");
const fetchWithTimeout = (input, init = {}) => fetch(input, {
  ...init,
  signal: AbortSignal.timeout(15_000)
});

const publicChecks = [
  ["/", ["Encuentra, compara y contacta", "Oferta local para decidir con confianza", "Zonas cubiertas"]],
  ["/centros", ["Centros educativos"]],
  ["/centros/ceip-agora-boadilla", ["CEIP Ágora"]],
  ["/servicios", ["Servicios para familias"]],
  ["/servicios/centro-cultural-volturno-pozuelo", ["Centro Cultural Volturno"]],
  ["/servicios/boadilla-beone", ["BeOne Boadilla", "href=\"tel:916327361\""]],
  ["/buscar?municipio=Majadahonda", ["Majadahonda"]],
  ["/login", ["Iniciar sesión"]],
  ["/contacto", ["solicitudes@tenlo.es", "mailto:solicitudes@tenlo.es"]],
  ["/privacidad", ["solicitudes@tenlo.es"]],
  ["/aviso-legal", ["solicitudes@tenlo.es"]],
  ["/auth/confirmar?token_hash=smoke-test&type=recovery&next=/restablecer-contrasena", ["Restablece tu contraseña", "Continuar de forma segura"]],
  ["/sitemap.xml", ["/centros/ceip-agora-boadilla", "/servicios/centro-cultural-volturno-pozuelo"]],
  ["/robots.txt", ["Sitemap: https://tenlo.es/sitemap.xml", "Disallow: /admin/"]],
  ["/llms.txt", ["# Tenlo", "[Buscar en Tenlo](https://tenlo.es/buscar)", "## Límites de uso"]]
];

let failed = false;
const securityHeaders = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "SAMEORIGIN",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "cross-origin-opener-policy": "same-origin-allow-popups"
};
const forbiddenTexts = {
  "/aviso-legal": ["[Nombre del Titular/Empresa]", "[NIF]", "[Dirección Completa]"],
  "/privacidad": ["[Nombre del Titular]"]
};

for (const [path, expectedTexts] of publicChecks) {
  const response = await fetchWithTimeout(`${baseUrl}${path}`, { headers: { "User-Agent": "Tenlo production smoke check" } });
  const body = await response.text();
  const missing = expectedTexts.filter((text) => !body.includes(text));
  const forbiddenPresent = (forbiddenTexts[path] || []).filter((text) => body.includes(text));
  const missingSecurityHeaders = Object.entries(securityHeaders).filter(([name, value]) => response.headers.get(name) !== value).map(([name]) => name);
  if (!response.headers.get("strict-transport-security")?.includes("max-age=")) missingSecurityHeaders.push("strict-transport-security");
  const contentTypeOk = path !== "/llms.txt" || response.headers.get("content-type")?.includes("text/markdown");
  const ok = response.status === 200 && missing.length === 0 && forbiddenPresent.length === 0 && contentTypeOk && missingSecurityHeaders.length === 0;
  console.log(`${ok ? "OK" : "FAIL"} ${response.status} ${path}${missing.length ? ` · faltan: ${missing.join(", ")}` : ""}${forbiddenPresent.length ? ` · marcadores provisionales: ${forbiddenPresent.join(", ")}` : ""}${contentTypeOk ? "" : " · Content-Type no es text/markdown"}${missingSecurityHeaders.length ? ` · cabeceras ausentes: ${missingSecurityHeaders.join(", ")}` : ""}`);
  failed ||= !ok;
}

const intentionallyAbsentPublicPaths = ["/llms-full.txt"];

for (const path of intentionallyAbsentPublicPaths) {
  const response = await fetchWithTimeout(`${baseUrl}${path}`, { redirect: "manual" });
  const ok = response.status === 404;
  console.log(`${ok ? "OK" : "FAIL"} ${response.status} ${path} · exportación masiva no publicada`);
  failed ||= !ok;
}

const protectedPaths = [
  "/admin",
  "/admin/demanda?period=30",
  "/admin/demanda?period=90&category=extraescolares&municipality=Majadahonda",
  "/admin/rendimiento",
  "/admin/rendimiento?period=180",
  "/admin/rendimiento?period=90&category=centros&municipality=Las%20Rozas%20de%20Madrid",
  "/admin/proveedores",
  "/admin/proveedores?period=90&category=actividades&municipality=Majadahonda",
  "/admin/proveedores?period=30&status=approved",
  "/admin/usuarios",
  "/admin/usuarios?period=90",
  "/admin/usuarios?period=30&channel=organic&campaign=pilot",
  "/mi-ficha-profesional",
  "/solicitudes-profesionales"
];

for (const path of protectedPaths) {
  const response = await fetchWithTimeout(`${baseUrl}${path}`, { redirect: "manual" });
  const location = response.headers.get("location") || "";
  const ok = [302, 303, 307, 308].includes(response.status) && location.startsWith("/login");
  console.log(`${ok ? "OK" : "FAIL"} ${response.status} ${path} · acceso privado`);
  failed ||= !ok;
}

const protectedApiPaths = [
  "/api/account/export",
  "/api/admin/export"
];

for (const path of protectedApiPaths) {
  const response = await fetchWithTimeout(`${baseUrl}${path}`, { redirect: "manual" });
  const body = await response.json().catch(() => null);
  const ok = response.status === 401 && typeof body?.error === "string";
  console.log(`${ok ? "OK" : "FAIL"} ${response.status} ${path} · exportación privada`);
  failed ||= !ok;
}

const structuredPostPaths = [
  "/api/account/deletion-request",
  "/api/analytics/directory-event",
  "/api/claim",
  "/api/connection-feedback",
  "/api/connection-request",
  "/api/feedback",
  "/api/newsletter",
  "/api/provider-suggestion",
  "/api/submission"
];

for (const path of structuredPostPaths) {
  const response = await fetchWithTimeout(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: "not-json"
  });
  const ok = response.status === 415;
  console.log(`${ok ? "OK" : "FAIL"} ${response.status} ${path} · formato inesperado rechazado sin escritura`);
  failed ||= !ok;
}

const unconfirmedClaimResponse = await fetchWithTimeout(`${baseUrl}/api/claim`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({})
});
const unconfirmedClaimBody = await unconfirmedClaimResponse.json().catch(() => null);
const unconfirmedClaimOk = unconfirmedClaimResponse.status === 400
  && String(unconfirmedClaimBody?.error || "").includes("persona adulta");
console.log(`${unconfirmedClaimOk ? "OK" : "FAIL"} ${unconfirmedClaimResponse.status} /api/claim · declaración adulta exigida antes de escribir`);
failed ||= !unconfirmedClaimOk;

const invalidAnalyticsResponse = await fetchWithTimeout(`${baseUrl}/api/analytics/directory-event`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ events: [] })
});
const invalidAnalyticsBody = await invalidAnalyticsResponse.json().catch(() => null);
const invalidAnalyticsOk = invalidAnalyticsResponse.status === 200
  && invalidAnalyticsBody?.ok === true
  && invalidAnalyticsBody?.excluded === true
  && invalidAnalyticsBody?.reason === "consent_required";
console.log(`${invalidAnalyticsOk ? "OK" : "FAIL"} ${invalidAnalyticsResponse.status} /api/analytics/directory-event · rechazo sin escritura`);
failed ||= !invalidAnalyticsOk;

const invalidAuthResponse = await fetchWithTimeout(`${baseUrl}/auth/callback`, {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ token_hash: "invalid", type: "recovery", next: "/restablecer-contrasena" }),
  redirect: "manual"
});
const invalidAuthLocation = invalidAuthResponse.headers.get("location") || "";
const invalidAuthUrl = invalidAuthLocation ? new URL(invalidAuthLocation, baseUrl) : null;
const invalidAuthOk = invalidAuthResponse.status === 303
  && invalidAuthUrl?.origin === new URL(baseUrl).origin
  && invalidAuthUrl?.pathname === "/auth/confirmar"
  && invalidAuthUrl.searchParams.get("error") === "invalid_link"
  && invalidAuthUrl.searchParams.get("type") === "recovery"
  && !invalidAuthUrl.searchParams.has("token_hash")
  && !invalidAuthUrl.searchParams.has("next");
console.log(`${invalidAuthOk ? "OK" : "FAIL"} ${invalidAuthResponse.status} /auth/callback · token inválido rechazado`);
failed ||= !invalidAuthOk;

process.exit(failed ? 1 : 0);
