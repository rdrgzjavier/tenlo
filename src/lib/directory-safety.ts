// Never substitute demo content for a failed production source.
export function directoryMode(source: string | undefined, vercelEnv: string | undefined, configured: boolean) {
  if (source !== "supabase") {
    if (vercelEnv === "production") throw new Error("Directorio público sin configuración válida.");
    return "mock" as const;
  }
  if (!configured) throw new Error("Directorio público sin configuración válida.");
  return "supabase" as const;
}

export function requirePublicRows<T>(result: { data: unknown; error: unknown }): T[] {
  if (result.error || !Array.isArray(result.data)) throw new Error("No hemos podido recuperar el directorio público.");
  // A genuinely empty result is valid; it must not regenerate seed records.
  return result.data as T[];
}
