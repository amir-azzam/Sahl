import { Note } from "../shared/controls.jsx";
import { OFF } from "../api.js";
import { bankPoll, bankQuery } from "../queries.js";
import { usePoll } from "../shared/poll.js";
import { useQuery } from "../shared/query.js";
import { AutoAccept } from "./AutoAccept.jsx";
import { PendingDeposits } from "./PendingDeposits.jsx";
import { RecentDecisions } from "./RecentDecisions.jsx";

export function BankApprovals({ isShown }) {
  const { data, error } = useQuery(bankQuery);
  usePoll(bankPoll, isShown);

  if (error === OFF) return <Note isBad>{OFF}</Note>;

  return (
    <div className="grid gap-6">
      <AutoAccept isOn={data?.auto_approve_deposits} />
      {error && <Note isBad>{error}</Note>}
      {!data && !error && <p role="status" className="text-muted">Loading…</p>}
      {data && (
        <>
          <PendingDeposits pending={data.pending} isAuto={data.auto_approve_deposits} />
          <RecentDecisions recent={data.recent} />
        </>
      )}
    </div>
  );
}
