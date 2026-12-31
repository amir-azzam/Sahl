// Ref callbacks for <dialog>.
const focusFirst = (dialog) =>
  (dialog.querySelector("input:not(:disabled)") || dialog.querySelector("h2"))?.focus();

function giveFocusBack(opener) {
  if (document.activeElement !== document.body) return; // a new page already took it
  const target = opener?.isConnected ? opener : document.querySelector("h1");
  target?.focus({ preventScroll: true });
}

export function openDialog(dialog) {
  if (!dialog) return undefined;
  const opener = document.activeElement;
  dialog.showModal();
  focusFirst(dialog);
  // Wait until React removed the dialog. Until then the page behind it can't take the focus.
  return () => queueMicrotask(() => giveFocusBack(opener));
}

// For the content inside: focus again when the content changes while the dialog stays open.
export function focusContent(node) {
  const dialog = node?.closest("dialog");
  if (dialog?.open) focusFirst(dialog);
}
