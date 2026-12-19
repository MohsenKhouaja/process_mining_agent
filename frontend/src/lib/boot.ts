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
