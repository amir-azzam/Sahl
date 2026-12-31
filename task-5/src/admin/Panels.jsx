// The contents of the side panel: two read-only views and three forms.
import { useState } from "react";
import { Button, Field, LoadMessage, MoneyField, Note, Rows, SelectField } from "../shared/controls.jsx";
import { focusContent, openDialog } from "../shared/dialog.js";
import { Icon } from "../shared/icons.jsx";
import { signed } from "../shared/money.js";
import { phoneText } from "../shared/phone.js";
import { useQuery } from "../shared/query.js";
import { useAction } from "../shared/useAction.js";
import { api, post, queryText } from "./api.js";
import { accountStatus, egp, KYC_NAMES, otherSide, walletChange, when } from "./helpers.js";
import { customerQuery, customerTxnsQuery, listQuery, refreshAll } from "./queries.js";
import { closePanel, notify } from "./uiState.js";
import { Mono } from "./ui.jsx";

const PANELS = {
  txn: TransactionPanel,
  customer: CustomerPanel,
  bill: BillForm,
  company: CompanyForm,
  institution: InstitutionForm,
};

export function Drawer({ panel }) {
  const Content = PANELS[panel.type];

  function closeWithKey(event) {
    event.preventDefault();
    closePanel();
  }

  return (
    <dialog ref={openDialog} aria-labelledby="panel-title" onCancel={closeWithKey} onClose={closePanel}
      onMouseDown={(event) => event.target === event.currentTarget && closePanel()}
      className="my-0 mr-0 ml-auto h-full max-h-full w-[460px] max-w-full border-l border-line bg-surface p-0 text-ink backdrop:bg-shade">
      <div key={panel.id} ref={focusContent} className="flex min-h-full flex-col gap-6 p-7">
        <Content {...panel} />
      </div>
    </dialog>
  );
}

function PanelHead({ title, sub }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <h2 id="panel-title" tabIndex={-1}>{title}</h2>
        {sub && <p className="mt-1 text-[14px]/[20px] text-secondary">{sub}</p>}
      </div>
      <button type="button" aria-label="Close" onClick={closePanel}
        className="-mt-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-secondary hover:bg-raised">
        <Icon name="close" />
      </button>
    </div>
  );
}

function TransactionPanel({ record: txn, people }) {
  const who = (id) => (
    <>
      {people[id]?.name || `#${id}`}
      <br />
      <Mono>{phoneText(people[id]?.phone || "")}</Mono>
    </>
  );
  const [otherName] = otherSide(txn, people);

  return (
    <>
      <PanelHead title={txn.kind} sub={when(txn.time)} />
      <Rows rows={[
        ["Reference", <Mono>{txn.ref_id}</Mono>],
        ["Customer", who(txn.customer)],
        ...(txn.receiver ? [["Receiver", who(txn.receiver)]] : [["Other side", otherName]]),
        ["Details", txn.details || "–"],
        ["Amount", egp(txn.amount)],
        ["Fee (Sahl profit)", egp(txn.fee)],
        ["Customer’s wallet change", signed(walletChange(txn)), "total"],
      ]} />
      <p className="text-[14px]/[20px] text-muted">Transactions are a money record, so they can’t be edited or deleted.</p>
    </>
  );
}

// Staff can pause an account and end the pause. It does not change the on/off switch.
export function PauseButton({ customer }) {
  const { run, isBusy, error } = useAction();
  const isPaused = customer.kyc_paused;

  async function change() {
    const answer = await post(`staff/customers/${customer.id}/kyc-pause/`, { is_paused: !isPaused });
    notify(answer.detail);
    refreshAll();
  }

  return (
    <div className="grid justify-items-start gap-2">
      <Button look="quiet" disabled={isBusy} onClick={() => run(change)}>{isPaused ? "End pause" : "Pause account"}</Button>
      {error && <Note isBad>{error}</Note>}
    </div>
  );
}

