import "server-only";

import { unstable_cache } from "next/cache";
import { CACHE_TAGS } from "@/lib/cache-invalidation";
import { connectDB } from "@/lib/db";
import { STOREFRONT_BRAND_FILTER } from "@/lib/catalog/brands";
import { Brand, Category, Collection } from "@/models";

/**
 * Every category and collection slug a shopper can open, by the same rules
 * as their pages: an active category; an active collection published to the
 * online store. Uncapped, unlike the listings, so a large catalogue never
 * loses a menu link.
 */
export const getLiveLinkSlugs = unstable_cache(
  async (): Promise<{
    categories: string[];
    collections: string[];
    brands: boolean;
  }> => {
    await connectDB();
    const [categories, collections, brand] = await Promise.all([
      Category.find({ isActive: true }).select("slug").lean<{ slug: string }[]>(),
      Collection.find({ status: "active", "publishing.onlineStore": true })
        .select("slug")
        .lean<{ slug: string }[]>(),
      Brand.exists(STOREFRONT_BRAND_FILTER),
    ]);
    return {
      categories: categories.map(({ slug }) => slug),
      collections: collections.map(({ slug }) => slug),
      brands: Boolean(brand),
    };
  },
  ["storefront-live-link-slugs"],
  {
    revalidate: 60,
    tags: [CACHE_TAGS.categories, CACHE_TAGS.collections, CACHE_TAGS.brands],
  },
);
