import React, { useState } from "react";
import { Icon } from "../shared/icons.jsx";
import { api, getList } from "./api.js";
import { byId, egp, phoneFmt, useLoad, when } from "./helpers.js";
import { ActiveBadge, ErrorBox, Field, LoadingRows } from "./ui.jsx";

// The contents of the side drawer: two read-only panels and three forms.

function PanelHead({ admin, title, sub, subClass }) {
  return (
    <div className="drawer-head">
      <div>
        <h2>{title}</h2>
        <p className={subClass}>{sub}</p>
      </div>
      <button className="icon-btn" onClick={admin.closePanel} aria-label="Close">
        <Icon name="close" />
      </button>
    </div>
  );
}

function Row({ label, isBig = false, children }) {
  return (
    <div className={isBig ? "row big" : "row"}>
      <span className="l">{label}</span>
      <span className="v">{children}</span>
    </div>
  );
}

function PersonRow({ label, person, id }) {
  return (
    <Row label={label}>
      {person?.name || `#${id}`}
      <br />
      <span className="mono">{phoneFmt(person?.phone)}</span>
    </Row>
  );
}

export function TransactionPanel({ admin, txn, people }) {
  return (
    <>
      <PanelHead admin={admin} title={txn.kind} sub={when(txn.time)} />
      <span className="badge ok" style={{ alignSelf: "flex-start" }}>Completed</span>
      <div className="rows">
        <Row label="Reference"><span className="mono">{txn.ref_id}</span></Row>
        <PersonRow label="Customer" person={people[txn.customer]} id={txn.customer} />
        {txn.receiver && (
          <PersonRow label="Receiver" person={people[txn.receiver]} id={txn.receiver} />
        )}
        <Row label="Details">{txn.details}</Row>
        <Row label="Amount">{egp(txn.amount)}</Row>
        <Row label="Fee (Zilo profit)">{egp(txn.fee)}</Row>
        <Row label="Total" isBig>{egp(Number(txn.amount) + Number(txn.fee))}</Row>
      </div>
      <p className="small-note">
        Transactions are a money record, so they can't be edited or deleted.
      </p>
    </>
  );
}

export function CustomerPanel({ admin, customer }) {
  const isActive = customer.is_active;

  async function toggleActive() {
    if (isActive && !confirm(`Turn off ${customer.name}'s account?`)) return;
    try {
      const answer = await api(`staff/customers/${customer.id}/active/`, {
        method: "POST",
        body: { is_active: !isActive },
      });
      admin.notify(answer.detail);
      admin.closePanel();
      admin.reload();
    } catch (problem) {
      admin.notify(problem.message);
    }
  }

  return (
    <>
      <PanelHead
        admin={admin}
        title={customer.name}
        sub={phoneFmt(customer.phone)}
        subClass="mono"
      />
      <div className="rows">
        <Row label="Balance" isBig>{egp(customer.balance)}</Row>
        <Row label="Mobile credit">{egp(customer.credit)}</Row>
        <Row label="Status"><ActiveBadge isActive={isActive} /></Row>
        <Row label="Customer ID">#{customer.id}</Row>
      </div>
      <h3 style={{ margin: "4px 0 0", fontSize: 15 }}>Recent transactions</h3>
      <CustomerTransactions customer={customer} />
      <div className="foot">
        <button
          className={isActive ? "btn btn-danger wide" : "btn btn-success wide"}
          onClick={toggleActive}
        >
          <Icon name={isActive ? "lock" : "check"} />{" "}
          {isActive ? "Turn account off" : "Turn account on"}
        </button>
        <p className="small-note">
          {isActive
            ? "The customer is logged out and can't use the app until you turn it back on."
            : "The customer can log in again with their PIN."}
        </p>
      </div>
    </>
  );
}

// The API filters by sender or by receiver, so ask for both and join the answers.
async function loadCustomerTransactions(id) {
  const params = {
    "include[]": ["customer.*", "receiver.*"],
    "sort[]": "-time",
    per_page: 10,
  };
  const [sent, received] = await Promise.all([
    getList("transactions", { ...params, "filter{customer}": id }),
    getList("transactions", { ...params, "filter{receiver}": id }),
  ]);
  const unique = Object.values(byId([...sent.transactions, ...received.transactions]));
  return {
    txns: unique.sort((a, b) => new Date(b.time) - new Date(a.time)).slice(0, 10),
    people: { ...byId(sent.customers), ...byId(received.customers) },
  };
}

function CustomerTransactions({ customer }) {
  const { data, error } = useLoad(() => loadCustomerTransactions(customer.id), [customer.id]);

  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!data) return <LoadingRows count={3} />;
  if (data.txns.length === 0) {
    return <div className="empty" style={{ padding: 16 }}>No transactions yet.</div>;
  }

  const nameOf = (id) => data.people[id]?.name || "";
  return (
    <div className="mini-list">
      {data.txns.map((txn) => {
        const isReceived = txn.receiver === customer.id;
        const isIncoming = txn.kind === "Cash in" || isReceived;
        const sendTitle = isReceived ? `From ${nameOf(txn.customer)}` : `To ${nameOf(txn.receiver)}`;
        return (
          <div className="mini" key={txn.id}>
            <div>
              <div>{txn.kind === "Send money" ? sendTitle : txn.kind}</div>
              <div className="s">{when(txn.time)} · {txn.ref_id}</div>
            </div>
            <b className={isIncoming ? "in" : ""}>{isIncoming ? "+" : "−"}{egp(txn.amount)}</b>
          </div>
        );
      })}
    </div>
  );
}

