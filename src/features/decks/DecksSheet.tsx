// "Destelerim": the user's decks as a sheet over their words (ADR 0092). Each row opens the
// deck's own page; "Yeni deste" makes one by rules or by hand.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { createDeck, logError } from '@/data';
import { findTagDeck, getMyDecks } from '@/data/deckHub';
import { cleanDeckName, MAX_DECK_NAME } from '@/domain/deckFilter';
import { cleanTag } from '@/domain/tags';
import {
  Button,
  Dialog,
  DialogClose,
  DropdownMenu,
  ListGroup,
  ListRow,
  Skeleton,
  TextField,
  toast,
} from '@/ui';
import { useLevelData } from '@/features/levels/useLevelData';
import { DeckEditorDialog } from './DeckEditorDialog';
import { nf } from './deckUi';

export function DecksSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [manual, setManual] = useState(false);
  const start = (which: (o: boolean) => void) => () => {
    onOpenChange(false);
    which(true);
  };
  return (
    <>
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title={t('deckHub.mine.decks')}
        footer={
          <DropdownMenu
            label={t('deckHub.mine.newTitle')}
            align="center"
            trigger={<Button variant="secondary">{t('deckHub.mine.newTitle')}</Button>}
            items={[
              { label: t('deckHub.mine.byRules'), onSelect: start(setEditing) },
              { label: t('deckHub.mine.byHand'), onSelect: start(setManual) },
            ]}
          />
        }
      >
        {open && <DeckList />}
      </Dialog>
      <DeckEditorDialog
        open={editing}
        onOpenChange={setEditing}
        deck={null}
        onSaved={(d) => void navigate(`/decks/${encodeURIComponent(d.id)}`)}
      />
      <ManualDeckDialog open={manual} onOpenChange={setManual} />
    </>
  );
}

/** Mounted only while the sheet is open: counting every deck reads all words. */
function DeckList() {
  const { t } = useTranslation();
  const levelData = useLevelData();
  const data = useLiveQuery(() => getMyDecks(), [levelData]);
  if (!data)
    return (
      <div aria-busy="true">
        <Skeleton lines={4} />
      </div>
    );
  if (data.decks.length === 0)
    return <p className="px-1 text-body text-fg-muted">{t('deckHub.mine.empty')}</p>;
  return (
    <ListGroup plain aria-label={t('deckHub.mine.decks')}>
      {data.decks.map((d) => (
        <ListRow
          key={d.deck.id}
          to={`/decks/${encodeURIComponent(d.deck.id)}`}
          title={d.deck.name}
          description={
            d.mix
              ? t('deckHub.words', { count: d.mix.total, formatted: nf.format(d.mix.total) })
              : t('deckHub.mine.needsUpdate')
          }
          meta={d.dueToday > 0 ? t('deckHub.mine.dueBadge', { count: d.dueToday }) : undefined}
          gutter="page"
        />
      ))}
    </ListGroup>
  );
}

/** "Elle seç": a deck on a tag of its own name; words are picked on its page. */
function ManualDeckDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const clean = cleanTag(cleanDeckName(name));
  const create = async () => {
    // Enter and the button share this guard: one deck per name, never two (B10).
    if (!clean || busy) return;
    setBusy(true);
    try {
      if (await findTagDeck(clean)) {
        setError(t('deckHub.manual.exists'));
        return;
      }
      const deck = await createDeck({ name: clean, filter: { v: 1, tags: [clean] } });
      onOpenChange(false);
      setName('');
      void navigate(`/decks/${encodeURIComponent(deck.id)}?pick=1`);
    } catch (e) {
      void logError(e, 'Decks.manual');
      toast({ title: t('decks.failed'), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('deckHub.manual.title')}
      description={t('deckHub.manual.body')}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button loading={busy} disabled={!clean || busy} onClick={() => void create()}>
            {t('deckHub.manual.create')}
          </Button>
        </>
      }
    >
      <TextField
        label={t('deckHub.manual.name')}
        placeholder={t('deckHub.manual.placeholder')}
        value={name}
        maxLength={MAX_DECK_NAME}
        error={error}
        onChange={(e) => {
          setName(e.target.value);
          setError(undefined);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void create();
        }}
        autoComplete="off"
      />
    </Dialog>
  );
}
