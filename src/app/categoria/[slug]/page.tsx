import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CategoryPageView from "@/components/CategoryPageView";
import { loadDirectorySnapshot } from "@/lib/directory-repository";
import { categories, findCategory } from "@/lib/mock-data";

// The public catalog changes independently of app deployments.
export const revalidate = 3600;

export function generateStaticParams() {
  return categories.map((category) => ({ slug: category.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const category = findCategory(slug);
  const hasHealthListings = category?.id === "salud-bienestar"
    ? (await loadDirectorySnapshot()).listings.some((listing) => listing.categoryId === category.id && listing.status === "published")
    : true;
  return {
    title: category?.seoTitle ?? "Categoría | Tenlo",
    description: category?.seoDescription,
    ...(category?.id === "salud-bienestar" ? { alternates: { canonical: `/categoria/${category.slug}` }, robots: { index: hasHealthListings, follow: true } } : {})
  };
}

export default async function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const category = findCategory(slug);
  if (!category) notFound();
  const { listings, centers } = await loadDirectorySnapshot();
  return <CategoryPageView category={category} listings={listings} centers={centers} />;
}
