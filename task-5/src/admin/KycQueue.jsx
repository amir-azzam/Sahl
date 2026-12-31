// National ID checks: the waiting queue on the left, the chosen ID on the right.
import { useState } from "react";
import { Avatar, Button, LoadMessage, Note, TextButton } from "../shared/controls.jsx";
import { clockText, dayName, shortDate } from "../shared/dates.js";
import { phoneText } from "../shared/phone.js";
import { PrivatePhoto } from "../shared/PrivatePhoto.jsx";
import { useQuery } from "../shared/query.js";
import { useAction } from "../shared/useAction.js";
import { getPhoto, post, queryText } from "./api.js";
import { accountStatus, count, nationalIdText } from "./helpers.js";
import { PauseButton } from "./Panels.jsx";
import { customerQuery, listQuery, refreshAll } from "./queries.js";
import { setParams } from "./route.js";
import { notify } from "./uiState.js";
import { Mono, Pager, PageTop } from "./ui.jsx";

// The time of today's uploads, the date of older ones.
function sentAt(value) {
  const date = new Date(value);
  return dayName(date) === "Today" ? clockText(date) : shortDate(date);
}

const ROW =
  "group relative flex w-full items-center gap-3.5 rounded-2xl px-3 py-3 text-left hover:bg-raised/60 " +
  "aria-[current]:bg-soft aria-[current]:before:absolute aria-[current]:before:inset-y-3 aria-[current]:before:left-0 " +
  "aria-[current]:before:w-0.5 aria-[current]:before:bg-accent";

// The queue fills the height of the window, beside the sidebar.
export function KycQueue({ params }) {
  const { page = "1" } = params;
  const query = ["staff/kyc", queryText({ status: "pending", page })];
  const { data, error } = useQuery(listQuery, query);
  const [chosenId, setChosenId] = useState(null);
  const list = data?.submissions || [];
  // After a decision the chosen ID is gone, so the next waiting one shows.
  const current = list.find((item) => item.id === chosenId) || list[0];

  return (
    <div className="grid min-h-screen grid-cols-[328px_minmax(0,1fr)]">
      <section className="flex flex-col gap-6 border-r border-line bg-surface px-3 py-10">
        <div className="px-3">
          <PageTop title="ID checks" sub={data ? `${count(data.meta.total_results)} waiting for review` : ""} />
        </div>
        {error && <div className="px-3"><LoadMessage error={error} onRetry={() => listQuery.entry(query).reload()} /></div>}
        {!data && !error && <div className="px-3"><LoadMessage /></div>}
        <ul className="grid gap-1">
          {list.map((item) => (
            <li key={item.id}>
              <button type="button" aria-current={item.id === current.id || undefined} onClick={() => setChosenId(item.id)} className={ROW}>
                <Avatar name={item.customer.name} className="group-aria-[current]:bg-open" />
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-semibold">{item.customer.name}</span>
                  <span className="text-secondary"><Mono>{phoneText(item.customer.phone)}</Mono></span>
                </span>
                <span className="text-[13px]/[20px] text-muted">{sentAt(item.created_at)}</span>
              </button>
            </li>
          ))}
        </ul>
        {data?.meta.total_pages > 1 && <div className="mt-auto"><Pager meta={data.meta} onPage={(next) => setParams({ page: String(next) })} /></div>}
      </section>
      <div className="px-10 py-10 max-[1240px]:px-6">
        {data && !current && <p className="text-muted">No IDs are waiting for review.</p>}
        {current && <Inspection key={current.id} submission={current} />}
      </div>
    </div>
  );
}

// What the account can do now, in one line under its status.
function statusNote(status) {
  if (status === "Active") return "All wallet services are open.";
  if (status.startsWith("Grace")) return "All wallet services stay open until then.";
  return "Can only withdraw, receive money, and use an existing card until it expires.";
}

function Inspection({ submission }) {
  const [hasBackShown, setHasBackShown] = useState(false);
  const [isRejecting, setIsRejecting] = useState(false);
  const [note, setNote] = useState("");
  const { run, isBusy, error, setError } = useAction();
  const fresh = useQuery(customerQuery, [submission.customer.id]);
  const customer = fresh.data || submission.customer;
  const path = (side) => `kyc/submissions/${submission.id}/file/${side}/`;

  async function decide(decision) {
    await post(`staff/kyc/${submission.id}/review/`, { decision, note: decision === "reject" ? note.trim() : "" });
    notify(decision === "approve" ? `Approved ${submission.customer.name}.` : `Rejected ${submission.customer.name}.`);
    refreshAll();
  }

  function reject() {
    if (!note.trim()) setError("Write why the ID is rejected.");
    else run(() => decide("reject"));
  }

  function cancelReject() {
    setIsRejecting(false);
    setError("");
  }

  const status = accountStatus(customer);
  const facts = [
    ["Name on ID", submission.full_legal_name],
    ["Wallet name", submission.customer.name],
    ["National ID number", <Mono>{nationalIdText(submission.national_id_number)}</Mono>],
    ["Phone number", <Mono>{phoneText(submission.customer.phone)}</Mono>],
  ];

  return (
    <div className="mx-auto grid w-full max-w-[600px] content-start gap-6">
      <div className="grid gap-3">
        <PrivatePhoto key={path("front")} fetchPhoto={getPhoto} path={path("front")} alt={`Front of the ID of ${submission.customer.name}`} className="rounded-2xl! bg-raised" />
        {submission.has_back && (hasBackShown
          ? <PrivatePhoto key={path("back")} fetchPhoto={getPhoto} path={path("back")} alt={`Back of the ID of ${submission.customer.name}`} className="rounded-2xl! bg-raised" />
          : <TextButton className="justify-self-start" onClick={() => setHasBackShown(true)}>Show back</TextButton>)}
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[13px]/[20px] text-muted">{label}</dt>
            <dd className="text-[16px]/[24px] font-medium break-words">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-3">
        {isRejecting && (
          <div className="grid gap-2">
            <label htmlFor="reject-note" className="text-[14px]/[20px] font-medium text-secondary">Why is it rejected? The customer reads this.</label>
            <textarea id="reject-note" rows={3} maxLength={200} autoFocus value={note}
              onChange={(event) => { setNote(event.target.value); setError(""); }}
              className="w-full rounded-control border border-edge bg-surface px-4 py-3 text-[15px]/[22px]" />
          </div>
        )}
        {error && <Note isBad>{error}</Note>}
        <div className="flex flex-wrap gap-3">
          <Button className="min-w-36" hidden={isRejecting} disabled={isBusy} onClick={() => run(() => decide("approve"))}>Approve</Button>
          {isRejecting ? (
            <>
              <Button look="danger" disabled={isBusy} onClick={reject}>Reject ID</Button>
              <Button look="quiet" disabled={isBusy} onClick={cancelReject}>Cancel</Button>
            </>
          ) : (
            <Button look="quiet" className="min-w-36" disabled={isBusy} onClick={() => setIsRejecting(true)}>Reject</Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
        <div className="min-w-0 flex-1">
          <p><span className="text-muted">Account status</span> <span className="ml-2 font-semibold">{status}</span></p>
          <p className="text-[13px]/[20px] text-muted">{statusNote(status)}</p>
        </div>
        <PauseButton customer={customer} />
      </div>
    </div>
  );
}