// The form all three editors share. With a record it edits, without one it adds.
//   path      API name, e.g. "bills"
//   noun      used in the buttons and messages, e.g. "bill"
//   getBody   (form) => the JSON sent to Django
function EditForm({ admin, path, noun, record, title, sub, getBody, inUseText, children }) {
  const [error, setError] = useState("");
  const url = record ? `${path}/${record.id}/` : `${path}/`;
  const nounAtStart = noun[0].toUpperCase() + noun.slice(1);

  function finish(message) {
    admin.notify(message);
    admin.closePanel();
    admin.reload();
  }

  async function save(event) {
    event.preventDefault();
    const body = getBody(new FormData(event.currentTarget));
    setError("");
    try {
      await api(url, { method: record ? "PATCH" : "POST", body });
      finish(`${nounAtStart} ${record ? "saved" : "added"}`);
    } catch (problem) {
      setError(problem.message);
    }
  }

  async function remove() {
    if (!confirm(`Delete ${record.name || `this ${noun}`}?`)) return;
    try {
      await api(url, { method: "DELETE" });
      finish(`${nounAtStart} deleted`);
    } catch (problem) {
      const isInUse = inUseText && /protect|referenc/i.test(problem.message);
      admin.notify(isInUse ? inUseText : problem.message);
    }
  }

  return (
    <>
      <PanelHead admin={admin} title={title} sub={sub} />
      <form className="drawer-form" onSubmit={save}>
        {children}
        {error && <div className="err">{error}</div>}
        <button className="btn btn-primary wide">{record ? "Save changes" : `Add ${noun}`}</button>
        {record && (
          <button type="button" className="btn btn-danger wide" onClick={remove}>
            <Icon name="trash" /> Delete {noun}
          </button>
        )}
      </form>
    </>
  );
}

export function BillForm({ admin, bill }) {
  const [companyId, setCompanyId] = useState(bill?.company);
  const { data, error } = useLoad(
    () => getList("companies", { per_page: 100, "sort[]": "name" }),
    [],
  );
  const companies = data?.companies || [];
  const company = companies.find((item) => item.id === companyId) || companies[0];

  function getHint() {
    if (!company) return "";
    if (company.uses_phone) return "This company uses the customer's phone number (11 digits).";
    return `Customer types their ${company.id_label.toLowerCase()}.`;
  }

  // Django only lets staff change the amount and the paid mark of an existing bill.
  function getBody(form) {
    const amount = form.get("amount").trim();
    if (bill) return { amount, is_paid: form.has("is_paid") };
    return { company: company.id, bill_id: form.get("bill_id").trim(), amount };
  }

  if (error) return <><PanelHead admin={admin} title="Bill" /><ErrorBox>{error}</ErrorBox></>;
  if (!data) return <LoadingRows count={4} />;

  return (
    <EditForm
      admin={admin}
      path="bills"
      noun="bill"
      record={bill}
      title={bill ? "Edit bill" : "Add a bill"}
      sub={
        bill
          ? "Change the amount or mark it paid / unpaid."
          : "The customer finds it with the company's ID (or their phone)."
      }
      getBody={getBody}
    >
      <Field id="company" label="Company">
        <select
          id="company"
          style={{ width: "100%" }}
          value={company?.id}
          onChange={(event) => setCompanyId(Number(event.target.value))}
          disabled={Boolean(bill)}
        >
          {companies.map((item) => (
            <option key={item.id} value={item.id}>{item.name} ({item.category})</option>
          ))}
        </select>
      </Field>
      <Field
        id="bill_id"
        label="Bill ID"
        hint={getHint()}
        defaultValue={bill?.bill_id}
        inputMode="numeric"
        disabled={Boolean(bill)}
        required
      />
      <Field
        id="amount"
        label="Amount (EGP)"
        defaultValue={bill?.amount}
        inputMode="decimal"
        required
      />
      {bill && (
        <label className="check">
          <input type="checkbox" name="is_paid" defaultChecked={bill.is_paid} /> Paid
        </label>
      )}
    </EditForm>
  );
}

export function CompanyForm({ admin, company }) {
  return (
    <EditForm
      admin={admin}
      path="companies"
      noun="company"
      record={company}
      title={company ? company.name : "Add company"}
      sub="Shown to customers in Pay bill."
      inUseText="Can't delete: this company has bills or payments."
      getBody={(form) => ({
        name: form.get("name").trim(),
        category: form.get("category").trim(),
        id_label: form.get("id_label").trim(),
        uses_phone: form.has("uses_phone"),
      })}
    >
      <Field id="name" label="Name" defaultValue={company?.name} required />
      <Field
        id="category"
        label="Category"
        placeholder="Electricity, Water, Gas, Internet…"
        defaultValue={company?.category}
        required
      />
      <Field
        id="id_label"
        label="ID label"
        placeholder="Landline number"
        hint="What the customer types to find their bill."
        defaultValue={company?.id_label}
        required
      />
      <label className="check">
        <input type="checkbox" name="uses_phone" defaultChecked={company?.uses_phone} />
        {" "}Use the customer's phone number as the ID
      </label>
    </EditForm>
  );
}

export function InstitutionForm({ admin, institution }) {
  return (
    <EditForm
      admin={admin}
      path="institutions"
      noun="school or college"
      record={institution}
      title={institution ? institution.name : "Add school or college"}
      sub="Shown to customers in Tuition."
      inUseText="Can't delete: it has tuition payments."
      getBody={(form) => ({ name: form.get("name").trim(), kind: form.get("kind") })}
    >
      <Field id="name" label="Name" defaultValue={institution?.name} required />
      <Field id="kind" label="Type">
        <select
          id="kind"
          name="kind"
          style={{ width: "100%" }}
          defaultValue={institution?.kind || "School"}
        >
          <option>School</option>
          <option>College</option>
        </select>
      </Field>
    </EditForm>
  );
}
