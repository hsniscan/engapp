// Stray taps in a study session (ADR 0092). "Cevabı göster" and the two answers share one place
// on the screen, so the second tap of a double tap used to give an answer nobody meant, and the
// second tap on "Bildim" opened the next card, or pressed a button of the end screen. A tap right
// after the screen changed under the finger is ignored. The keys 1–4, the Space
// shortcut and Enter in an answer field are deliberate and stay immediate (their key repeat is
// dropped where the keys are read). Pure: the session passes in its clock.

/** A tap this soon after a reveal or a card change belongs to the screen before it. */
export const TAP_GUARD_MS = 400;

/** tap: a button (pointer, or Enter / Space on it); key: a session shortcut or Enter in the answer field. */
export type ActionVia = 'tap' | 'key';

export function isStrayTap(via: ActionVia, now: number, changedAt: number): boolean {
  return via === 'tap' && now - changedAt < TAP_GUARD_MS;
}
