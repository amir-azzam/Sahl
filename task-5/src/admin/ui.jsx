import React from "react";
import { Icon, LogoMark } from "../shared/icons.jsx";
import { egp, KIND_ICONS, phoneFmt, when } from "./helpers.js";

export function Brand({ size }) {
  return (
    <div className="brand">
      <LogoMark size={size} />
      <div><b>Zilo-Cash</b><span>Admin</span></div>
    </div>
  );
}

export function PageTop({ eyebrow, title, sub, children }) {
  return (
    <div className="top">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      <div className="actions">{children}</div>
    </div>
  );
}

export function LoadingRows({ count = 6 }) {
  return (
    <div className="loading">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="skeleton" style={{ margin: "14px 0" }} />
      ))}
    </div>
  );
}

export function ErrorBox({ children }) {
  return <div className="error-box"><Icon name="warning" /> {children}</div>;
}

export function ActiveBadge({ isActive }) {
  return <span className={isActive ? "badge ok" : "badge off"}>{isActive ? "Active" : "Off"}</span>;
}

export function Field({ id, label, hint, children, ...inputProps }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children || <input id={id} name={id} {...inputProps} />}
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

// columns: [{ title, className, cell: (row) => ... }]. Click or Enter opens a row.
export function Table({ columns, rows, onOpen, emptyText = "Nothing found." }) {
  if (rows.length === 0) return <div className="empty">{emptyText}</div>;
  return (
    <table>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.title} className={column.className}>{column.title}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={row.id}
            tabIndex={0}
            onClick={() => onOpen(row)}
            onKeyDown={(event) => event.key === "Enter" && onOpen(row)}
          >
            {columns.map((column) => (
              <td key={column.title} className={column.className}>{column.cell(row)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function TwoLines({ main, sub }) {
  return (
    <>
      <div className="main-line">{main}</div>
      <div className="sub-line">{sub}</div>
    </>
  );
}

// isShort: the small dashboard table without reference, time and fee.
export function TransactionTable({ rows, people, onOpen, isShort = false }) {
  const nameOf = (id) => people[id]?.name || `#${id}`;

  function subLine(txn) {
    if (txn.receiver) return `to ${nameOf(txn.receiver)}`;
    return isShort ? when(txn.time) : phoneFmt(people[txn.customer]?.phone);
  }

  const type = {
    title: "Type",
    cell: (txn) => (
      <span className="badge kind"><Icon name={KIND_ICONS[txn.kind] || "swap"} /> {txn.kind}</span>
    ),
  };
  const customer = {
    title: "Customer",
    cell: (txn) => <TwoLines main={nameOf(txn.customer)} sub={subLine(txn)} />,
  };
  const reference = { title: "Reference", className: "hide-sm mono", cell: (txn) => txn.ref_id };
  const time = { title: "Time", className: "hide-sm", cell: (txn) => when(txn.time) };
  const amount = { title: "Amount", className: "num", cell: (txn) => egp(txn.amount) };
  const fee = { title: "Fee", className: "num hide-sm", cell: (txn) => egp(txn.fee) };

  const columns = isShort
    ? [type, customer, amount]
    : [type, customer, reference, time, amount, fee];
  return (
    <Table columns={columns} rows={rows} onOpen={onOpen} emptyText="No transactions found." />
  );
}
