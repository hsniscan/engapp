// Kelimeler → "Hazır desteler" (ADR 0092; was Keşfet → Desteler): every ready-made deck, from the
// word bank on the device. The bank is pulled when the tab opens (public data, throttled).
import { DeckCatalog } from './DeckCatalog';
import { useBankData, useFalseFriends, useWordBankDownload } from './suggested';

export function ReadyTab({ q }: { q: string }) {
  const { download, retry } = useWordBankDownload();
  return (
    <DeckCatalog
      data={useBankData()}
      ffNotes={useFalseFriends()}
      download={download}
      onRetry={retry}
      q={q}
    />
  );
}
