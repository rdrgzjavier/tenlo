import type { MetadataRoute } from "next";
import { loadDirectorySnapshot } from "@/lib/directory-repository";
import { categories, municipalities } from "@/lib/mock-data";
import { siteConfig } from "@/lib/site";

import type { Listing } from "@/lib/types";

// Read the public catalog on each sitemap request. Metadata routes are cached by
// default; the generated XML must not retain an older build-time catalog.
export const dynamic = "force-dynamic";

const baseUrl = siteConfig.currentDomain;

function hasPublishedListings(listings: Listing[], categoryId: string, municipalityName?: string) {
  return listings.some((listing) => (
    listing.status === "published" &&
    listing.categoryId === categoryId &&
    (!municipalityName || listing.municipality === municipalityName)
  ));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { centers, listings, providers } = await loadDirectorySnapshot();
  const staticRoutes = ["", "/buscar", "/categoria", "/centros", "/servicios", "/comunidad"];
  // Keep noindex legal pages accessible from the footer, not in the indexable sitemap.
  const trustRoutes = ["/cookies", "/normas-comunidad", "/contacto", "/sugerencias"];
  const zoneRoutes = municipalities.map((municipality) => `/zonas/${municipality.slug}`);
  const localRoutes = municipalities.flatMap((municipality) => (
    categories
      .filter((category) => hasPublishedListings(listings, category.id, municipality.name))
      .map((category) => `/${municipality.slug}/${category.slug}`)
  ));
  const categoryRoutes = categories
    .filter((category) => hasPublishedListings(listings, category.id))
    .map((category) => `/categoria/${category.slug}`);
  const centerRoutes = centers.map((center) => `/centros/${center.slug}`);
  const serviceRoutes = providers.map((provider) => `/servicios/${provider.id}`);
  const listingRoutes = listings
    .filter((listing) => listing.status === "published" && !listing.canonicalPath)
    .map((listing) => `/anuncios/${listing.slug}`);
  const routes = Array.from(new Set([
    ...staticRoutes,
    ...trustRoutes,
    ...zoneRoutes,
    ...localRoutes,
    ...categoryRoutes,
    ...centerRoutes,
    ...serviceRoutes,
    ...listingRoutes
  ]));

  return routes.map((route) => ({
    url: `${baseUrl}${route}`,
    changeFrequency: route === "" ? "weekly" as const : "monthly" as const,
    priority: route === ""
      ? 1
      : route.startsWith("/las-rozas") || route.startsWith("/majadahonda") || route.startsWith("/pozuelo") || route.startsWith("/boadilla") || route.startsWith("/zona/") || route.startsWith("/zonas/")
        ? 0.8
        : route.startsWith("/centros/") || route.startsWith("/servicios/") || route.startsWith("/anuncios/")
          ? 0.7
          : 0.6
  }));
}