function CustomerPanel({ record }) {
  const fresh = useQuery(customerQuery, [record.id]);
  const customer = fresh.data || record;
  const isActive = customer.is_active;
  const { run, isBusy, error } = useAction();

  async function toggleActive() {
    if (isActive && !confirm(`Turn off ${customer.name}'s account?`)) return;
    const answer = await post(`staff/customers/${customer.id}/active/`, { is_active: !isActive });
    notify(answer.detail);
    refreshAll();
  }

  return (
    <>
      <PanelHead title={customer.name} sub={<Mono>{phoneText(customer.phone)}</Mono>} />
      {fresh.error && <LoadMessage error={fresh.error} />}
      <Rows rows={[
        ["Balance", egp(customer.balance), "total"],
        ["Mobile credit", egp(customer.credit)],
        ...(!isActive ? [["Account", <span className="text-error">Turned off</span>]] : []),
        ...(customer.kyc_status !== "approved" ? [["National ID", KYC_NAMES[customer.kyc_status]]] : []),
        ...(accountStatus(customer) !== "Active" ? [["Status", accountStatus(customer)]] : []),
        ["Customer ID", `#${customer.id}`],
      ]} />
      <PauseButton customer={customer} />
      <section className="grid gap-2">
        <h3>Recent transactions</h3>
        <CustomerTransactions customer={customer} />
      </section>
      <div className="mt-auto grid gap-2 border-t border-line pt-5">
        <Button look={isActive ? "danger" : "primary"} disabled={isBusy} onClick={() => run(toggleActive)}>
          {isActive ? "Turn account off" : "Turn account on"}
        </Button>
        <p className="text-[13px]/[20px] text-muted">
          {isActive
            ? "The customer is logged out and can’t use the app until you turn it back on."
            : "The customer can log in again with their PIN."}
        </p>
        {error && <Note isBad>{error}</Note>}
      </div>
    </>
  );
}

function CustomerTransactions({ customer }) {
  const { data, error } = useQuery(customerTxnsQuery, [customer.id]);

  if (!data) return <LoadMessage error={error} onRetry={() => customerTxnsQuery.reload()} />;
  if (data.txns.length === 0) return <p className="text-muted">No transactions yet.</p>;

  return (
    <ul>
      {data.txns.map((txn) => {
        const isReceiver = txn.receiver === customer.id;
        const [other] = otherSide(txn, data.people, customer.phone);
        return (
          <li key={txn.id} className="flex items-center justify-between gap-4 border-t border-line py-2.5 first:border-t-0">
            <div className="min-w-0">
              <div className="truncate text-[14px]/[20px] font-medium">{txn.kind === "Send money" ? other : txn.kind}</div>
              <div className="text-[13px]/[20px] text-muted">{when(txn.time)}</div>
              <div className="text-muted"><Mono>{txn.ref_id}</Mono></div>
            </div>
            <span className="text-[14px]/[20px] font-semibold whitespace-nowrap tabular-nums">{signed(walletChange(txn, isReceiver))}</span>
          </li>
        );
      })}
    </ul>
  );
}

// The form all three editors share. With a record it edits, without one it adds.
//   path      API name, e.g. "bills"
//   noun      used in the buttons and messages, e.g. "bill"
//   getBody   () => the JSON sent to Django
function EditForm({ path, noun, record, title, sub, getBody, inUseText, children }) {
  const { run, isBusy, error } = useAction();
  const url = record ? `${path}/${record.id}/` : `${path}/`;
  const nounAtStart = noun[0].toUpperCase() + noun.slice(1);

  function finish(message) {
    notify(message);
    closePanel();
    refreshAll();
  }

  async function save() {
    await api(url, { method: record ? "PATCH" : "POST", body: getBody() });
    finish(`${nounAtStart} ${record ? "saved" : "added"}`);
  }

  async function remove() {
    if (!confirm(`Delete ${record.name || `this ${noun}`}?`)) return;
    try {
      await api(url, { method: "DELETE" });
    } catch (problem) {
      if (inUseText && /protect|referenc/i.test(problem.message)) throw new Error(inUseText);
      throw problem;
    }
    finish(`${nounAtStart} deleted`);
  }

  function submit(event) {
    event.preventDefault();
    run(save);
  }

  return (
    <>
      <PanelHead title={title} sub={sub} />
      <form className="grid gap-4" onSubmit={submit}>
        {children}
        {error && <Note isBad>{error}</Note>}
        <Button type="submit" disabled={isBusy}>{record ? "Save changes" : `Add ${noun}`}</Button>
        {record && <Button look="quiet" className="text-error!" disabled={isBusy} onClick={() => run(remove)}>Delete {noun}</Button>}
      </form>
    </>
  );
}

