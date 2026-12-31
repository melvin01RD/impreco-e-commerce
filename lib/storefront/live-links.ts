import type { HeaderLayout, HeaderLayoutItem } from "@/lib/site-config/header-layout";
import type { FooterSettings } from "@/lib/site-config/footer-config";
import type { FooterLayout } from "@/lib/site-config/footer-layout";
import { storefrontRouteOf } from "@/lib/vendors/vendor-signup-links";

/**
 * Which of the store's own menu links lead somewhere. The template ships
 * menus for a catalogue the merchant does not have ("Cameras", "Shoes") and
 * links to pages that do not exist, and a category can be deleted or hidden
 * after it was put in a menu. The storefront leaves those links out; the
 * stored menus are untouched, so a link returns by itself once its category
 * is published.
 *
 * Pure: the catalogue is handed in (lib/storefront/live-link-targets.ts).
 */
export interface LiveLinkTargets {
  /** Slugs of the categories shoppers can open. */
  categories: ReadonlySet<string>;
  /** Slugs of the collections shoppers can open. */
  collections: ReadonlySet<string>;
  /** Whether the brands page has any brand to show. */
  brands: boolean;
  multiVendor: boolean;
}

/** Pages the template links to and has no route for. */
const MISSING_ROUTES = new Set([
  "/careers",
  "/press",
  "/deals",
  "/new-arrivals",
  "/shipping",
]);

const MARKETPLACE_ROUTE = /^\/(?:vendors|become-vendor)(?:\/|$)/;
const CATALOGUE_ROUTE = /^\/(categories|collections)\/([^/]+)$/;

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** The route and query of a link within this store; null for any other. */
function internalLink(
  href: string,
): { route: string; query: URLSearchParams } | null {
  const value = href.trim();
  // `//host` is another site. A bare `careers` is resolved from the root.
  if (!value || value.startsWith("//") || /^(?:[a-z][a-z\d+.-]*:|#)/i.test(value)) {
    return null;
  }
  const path = value.startsWith("/") ? value : `/${value}`;
  const route = storefrontRouteOf(path);
  if (route === null) return null;
  const query = path.split("#")[0].split("?").slice(1).join("?");
  return { route, query: new URLSearchParams(query) };
}

/** Whether a link leads nowhere: its category, collection or page is missing. */
export function isDeadLink(href: string, targets: LiveLinkTargets): boolean {
  const link = internalLink(href);
  if (!link) return false;
  const { route, query } = link;

  if (MISSING_ROUTES.has(route)) return true;
  if (!targets.multiVendor && MARKETPLACE_ROUTE.test(route)) return true;

  // Listings with nothing in them.
  if (route === "/collections") return targets.collections.size === 0;
  if (route === "/brands") return !targets.brands;

  const entry = CATALOGUE_ROUTE.exec(route);
  if (entry) {
    const slugs =
      entry[1] === "categories" ? targets.categories : targets.collections;
    return !slugs.has(decode(entry[2]));
  }
  if (route === "/products") {
    const slugs = (query.get("category") ?? "")
      .split(",")
      .map((slug) => slug.trim())
      .filter(Boolean);
    return slugs.length > 0 && !slugs.some((slug) => targets.categories.has(slug));
  }
  return false;
}

/** A product search, which only makes sense under the category it narrows. */
function isSearchLink(href: string): boolean {
  const link = internalLink(href);
  return link?.route === "/products" && link.query.has("search");
}

/**
 * A menu without its dead links, at any depth. A dead entry that still has
 * live ones under it stays as their heading and opens the first of them.
 */
function pruneTree<T>(
  items: T[],
  targets: LiveLinkTargets,
  read: (item: T) => { href: string; children: T[] },
  write: (item: T, href: string, children: T[]) => T,
  underDead = false,
): T[] {
  return items.flatMap((item) => {
    const { href, children } = read(item);
    const dead =
      isDeadLink(href, targets) || (underDead && isSearchLink(href));
    const kept = pruneTree(children, targets, read, write, dead);
    if (!dead) {
      // A heading that was only there for its links goes with them.
      const headingOnly = !href.trim() || href.trim() === "#";
      return headingOnly && children.length > 0 && kept.length === 0
        ? []
        : [write(item, href, kept)];
    }
    return kept.length > 0 ? [write(item, read(kept[0]).href, kept)] : [];
  });
}

/** Header menus, mega menus and drawer lists. */
export function liveMenuItems<T extends { href: string; children?: T[] }>(
  items: T[],
  targets: LiveLinkTargets,
): T[] {
  return pruneTree(
    items,
    targets,
    (item) => ({ href: item.href, children: item.children ?? [] }),
    (item, href, children) => ({
      ...item,
      href,
      ...(item.children ? { children } : {}),
    }),
  );
}

/** The Header Studio layout; an item left with nothing to show leaves too. */
export function liveHeaderLayout(
  layout: HeaderLayout,
  targets: LiveLinkTargets,
): HeaderLayout {
  const pruneItem = (item: HeaderLayoutItem): HeaderLayoutItem[] => {
    if (item.type === "nav") {
      const links = pruneTree(
        item.links,
        targets,
        // A link opening a menu of its own never navigates to its URL.
        (link) => ({ href: link.megaMenu ? "/" : link.url, children: link.children }),
        (link, href, children) => ({
          ...link,
          url: link.megaMenu ? link.url : href,
          children,
        }),
      );
      return links.length > 0 || item.links.length === 0
        ? [{ ...item, links }]
        : [];
    }
    if (item.type === "buttons") {
      const buttons = item.buttons.filter(
        (button) => !isDeadLink(button.url, targets),
      );
      return buttons.length > 0 || item.buttons.length === 0
        ? [{ ...item, buttons }]
        : [];
    }
    return [item];
  };

  return {
    ...layout,
    rows: layout.rows.map((row) => ({
      ...row,
      columns: row.columns.map((column) => ({
        ...column,
        items: column.items.flatMap(pruneItem),
      })),
    })),
  };
}

/** The footer's link columns, whichever way the store arranged them. */
export function liveFooterSettings(
  settings: FooterSettings,
  targets: LiveLinkTargets,
): FooterSettings {
  const builder: FooterLayout = {
    ...settings.builder,
    rows: settings.builder.rows.map((row) => ({
      ...row,
      columns: row.columns.map((column) => ({
        ...column,
        items: column.items.map((item) =>
          item.type === "links"
            ? {
                ...item,
                links: item.links.filter((link) => !isDeadLink(link.url, targets)),
              }
            : item,
        ),
      })),
    })),
  };
  return {
    ...settings,
    builder,
    linkColumns: settings.linkColumns.map((column) => ({
      ...column,
      links: column.links.filter((link) => !isDeadLink(link.href, targets)),
    })),
  };
}
