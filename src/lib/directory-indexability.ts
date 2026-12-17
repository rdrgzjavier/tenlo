import type { Category, Listing } from "./types";

export function categoriesWithPublishedListings(categories: readonly Category[], listings: readonly Listing[], municipalityName?: string) {
  const availableIds = new Set(listings
    .filter((listing) => listing.status === "published" && (!municipalityName || listing.municipality === municipalityName))
    .map((listing) => listing.categoryId));
  return categories.filter((category) => availableIds.has(category.id));
}
