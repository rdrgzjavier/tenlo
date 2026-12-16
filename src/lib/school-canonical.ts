import type { Center, Listing } from "./types";

const auditedSchoolSlugs = new Set([
  "st-michaels-school-boadilla",
  "colegio-monte-tabor-pozuelo",
  "colegio-everest-pozuelo"
]);

export function schoolProfileCanonical(center: Center): string | undefined {
  return auditedSchoolSlugs.has(center.slug) ? `/centros/${center.slug}` : undefined;
}

export function schoolListingCanonical(listing: Listing, centers: Center[]): string | undefined {
  if (
    !auditedSchoolSlugs.has(listing.slug) ||
    listing.categoryId !== "centros" ||
    listing.publicationType !== "centro" ||
    listing.userId !== "tenlo" ||
    listing.status !== "published" ||
    !listing.centerId ||
    listing.id !== `ficha-${listing.centerId}`
  ) return undefined;

  const center = centers.find((item) => item.id === listing.centerId && item.slug === listing.slug);
  return center ? schoolProfileCanonical(center) : undefined;
}
