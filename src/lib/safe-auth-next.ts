/** Keep email auth destinations on Tenlo without changing valid internal routes. */
export function safeAuthNext(value: unknown, fallback = "/area-personal") {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u0020\u007f]/.test(value)) {
    return fallback;
  }
  const base = "https://tenlo.invalid";
  try {
    return new URL(value, base).origin === base ? value : fallback;
  } catch {
    return fallback;
  }
}
