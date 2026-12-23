import type { Center, Listing, Provider } from "./types";

export function schoolProfileCanonical(center: Center): string {
  return `/centros/${center.slug}`;
}

export function schoolListingCanonical(listing: Listing, centers: Center[]): string | undefined {
  if (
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

export function serviceListingCanonical(listing: Listing, providers: Provider[]): string | undefined {
  if (listing.publicationType !== "proveedor" || listing.status !== "published" || listing.id !== `p-${listing.slug}`) return undefined;
  // A shared business can have separate venues/offers. Only the exact matching
  // public service identity is a duplicate; never merge by owner, name or town.
  const provider = providers.find((item) => item.id === listing.slug && item.userId === listing.userId && item.businessName === listing.title && item.municipality === listing.municipality);
  return provider ? `/servicios/${provider.id}` : undefined;
}

export function canonicalListingPath(listing: Listing, centers: Center[], providers: Provider[]): string | undefined {
  return schoolListingCanonical(listing, centers) ?? serviceListingCanonical(listing, providers);
}

export function listingDetailPath(listing: Listing): string {
  return listing.canonicalPath ?? `/anuncios/${listing.slug}`;
}

export function withCanonicalPaths(listings: Listing[], centers: Center[], providers: Provider[]): Listing[] {
  return listings.map((listing) => ({ ...listing, canonicalPath: canonicalListingPath(listing, centers, providers) }));
}
