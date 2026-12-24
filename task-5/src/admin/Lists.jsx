import React, { useEffect, useState } from "react";
import { Icon } from "../shared/icons.jsx";
import { getList } from "./api.js";
import { byId, egp, int, KIND_ICONS, phoneFmt, useLoad } from "./helpers.js";
import { BillForm, CompanyForm, CustomerPanel, InstitutionForm, TransactionPanel } from "./Panels.jsx";
import { ActiveBadge, ErrorBox, LoadingRows, PageTop, Table, TransactionTable, TwoLines } from "./ui.jsx";

const isNumber = (text) => /^\d+$/.test(text);

// The page all five lists share: title, search, filter, table, page buttons.
//   name          API name, e.g. "bills" -> /api/bills/
//   params        fixed query values such as the sort order
//   searchParam   (text) => the API filter used for the search box
//   filterParam   the API filter used for the filter buttons
//   filters       [[value, label]]; "" means no filter
//   renderTable   (data) => the table
function ListPage({
  admin, name, eyebrow, title, sub, searchLabel, params, searchParam,
  filterParam, filters = [], useDropdown = false, addButton, renderTable,
}) {
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);

  // Wait 300 ms after the last key, so we don't call the API for every letter.
  useEffect(() => {
    if (text.trim() === search) return undefined;
    const timer = setTimeout(() => {
      setSearch(text.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [text]);

  const { data, error } = useLoad(() => {
    const query = { ...params, page, per_page: 15 };
    if (search) query[searchParam(search)] = search;
    if (filter) query[filterParam] = filter;
    return getList(name, query);
  }, [page, search, filter, admin.reloadCount]);

  function changeFilter(value) {
    setFilter(value);
    setPage(1);
  }

  return (
    <>
      <PageTop eyebrow={eyebrow} title={title} sub={sub}>{addButton}</PageTop>
      <div className="toolbar">
        <div className="search">
          <Icon name="search" />
          <input
            placeholder={searchLabel}
            aria-label={searchLabel}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        {useDropdown && (
          <select
            aria-label="Filter"
            value={filter}
            onChange={(event) => changeFilter(event.target.value)}
          >
            {filters.map(([value, label]) => <option key={label} value={value}>{label}</option>)}
          </select>
        )}
        {!useDropdown && filters.length > 0 && (
          <div className="seg" role="tablist">
            {filters.map(([value, label]) => (
              <button
                key={label}
                role="tab"
                aria-selected={value === filter}
                className={value === filter ? "on" : ""}
                onClick={() => changeFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="card table-card">
        {error && <ErrorBox>{error}</ErrorBox>}
        {!error && !data && <LoadingRows />}
        {data && renderTable(data)}
        {data && <Pager meta={data.meta} setPage={setPage} />}
      </div>
    </>
  );
}

function Pager({ meta, setPage }) {
  const { page, total_pages: totalPages, total_results: totalResults } = meta;
  return (
    <div className="pager">
      <span>{int(totalResults)} results · page {page} of {Math.max(1, totalPages)}</span>
      <span className="btns">
        <button className="btn btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          <Icon name="chevronLeft" /> Previous
        </button>
        <button
          className="btn btn-ghost"
          disabled={page >= totalPages}
          onClick={() => setPage(page + 1)}
        >
          Next <Icon name="chevronRight" />
        </button>
      </span>
    </div>
  );
}

function AddButton({ icon, onClick, children }) {
  return (
    <button className="btn btn-primary" onClick={onClick}>
      <Icon name={icon} /> {children}
    </button>
  );
}

export function Customers({ admin }) {
  const columns = [
    { title: "Customer", cell: (row) => <div className="main-line">{row.name}</div> },
    { title: "Phone", className: "hide-sm mono", cell: (row) => phoneFmt(row.phone) },
    { title: "Balance", className: "num", cell: (row) => egp(row.balance) },
    { title: "Credit", className: "num hide-sm", cell: (row) => egp(row.credit) },
    { title: "Status", cell: (row) => <ActiveBadge isActive={row.is_active} /> },
  ];
  const open = (customer) =>
    admin.openPanel(<CustomerPanel admin={admin} customer={customer} />);

  return (
    <ListPage
      admin={admin}
      name="customers"
      eyebrow="People"
      title="Customers"
      sub="Everyone with a Zilo-Cash wallet."
      searchLabel="Search name or phone"
      params={{ "sort[]": "name" }}
      searchParam={(text) =>
        isNumber(text) ? "filter{phone.startswith}" : "filter{name.icontains}"
      }
      filterParam="filter{is_active}"
      filters={[["", "All"], ["true", "Active"], ["false", "Off"]]}
      renderTable={(data) => <Table columns={columns} rows={data.customers} onOpen={open} />}
    />
  );
}

export function Transactions({ admin }) {
  function renderTable(data) {
    const people = byId(data.customers);
    const open = (txn) =>
      admin.openPanel(<TransactionPanel admin={admin} txn={txn} people={people} />);
    return <TransactionTable rows={data.transactions} people={people} onOpen={open} />;
  }

  return (
    <ListPage
      admin={admin}
      name="transactions"
      eyebrow="Money"
      title="Transactions"
      sub="Every money movement. Read-only: money only moves through the wallet."
      searchLabel="Sender phone or reference"
      params={{ "sort[]": "-time", "include[]": ["customer.*", "receiver.*"] }}
      searchParam={(text) =>
        isNumber(text) ? "filter{customer.phone.startswith}" : "filter{ref_id.icontains}"
      }
      filterParam="filter{kind}"
      filters={[["", "All"], ...Object.keys(KIND_ICONS).map((kind) => [kind, kind])]}
      useDropdown
      renderTable={renderTable}
    />
  );
}

export function Bills({ admin }) {
  const open = (bill) => admin.openPanel(<BillForm admin={admin} bill={bill} />);

  function renderTable(data) {
    const companies = byId(data.companies);
    const columns = [
      {
        title: "Company",
        cell: (row) => (
          <TwoLines main={companies[row.company]?.name} sub={companies[row.company]?.category} />
        ),
      },
      { title: "Bill ID", className: "mono", cell: (row) => row.bill_id },
      { title: "Amount", className: "num", cell: (row) => egp(row.amount) },
      {
        title: "Status",
        cell: (row) => (
          <span className={row.is_paid ? "badge ok" : "badge warn"}>
            {row.is_paid ? "Paid" : "Unpaid"}
          </span>
        ),
      },
    ];
    return <Table columns={columns} rows={data.bills} onOpen={open} />;
  }

  return (
    <ListPage
      admin={admin}
      name="bills"
      eyebrow="Billing"
      title="Bills"
      sub="Bills customers can pay. Add one per company and bill ID."
      searchLabel="Bill ID"
      params={{ "sort[]": ["is_paid", "company.name"], "include[]": "company.*" }}
      searchParam={() => "filter{bill_id.icontains}"}
      filterParam="filter{is_paid}"
      filters={[["", "All"], ["false", "Unpaid"], ["true", "Paid"]]}
      addButton={<AddButton icon="bill" onClick={() => open()}>Add bill</AddButton>}
      renderTable={renderTable}
    />
  );
}

export function Companies({ admin }) {
  const columns = [
    { title: "Company", cell: (row) => <div className="main-line">{row.name}</div> },
    { title: "Category", cell: (row) => <span className="badge kind">{row.category}</span> },
    {
      title: "Customer enters",
      className: "hide-sm",
      cell: (row) => (row.uses_phone ? "Their phone number" : row.id_label),
    },
  ];
  const open = (company) => admin.openPanel(<CompanyForm admin={admin} company={company} />);

  return (
    <ListPage
      admin={admin}
      name="companies"
      eyebrow="Billing"
      title="Companies"
      sub="Who customers can pay bills to."
      searchLabel="Company name"
      params={{ "sort[]": "name" }}
      searchParam={() => "filter{name.icontains}"}
      addButton={<AddButton icon="bolt" onClick={() => open()}>Add company</AddButton>}
      renderTable={(data) => <Table columns={columns} rows={data.companies} onOpen={open} />}
    />
  );
}

export function Institutions({ admin }) {
  const columns = [
    { title: "Name", cell: (row) => <div className="main-line">{row.name}</div> },
    { title: "Type", cell: (row) => <span className="badge kind">{row.kind}</span> },
  ];
  const open = (institution) =>
    admin.openPanel(<InstitutionForm admin={admin} institution={institution} />);

  return (
    <ListPage
      admin={admin}
      name="institutions"
      eyebrow="Education"
      title="Schools & colleges"
      sub="Where customers can pay tuition."
      searchLabel="Name"
      params={{ "sort[]": "name" }}
      searchParam={() => "filter{name.icontains}"}
      filterParam="filter{kind}"
      filters={[["", "All"], ["School", "Schools"], ["College", "Colleges"]]}
      addButton={<AddButton icon="cap" onClick={() => open()}>Add school or college</AddButton>}
      renderTable={(data) => <Table columns={columns} rows={data.institutions} onOpen={open} />}
    />
  );
}
