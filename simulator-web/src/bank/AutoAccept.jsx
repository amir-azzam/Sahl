import { setAutoApprove } from "../api.js";
import { bankQuery } from "../queries.js";
import { Note, Switch } from "../shared/controls.jsx";
import { useAction } from "../shared/useAction.js";

// isOn is what the server confirmed, or undefined while it is unknown.
export function AutoAccept({ isOn }) {
  const { run, isBusy, error } = useAction();

  async function change(next) {
    try {
      await setAutoApprove(next);
    } finally {
      await bankQuery.reload();
    }
  }

  return (
    <div className="rounded-panel border border-line bg-surface px-6 py-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[24px]/[32px]!">Bank approvals</h1>
        <Switch label="Auto-accept deposits" checked={Boolean(isOn)} disabled={isOn === undefined || isBusy}
          onChange={(next) => run(() => change(next))} />
      </div>
      {isOn !== undefined && (
        <p className="text-[14px]/[20px] text-secondary">
          {isOn ? "New deposits reach the wallet at once." : "New deposits wait here for your decision."}
        </p>
      )}
      {error && <Note isBad>{error}</Note>}
    </div>
  );
}
