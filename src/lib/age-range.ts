import type { Listing } from "./types";
type AgeRange = Pick<Listing, "recommendedAgeMin" | "recommendedAgeMax">;

export function ageLabel({ recommendedAgeMin: min, recommendedAgeMax: max }: AgeRange) {
  if (min === undefined && max === undefined) return "Pendiente de verificar";
  if (min === undefined) return `Hasta ${max} años (confirmar edad mínima)`;
  if (max === undefined) return `Desde ${min} años (confirmar resto de edades)`;
  return min === max ? `${min} años` : `${min}–${max} años`;
}

export function matchesKnownAge(range: AgeRange, min: number, max: number) {
  const lower = range.recommendedAgeMin;
  const upper = range.recommendedAgeMax;
  // An absent bound is not a confirmed age range.
  if (lower === undefined || upper === undefined || !Number.isFinite(min) || !Number.isFinite(max)) return false;
  return lower <= max && upper >= min;
}

export function educationalStageAgeRange(stages: string[]): AgeRange {
  const ranges: Record<string, [number, number]> = {
    "0-3 años": [0, 3], Infantil: [3, 6], Primaria: [6, 12], ESO: [12, 16], Bachillerato: [16, 18]
  };
  const known = stages.map((stage) => ranges[stage]).filter(Boolean).sort((a, b) => a[0] - b[0]);
  if (!known.length) return {};
  const min = known[0][0];
  let max = known[0][1];
  for (const [start, end] of known.slice(1)) {
    if (start > max) return {}; // no unsupported interval across missing stages
    max = Math.max(max, end);
  }
  return { recommendedAgeMin: min, recommendedAgeMax: max };
}
