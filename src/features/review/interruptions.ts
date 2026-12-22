// What takes the learner away from the question (ADR 0092): the page is hidden, or a dialog,
// sheet or menu lies over the card. The time to the answer then says nothing about recall, so
// the session gives that card no pace. Every overlay of the app is a Radix portal added to
// <body>, so one observer sees them all, whichever part of the card opened it.
const OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"]';

/** Something covers the card right now. */
export function isInterrupted(): boolean {
  return document.visibilityState === 'hidden' || document.querySelector(OVERLAY) !== null;
}

/** Calls back whenever the page is hidden or an overlay opens; returns the cleanup. */
export function watchInterruptions(onInterrupt: () => void): () => void {
  const check = () => {
    if (isInterrupted()) onInterrupt();
  };
  const observer = new MutationObserver(check);
  observer.observe(document.body, { childList: true });
  document.addEventListener('visibilitychange', check);
  return () => {
    observer.disconnect();
    document.removeEventListener('visibilitychange', check);
  };
}
