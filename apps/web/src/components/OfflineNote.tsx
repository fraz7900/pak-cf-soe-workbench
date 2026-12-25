/** Shown only in the offline copy, which carries its own build date. */
const builtOn = () => document.querySelector('meta[name="offline-built"]')?.getAttribute('content');

/** For the brief and its exports, which travel away from this banner. */
export function offlineDataNotes(): readonly string[] {
  const built = builtOn();
  return built
    ? [`Figures and documents are those carried in an offline copy made on ${built}; it does not update itself.`]
    : [];
}

export function OfflineNote() {
  const built = builtOn();
  if (!built) return null;
  return (
    <p className="border-b border-[#B45309]/40 bg-[#FFFBEB] px-3 py-1 text-[11px] text-[#92400E]">
      Offline copy made on {built}. It does not update itself, so figures and documents may be out of date. Other files
      opened in this browser may be able to read what you save here.
    </p>
  );
}
