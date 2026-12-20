export type SavedThread = { threadId: string; datasetId: string };

/**
 * Which dataset the chat opens on, and whether to restore the saved thread.
 * A `?dataset=` deep link (from the landing page) wins over the saved thread unless it names the same dataset.
 */
export function chooseBoot(opts: { ids: string[]; defaultId: string; wanted: string | null; saved: SavedThread | null }): { datasetId: string; tryRestore: boolean } {
  const { ids, defaultId, wanted, saved } = opts;
  const savedOk = !!saved && ids.includes(saved.datasetId);
  if (wanted && ids.includes(wanted)) return { datasetId: wanted, tryRestore: savedOk && saved!.datasetId === wanted };
  return { datasetId: defaultId, tryRestore: savedOk };
}

/**
 * The user comes back to a chat page that never unmounted: Next (cacheComponents) keeps /app alive behind the landing
 * page, with its open conversation still in state. Only a `?dataset=` link to a different dataset changes anything,
 * and then it starts a fresh conversation there; keeping the old thread under the new dataset is what the backend
 * refuses (dataset_mismatch).
 */
export function onReturn(opts: { ids: string[]; wanted: string | null; current: string | null }): { switchTo: string | null } {
  const { ids, wanted, current } = opts;
  return { switchTo: wanted && ids.includes(wanted) && wanted !== current ? wanted : null };
}
