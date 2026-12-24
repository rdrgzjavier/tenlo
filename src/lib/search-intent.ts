export type SearchIntentId =
  | "education"
  | "education_support"
  | "activities"
  | "care"
  | "health"
  | "technology"
  | "transport"
  | "school_goods"
  | "other_services"
  | "unclassified";

const intentLabels: Record<SearchIntentId, string> = {
  education: "Centro educativo",
  education_support: "Apoyo escolar e idiomas",
  activities: "Actividades y ocio",
  care: "Cuidado y conciliación",
  health: "Salud y bienestar",
  technology: "Tecnología y robótica",
  transport: "Transporte familiar",
  school_goods: "Material y equipamiento escolar",
  other_services: "Otros servicios familiares",
  unclassified: "Sin clasificar"
};

const stableVerticals = new Set<SearchIntentId>([
  "education",
  "education_support",
  "activities",
  "care",
  "health",
  "school_goods"
]);

const textRules: Array<{ intent: SearchIntentId; patterns: RegExp[] }> = [
  {
    intent: "health",
    patterns: [
      /\b(psicolog|psiquiatr|terapi|salud mental|ansiedad|tdah|logoped|dentist|dental|odontolog|ortodon|fisioter|nutricion|orientacion familiar|apoyo familiar|atencion temprana)\w*/
    ]
  },
  {
    intent: "care",
    patterns: [/\b(cangur|ninera|cuidador|cuidado infantil|conciliacion|acompanamiento)\w*/]
  },
  {
    intent: "education_support",
    patterns: [
      /\b(clase particular|profesor particular|apoyo escolar|refuerzo|academia|idioma|ingles|frances|aleman|matematic|lectoescritura)\w*/
    ]
  },
  {
    intent: "technology",
    patterns: [/\b(robotic|programacion|tecnolog|informatica|impresion 3d|videojuego)\w*/]
  },
  {
    intent: "transport",
    patterns: [/\b(transporte|ruta escolar|autobus|autocar|traslado)\w*/]
  },
  {
    intent: "school_goods",
    patterns: [/\b(uniforme|material escolar|libro escolar|papeleria|mochila)\w*/]
  },
  {
    intent: "education",
    patterns: [/\b(colegio|escuela infantil|guarderia|instituto|bachillerato|centro educativo)\w*/]
  },
  {
    intent: "activities",
    patterns: [
      /\b(actividad|extraescolar|campamento|cumplean|ocio|deporte|futbol|natacion|baile|danza|musica|teatro|parque|aire libre|manualidad)\w*/
    ]
  }
];

function comparable(value?: string | null) {
  return (value ?? "")
    .trim()
    .toLocaleLowerCase("es")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

export function searchIntentLabel(intent: SearchIntentId) {
  return intentLabels[intent];
}

export function classifySearchIntent(query?: string | null, vertical?: string | null): SearchIntentId {
  const normalizedVertical = comparable(vertical).replace(/\s+/g, "_") as SearchIntentId;
  if (stableVerticals.has(normalizedVertical)) return normalizedVertical;

  const normalizedQuery = comparable(query);
  if (!normalizedQuery) return "unclassified";

  for (const rule of textRules) {
    if (rule.patterns.some((pattern) => pattern.test(normalizedQuery))) return rule.intent;
  }

  if (normalizedVertical === "other_services") return "other_services";

  return "unclassified";
}


// Health search text may contain sensitive details about a child. Only these
// generic service terms are permitted in navigable/saved health criteria.
// Multiple different specialities fall back to the full category.
export function healthSearchCriteria(query?: string | null, category?: string | null) {
  if (category !== "salud-bienestar" && classifySearchIntent(query) !== "health") return null;
  const normalized = comparable(query);
  const terms: Array<[RegExp, string]> = [
    [/\b(psicolog|psiquiatr)\w*/, "psicologia"],
    [/\blogoped\w*/, "logopedia"],
    [/\b(orientacion familiar|apoyo familiar|atencion temprana)\b/, "familiar"],
    [/\b(dentist|dental|odontolog|ortodon)\w*/, "dental"],
    [/\bfisioter\w*/, "fisioterapia"],
    [/\bnutricion\w*/, "nutricion"]
  ];
  const matched = terms.filter(([pattern]) => pattern.test(normalized)).map(([, term]) => term);
  // "familiar" is safe and idempotent when already in the health category.
  if (normalized === "familiar" && category === "salud-bienestar") matched.push("familiar");
  return { category: "salud-bienestar", tag: matched.length === 1 ? matched[0] : null };
}

export function sanitizeHealthSearchParams(params: URLSearchParams) {
  const criteria = healthSearchCriteria(params.get("tag") ?? params.get("q"), params.get("categoria"));
  if (!criteria) return null;
  const safe = new URLSearchParams();
  safe.set("categoria", criteria.category);
  if (criteria.tag) safe.set("tag", criteria.tag);
  // Explicit search filters only; no arbitrary additional query parameters.
  const allowed: Record<string, string[]> = {
    municipio: ["Las Rozas de Madrid", "Majadahonda", "Pozuelo de Alarcón", "Boadilla del Monte"],
    edad: ["0-3", "3-6", "6-12", "12-18"],
    precio: ["gratis", "25", "75", "mas-75"],
    tipo: ["proveedor"],
    verificado: ["1"],
    disponibilidad: ["semana", "tardes", "fin-semana", "plazas"],
    region: ["madrid"]
  };
  for (const [key, values] of Object.entries(allowed)) {
    const value = params.get(key);
    if (value && values.includes(value)) safe.set(key, value);
  }
  const searchId = params.get("search_id");
  if (searchId && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(searchId)) safe.set("search_id", searchId);
  return safe;
}

// Do not allow raw health-search URLs in explicit first-party tracking payloads.
export function healthAnalyticsUrl(value: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.pathname === "/buscar" && sanitizeHealthSearchParams(url.searchParams)) return `${url.origin}${url.pathname}`;
  } catch {
    // Invalid browser URL; no override.
  }
  return undefined;
}