function Check({ label, checked, onChange }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]/[20px] font-medium">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="size-5 accent-fill" />
      {label}
    </label>
  );
}

const COMPANIES = queryText({ per_page: 100, "sort[]": "name" });

function BillForm({ record: bill }) {
  const [companyId, setCompanyId] = useState(bill?.company);
  const [billId, setBillId] = useState(bill?.bill_id || "");
  const [amount, setAmount] = useState(bill?.amount || "");
  const [isPaid, setIsPaid] = useState(Boolean(bill?.is_paid));
  const { data, error } = useQuery(listQuery, ["companies", COMPANIES]);

  if (!data) {
    return (
      <>
        <PanelHead title="Bill" />
        <LoadMessage error={error} onRetry={() => listQuery.entry(["companies", COMPANIES]).reload()} />
      </>
    );
  }
  const company = data.companies.find((item) => item.id === companyId) || data.companies[0];
  const hint = !company ? "" : company.uses_phone
    ? "This company uses the customer's phone number (11 digits)."
    : `Customer types their ${company.id_label.toLowerCase()}.`;

  // Django only lets staff change the amount and the paid mark of an existing bill.
  const getBody = () =>
    bill ? { amount: amount.trim(), is_paid: isPaid } : { company: company.id, bill_id: billId.trim(), amount: amount.trim() };

  return (
    <EditForm path="bills" noun="bill" record={bill} title={bill ? "Edit bill" : "Add a bill"}
      sub={bill ? "Change the amount or mark it paid or unpaid." : "The customer finds it with the company's ID or their phone."}
      getBody={getBody}>
      <SelectField id="company" label="Company" value={company?.id} disabled={Boolean(bill)}
        onChange={(value) => setCompanyId(Number(value))}>
        {data.companies.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.category})</option>)}
      </SelectField>
      <Field id="bill_id" label="Bill ID" hint={hint} value={billId} onChange={setBillId} inputMode="numeric" disabled={Boolean(bill)} required />
      <MoneyField id="amount" label="Amount" value={amount} onChange={setAmount} required />
      {bill && <Check label="Paid" checked={isPaid} onChange={setIsPaid} />}
    </EditForm>
  );
}

function CompanyForm({ record: company }) {
  const [name, setName] = useState(company?.name || "");
  const [category, setCategory] = useState(company?.category || "");
  const [idLabel, setIdLabel] = useState(company?.id_label || "");
  const [usesPhone, setUsesPhone] = useState(Boolean(company?.uses_phone));

  return (
    <EditForm path="companies" noun="company" record={company} title={company ? company.name : "Add company"}
      sub="Shown to customers in Pay bill." inUseText="Can't delete: this company has bills or payments."
      getBody={() => ({ name: name.trim(), category: category.trim(), id_label: idLabel.trim(), uses_phone: usesPhone })}>
      <Field id="name" label="Name" value={name} onChange={setName} required />
      <Field id="category" label="Category" placeholder="Electricity, Water, Gas, Internet…" value={category} onChange={setCategory} required />
      <Field id="id_label" label="ID label" placeholder="Landline number" hint="What the customer types to find their bill."
        value={idLabel} onChange={setIdLabel} required />
      <Check label="Use the customer's phone number as the ID" checked={usesPhone} onChange={setUsesPhone} />
    </EditForm>
  );
}

function InstitutionForm({ record: institution }) {
  const [name, setName] = useState(institution?.name || "");
  const [kind, setKind] = useState(institution?.kind || "School");

  return (
    <EditForm path="institutions" noun="school or college" record={institution}
      title={institution ? institution.name : "Add school or college"} sub="Shown to customers in Tuition."
      inUseText="Can't delete: it has tuition payments." getBody={() => ({ name: name.trim(), kind })}>
      <Field id="name" label="Name" value={name} onChange={setName} required />
      <SelectField id="kind" label="Type" value={kind} onChange={setKind}>
        <option>School</option>
        <option>College</option>
      </SelectField>
    </EditForm>
  );
}
