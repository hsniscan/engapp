// The user's answer pace (ADR 0071 B6, ADR 0092): the times to the answer of the last passing
// answers, per card type and way of answering. Kept in `meta` on this device only: never synced,
// never in review_logs. domain/pace.ts turns them into the slow and fast limits.
import {
  addPaceSample,
  type PaceSamples,
  paceThresholds,
  type PaceThresholds,
  removePaceSample,
} from '../domain/pace';
import type { Id } from '../domain/types';
import { db } from './db';
import { getMeta, META, setMeta } from './meta';

const read = async (): Promise<PaceSamples> => (await getMeta<PaceSamples>(META.paceSamples)) ?? {};

/** Read once at the start of a session. */
export async function getPaceThresholds(): Promise<PaceThresholds> {
  return paceThresholds(await read());
}

/** Remember an answer's time (domain addPaceSample decides whether it counts). */
export async function recordPace(answer: Parameters<typeof addPaceSample>[1]): Promise<void> {
  await db.transaction('rw', db.meta, async () => {
    const before = await read();
    const after = addPaceSample(before, answer);
    if (after !== before) await setMeta(META.paceSamples, after);
  });
}

/** The answer was undone. */
export async function forgetPace(logId: Id): Promise<void> {
  await db.transaction('rw', db.meta, async () => {
    await setMeta(META.paceSamples, removePaceSample(await read(), logId));
  });
}
