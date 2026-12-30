/**
 * Errors a tab gets when it was opened before a deployment and asks for a
 * script the new version no longer serves. Only a full reload fixes them.
 *
 * Turbopack (`next build`) names the error `ChunkLoadError` and says "Failed to
 * load chunk …"; webpack (`pnpm dev`) says "Loading chunk … failed".
 */
const STALE_DEPLOYMENT_PATTERN =
  /module factory is not available|chunkloaderror|loading (?:css )?chunk|failed to load chunk|failed to fetch dynamically imported module/i;

export function isStaleDeploymentError(
  error: { name?: string; message?: string } | null | undefined,
): boolean {
  return STALE_DEPLOYMENT_PATTERN.test(
    `${error?.name ?? ""} ${error?.message ?? ""}`,
  );
}

/** A second failure this soon after a reload is not a deployment's doing. */
const RELOAD_COOLDOWN_MS = 60_000;

/**
 * Whether to reload the page by itself, recording that it was done. At most
 * once a minute per page, so a script that is really missing cannot loop;
 * a later deployment in the same tab still gets its reload. Without storage
 * there is no way to tell a loop, so the visitor is left with the button.
 */
export function claimAutomaticReload(
  storage: Pick<Storage, "getItem" | "setItem">,
  pathname: string,
  now: number = Date.now(),
): boolean {
  const key = `stale-deployment-reload:${pathname}`;
  try {
    const last = Number(storage.getItem(key));
    if (last && now - last < RELOAD_COOLDOWN_MS) return false;
    storage.setItem(key, String(now));
    return true;
  } catch {
    return false;
  }
}
