// Merge rule for a pulled row whose HLC equals the local row's (the same write).
//
// An app version that does not know a column drops it when it pulls a row (zod strips unknown
// keys); after the update, the Dexie upgrade fills the column with its "unset" value (notes
// level_override = null, settings level_source = 'default' / 'manual', level_locked = false…).
// The local row then has the same HLC as the server's but lacks what another device stored
// there. Last-writer-wins skips an equal HLC, so the device would keep the unset value and its
// next edit would push it over the real one (a level the user set, a locked level). Pushes of
// an older app version leave the column out, and the server keeps it (_sync_upsert, İP2), so
// the echo of such a push has the same problem.
//
// Same HLC = same write, so the server's copy can only know more: take its value for these
// columns when it is set (not the unset value) and the local one differs. An unset server
// value never overwrites a local one (a backend from before the column's migration answers
// without it, and the pull schema fills the default).

/** Columns added after v0.1 per table, with their unset value. */
const LATE_COLUMNS: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  notes: { level_override: null },
  // v0.7 (decision 0095)
  senses: { source_sentence_parts: null },
  // Learning model (ADR 0041): derived from the logs, so a recompute heals them anyway; taking
  // the server's value keeps the row equal to it until then.
  cards: { ramp_step: 0, learned_at: null },
  sources: { topics: null },
  settings: {
    interests: null,
    muted_topics: null,
    example_tr_visible: null,
    example_contexts: null,
    level_source: 'default',
    level_updated_at: null,
    level_locked: false,
    level_change: null,
    show_easy_candidates: null,
    // v0.3 İP3. catchup_auto defaults to true, so its "unset" is only a missing key or null
    // (undefined here: a stored false is a real choice and must be taken).
    daily_capacity_min: null,
    catchup_auto: undefined,
    vacation: null,
    vacation_history: null,
    fsrs_params_prev: null,
    fsrs_opt_at: null,
    notify: null,
    // v0.3 İP7
    goals: null,
    // v0.4 İP3
    show_image_front: null,
    // v0.4 İP8: default on, so a stored false is a real choice (unset = missing or null only).
    image_cards: undefined,
    // v0.4 new-card order (decision 0039)
    new_card_order: null,
    // v0.5 İP1 reading (decision 0043). reader_highlight defaults to on: only missing or null
    // is unset.
    reading_difficulty: null,
    reading_offset: null,
    reader_highlight: undefined,
    // v0.5.1 "Hep tahmin ettir" (decision 0054): absent/null/false = off.
    reader_always_guess: null,
    // v0.5 İP10 streak protections (decision 0052)
    streak_freezes: null,
    // v0.5.2 study options (decision 0062): absent/null = defaults.
    study_options: null,
  },
};

function isUnset(value: unknown, unset: unknown): boolean {
  return (
    value === undefined || value === null || value === unset || (unset === null && value === false)
  );
}

function same(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/**
 * `local` with the late columns `remote` (same HLC) has set and `local` lacks or holds
 * differently. Returns `local` itself when there is nothing to take.
 */
export function fillLateColumns<T extends object>(table: string, remote: object, local: T): T {
  const cols = LATE_COLUMNS[table];
  if (!cols) return local;
  let out = local;
  for (const [col, unset] of Object.entries(cols)) {
    const theirs = (remote as Record<string, unknown>)[col];
    if (isUnset(theirs, unset)) continue;
    if (same(theirs, (local as Record<string, unknown>)[col])) continue;
    out = { ...out, [col]: theirs };
  }
  return out;
}

/** A library text's reading row: kind 'graded' pointing at a shared text. */
function isGradedRef(row: unknown): row is { kind: 'graded'; graded_id: string; body: string } {
  const r = row as { kind?: unknown; graded_id?: unknown } | null | undefined;
  return !!r && r.kind === 'graded' && typeof r.graded_id === 'string';
}

/**
 * Library texts are stored by reference on the server (decision 0075): a pulled reading row of
 * a library text has an empty body. The device's own copy of the text (made from the library
 * sentences when it was opened, decision 0054) is kept, so progress and "Devam et" keep working.
 */
export function keepGradedBody<T>(table: string, remote: T, local: unknown): T {
  if (table !== 'texts' || !isGradedRef(remote) || remote.body !== '') return remote;
  const mine = (local as { body?: unknown } | undefined)?.body;
  return typeof mine === 'string' && mine !== '' ? { ...remote, body: mine } : remote;
}

/** A pulled library text without a body on this device (fill it from the library cache). */
export function needsGradedBody(table: string, row: unknown): row is { id: string; graded_id: string; hlc: string } {
  return table === 'texts' && isGradedRef(row) && row.body === '';
}
