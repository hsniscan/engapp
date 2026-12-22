// "Türkçe ve renkleri hazırla" (decision 0095): one tap prepares both, the Turkish of the card
// sentences that have none and the parts (colours) of those that have it. The same short text
// and button in two places: the menu's sheet in Kelimeler, and one note above the word list that
// can be closed for good. Nothing is sent before the tap, and the text says what is sent.
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getMeta, logError, missingCardTurkish, setMeta } from '@/data';
import { useAuth } from '@/features/auth/session';
import { nf } from '@/features/decks/deckUi';
import { HomeNote } from '@/features/home/HomeNote';
import { useNow } from '@/features/settings/useNow';
import { Button, buttonClasses, Dialog, ProgressBar, Skeleton } from '@/ui';
import { startFill, stopFill, useFill } from './fillRunner';

const DISMISS_KEY = 'missing_turkish_note_closed';

/** The day's limit ended the last run, today: no button that cannot work (compose does the same). */
function useAtLimit(): boolean {
  const { running, outcome, endedAt } = useFill();
  const now = useNow();
  return (
    !running &&
    outcome === 'limit' &&
    endedAt !== null &&
    new Date(endedAt).toDateString() === new Date(now).toDateString()
  );
}

interface Open {
  /** Without Turkish. */
  missing: number;
  /** With Turkish, without parts (not those that came back without any: data/sentenceParts.ts). */
  colour: number;
}

function useOpen(): Open | undefined {
  return useLiveQuery(async () => {
    const { missing, withoutParts = 0 } = await missingCardTurkish();
    return { missing, colour: withoutParts };
  }, []);
}
const NOTHING: Open = { missing: 0, colour: 0 };
const openCount = (o: Open) => o.missing + o.colour;

/** The note's title: what is missing most, or that it is running. */
function useTitle({ missing, colour }: Open): string {
  const { t } = useTranslation();
  const { running } = useFill();
  if (running) return t('missingTr.running');
  return missing > 0
    ? t('missingTr.count', { count: missing, n: nf.format(missing) })
    : colour > 0
      ? t('missingTr.colour', { count: colour, n: nf.format(colour) })
      : t('missingTr.none');
}

function FillText({ open, sheet }: { open: Open; sheet?: boolean }) {
  const { t } = useTranslation();
  const { running, progress, outcome } = useFill();
  const { missing, colour } = open;
  const count = openCount(open);
  if (running)
    return (
      <div className="flex flex-col gap-2 py-1">
        <ProgressBar
          value={progress?.done ?? 0}
          max={Math.max(1, progress?.total ?? count)}
          size="md"
          label={t('missingTr.running')}
          valueText={t('missingTr.progress', {
            done: nf.format(progress?.done ?? 0),
            total: nf.format(progress?.total ?? count),
          })}
        />
        <p aria-hidden="true" className="tabular">
          {nf.format(progress?.done ?? 0)} / {nf.format(progress?.total ?? count)}
        </p>
      </div>
    );
  if (count === 0) return outcome ? <p role="status">{t('missingTr.done')}</p> : null;
  return (
    <>
      {outcome && outcome !== 'done' && (
        <p role="status" className="text-fg" data-testid="missing-tr-outcome">
          {t(`missingTr.outcome.${outcome}`)}
        </p>
      )}
      {/* The note's title has the first number already. */}
      {(sheet || (missing > 0 && colour > 0)) && (
        <p>
          {[
            sheet && missing > 0 && `${t('missingTr.count', { count: missing, n: nf.format(missing) })}.`,
            colour > 0 && `${t('missingTr.colour', { count: colour, n: nf.format(colour) })}.`,
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      )}
      <p>{t('missingTr.sent')}</p>
    </>
  );
}

function FillButton({ open, size }: { open: Open; size: 'sm' | 'md' }) {
  const { t } = useTranslation();
  const { running, stopping, outcome } = useFill();
  const atLimit = useAtLimit();
  const { status } = useAuth();
  if (running)
    return (
      <Button size={size} variant="tonal" disabled={stopping} onClick={stopFill}>
        {t(stopping ? 'missingTr.stopping' : 'missingTr.stop')}
      </Button>
    );
  if (openCount(open) === 0) return null;
  if (atLimit) return null;
  if (status === 'guest' || status === 'unavailable' || outcome === 'signin')
    return (
      <Link to="/auth" className={buttonClasses({ size, variant: 'tonal' })}>
        {t('missingTr.signIn')}
      </Link>
    );
  return (
    <Button size={size} variant="tonal" wrap onClick={() => void startFill()}>
      {t(outcome ? 'missingTr.resume' : 'missingTr.start')}
    </Button>
  );
}

/** Above the word list: only with an account, only while something is missing, until closed. */
export function MissingTurkishNote() {
  const open = useOpen() ?? NOTHING;
  const closed = useLiveQuery(async () => (await getMeta<boolean>(DISMISS_KEY)) === true, []);
  const { running } = useFill();
  const { status } = useAuth();
  const atLimit = useAtLimit();
  const title = useTitle(open);
  if (!running && (closed !== false || openCount(open) === 0 || status !== 'signed_in')) return null;
  return (
    <HomeNote
      titleId="missing-tr-title"
      data-testid="missing-tr-note"
      className="mb-2"
      title={title}
      onClose={
        running
          ? undefined
          : () =>
              void setMeta(DISMISS_KEY, true).catch(
                (e: unknown) => void logError(e, 'parts.missingNote'),
              )
      }
      actions={!atLimit ? <FillButton open={open} size="sm" /> : undefined}
    >
      <FillText open={open} />
    </HomeNote>
  );
}

/** From "Diğer işlemler". Closing it does not stop a run. */
export function MissingTurkishDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const data = useOpen();
  const { running } = useFill();
  const atLimit = useAtLimit();
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t(running ? 'missingTr.running' : !data || openCount(data) > 0 ? 'missingTr.sheet' : 'missingTr.none')}
      footer={data && !atLimit && <FillButton open={data} size="md" />}
    >
      <div className="flex flex-col gap-2 text-body text-fg-muted" data-testid="missing-tr-sheet">
        {data ? <FillText open={data} sheet /> : <Skeleton lines={2} />}
      </div>
    </Dialog>
  );
}
