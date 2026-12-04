import { createContext, useContext } from "react";

// pressing Enter moves to the next input in the same table/group instead of submitting or doing nothing
export function focusNextInput(e) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const container = e.currentTarget.closest("table") || e.currentTarget.closest(".vt-input-flow");
  if (!container) return;
  const inputs = Array.from(container.querySelectorAll("input"));
  const idx = inputs.indexOf(e.currentTarget);
  if (idx > -1 && idx < inputs.length - 1) inputs[idx + 1].focus();
}

// Fenêtre de confirmation ValTrack (remplace window.confirm) :
//   const confirm = useConfirm();
//   if (await confirm({ title, message, confirmLabel, danger: true })) …
// Sans <ConfirmHost> au-dessus, on retombe sur la confirmation du navigateur.
export const ConfirmContext = createContext((options) => Promise.resolve(window.confirm([options.title, options.message].filter(Boolean).join("\n\n"))));
export const useConfirm = () => useContext(ConfirmContext);
