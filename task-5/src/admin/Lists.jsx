import { useCallback, useRef, useState } from "react";
import { Field, Segmented } from "../shared/controls.jsx";
import { phoneText } from "../shared/phone.js";
import { queryText } from "./api.js";
import { byId, egp } from "./helpers.js";
import { setParams } from "./route.js";
import { openPanel } from "./uiState.js";
import { AddButton, Loaded, Mono, Pager, PageTop, Panel, Table, TwoLines } from "./ui.jsx";

const isNumber = (text) => /^\d+$/.test(text);
// A phone number has 11 digits at most. A name can be anything.
const readNameOrPhone = (text) => (isNumber(text.trim()) ? text.trim().slice(0, 11) : text.trim());

// The text of a search box. It goes to the address 300 ms after the last key.
// clean(text) gives what to search for, or null when the text is not a search. isFixed: the box
// shows the cleaned text, so a limit like 11 digits is seen.
export function useSearch(params, clean = (text) => text.trim(), isFixed = false) {
  const show = (text) => (isFixed ? clean(text) ?? text : text);
  // The address can be typed by hand, so what comes back from it is checked too.
  const [typed, setTyped] = useState(() => show(params.search || ""));
  const timer = useRef(0);
  const stopOnLeave = useCallback((node) => (node ? () => clearTimeout(timer.current) : undefined), []);

  function change(text) {
    setTyped(show(text));
    clearTimeout(timer.current);
    const search = clean(text);
    if (search === null) return; // not a search yet
    timer.current = setTimeout(() => setParams({ search, page: "" }), 300);
  }

  return { typed, change, isInvalid: clean(typed) === null, ref: stopOnLeave };
}

// The page the lists share: title, search, filter, table, page buttons. Search, filter and page
// live in the address.
//   name          API name, e.g. "bills" -> /api/bills/
//   searchParam   (text) => the API filter used for the search box
//   filterParam   the API filter used for the filter buttons
//   filters       [[value, label]]; "" means no filter
//   renderTable   (data) => the table
function ListPage({ params, name, title, sub, searchLabel, query, searchParam, filterParam, filters = [], addButton, renderTable, cleanSearch }) {
  const box = useSearch(params, cleanSearch);
  const { filter = "", page = "1" } = params;
  const search = (cleanSearch ? cleanSearch(params.search || "") : params.search) || "";
  const all = { ...query, page, per_page: 15 };
  if (search) all[searchParam(search)] = search;
  if (filter) all[filterParam] = filter;

  return (
    <>
      <PageTop title={title} sub={sub}>{addButton}</PageTop>
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-80" ref={box.ref}>
          <Field id="search" type="search" label={searchLabel} value={box.typed} onChange={box.change} />
        </div>
        {filters.length > 0 && (
          <Segmented label="Filter" value={filter} options={filters} onChange={(value) => setParams({ filter: value, page: "" })} />
        )}
      </div>
      <Panel className="overflow-hidden">
        <Loaded name={name} query={queryText(all)}>
          {(data) => (
            <>
              {renderTable(data)}
              <Pager meta={data.meta} onPage={(next) => setParams({ page: String(next) })} />
            </>
          )}
        </Loaded>
      </Panel>
    </>
  );
}

const open = (type) => (record) => openPanel({ type, record });
const name = { title: "Name", cell: (row) => <span className="font-medium">{row.name}</span> };

export function Customers({ params }) {
  const columns = [
    { title: "Customer", cell: name.cell },
    { title: "Phone", cell: (row) => <Mono>{phoneText(row.phone)}</Mono> },
    { title: "Balance", isMoney: true, cell: (row) => egp(row.balance) },
    { title: "Mobile credit", isMoney: true, cell: (row) => egp(row.credit) },
    // Only what is not normal is written.
    { title: "Status", cell: (row) => <span className="text-on-warning">{!row.is_active ? "Off" : row.kyc_paused ? "Paused" : ""}</span> },
  ];

  return (
    <ListPage params={params} name="customers" cleanSearch={readNameOrPhone} title="Customers" searchLabel="Search name or phone" query={{ "sort[]": "name" }}
      searchParam={(text) => (isNumber(text) ? "filter{phone.startswith}" : "filter{name.icontains}")}
      filterParam="filter{is_active}" filters={[["", "All"], ["true", "Active"], ["false", "Off"]]}
      renderTable={(data) => <Table columns={columns} rows={data.customers} onOpen={open("customer")} />} />
  );
}

export function Bills({ params }) {
  function renderTable(data) {
    const companies = byId(data.companies);
    const columns = [
      { title: "Company", cell: (row) => <TwoLines main={companies[row.company]?.name} sub={companies[row.company]?.category} /> },
      { title: "Bill ID", cell: (row) => <Mono>{row.bill_id}</Mono> },
      { title: "Amount", isMoney: true, cell: (row) => egp(row.amount) },
      { title: "Status", cell: (row) => (row.is_paid ? "Paid" : <span className="text-on-warning">Unpaid</span>) },
    ];
    return <Table columns={columns} rows={data.bills} onOpen={open("bill")} />;
  }

  return (
    <ListPage params={params} name="bills" title="Bills" sub="Add one bill for each company and bill ID." searchLabel="Bill ID"
      query={{ "sort[]": ["is_paid", "company.name"], "include[]": "company.*" }}
      searchParam={() => "filter{bill_id.icontains}"} filterParam="filter{is_paid}"
      filters={[["", "All"], ["false", "Unpaid"], ["true", "Paid"]]}
      addButton={<AddButton onClick={() => openPanel({ type: "bill" })}>Add bill</AddButton>} renderTable={renderTable} />
  );
}

export function Companies({ params }) {
  const columns = [
    name,
    { title: "Category", cell: (row) => row.category },
    { title: "Customer enters", cell: (row) => (row.uses_phone ? "Their phone number" : row.id_label) },
  ];
  return (
    <ListPage params={params} name="companies" title="Companies" sub="Who customers can pay bills to." searchLabel="Company name"
      query={{ "sort[]": "name" }} searchParam={() => "filter{name.icontains}"}
      addButton={<AddButton onClick={() => openPanel({ type: "company" })}>Add company</AddButton>}
      renderTable={(data) => <Table columns={columns} rows={data.companies} onOpen={open("company")} />} />
  );
}

export function Institutions({ params }) {
  const columns = [name, { title: "Type", cell: (row) => row.kind }];
  return (
    <ListPage params={params} name="institutions" title="Schools" sub="Schools and colleges where customers pay tuition."
      searchLabel="Name" query={{ "sort[]": "name" }} searchParam={() => "filter{name.icontains}"}
      filterParam="filter{kind}" filters={[["", "All"], ["School", "Schools"], ["College", "Colleges"]]}
      addButton={<AddButton onClick={() => openPanel({ type: "institution" })}>Add school or college</AddButton>}
      renderTable={(data) => <Table columns={columns} rows={data.institutions} onOpen={open("institution")} />} />
  );
}

