// Staff search transactions with the customer's phone number only.
import { Field, SelectField } from "../shared/controls.jsx";
import { egp, signed, toPiastres } from "../shared/money.js";
import { useQuery } from "../shared/query.js";
import { queryText } from "./api.js";
import { byId, direction, KINDS, otherSide, readPhoneSearch, walletChange, when } from "./helpers.js";
import { useSearch } from "./Lists.jsx";
import { listQuery } from "./queries.js";
import { setParams } from "./route.js";
import { openPanel } from "./uiState.js";
import { Change, Dash, Fee, generalColumns, Loaded, Mono, Pager, PageTop, Table, TwoLines } from "./ui.jsx";

export function Transactions({ params }) {
  const box = useSearch(params, readPhoneSearch, true);
  const { filter = "", page = "1" } = params;
  const search = readPhoneSearch(params.search || "") || "";
  const isOneCustomer = search.length === 11;
  const found = useQuery(listQuery, isOneCustomer ? ["customers", queryText({ "filter{phone}": search })] : null);
  const customer = found.data?.customers[0];

  const query = { "include[]": ["customer.*", "receiver.*"], "sort[]": "-time", page, per_page: 50 };
  if (search) query.customer_phone = search;
  if (filter) query["filter{kind}"] = filter;

  return (
    <>
      <PageTop title="Transactions" />
      <div className="flex flex-wrap items-start gap-4">
        <div className="w-80" ref={box.ref}>
          <Field id="search" type="tel" label="Customer phone number" value={box.typed} onChange={box.change}
            icon="search" inputClass="font-mono" error={box.isInvalid ? "Use numbers only" : ""} />
        </div>
        <div className="w-56">
          <SelectField id="kind" label="Type" value={filter} onChange={(value) => setParams({ filter: value, page: "" })}>
            <option value="">All</option>
            {KINDS.map((kind) => <option key={kind}>{kind}</option>)}
          </SelectField>
        </div>
      </div>
      {/* Rows of an older search must not sit under a text that is not a phone number. */}
      {!box.isInvalid && isOneCustomer && found.data && (
        <p className="text-[18px]/[24px] font-semibold">{customer ? customer.name : "No customer has this phone number."}</p>
      )}
      {!box.isInvalid && (
        <div className="-mx-4">
          <Loaded name="transactions" query={queryText(query)}>
            {(data) => (
              <>
                <Rows data={data} phone={isOneCustomer ? search : ""} />
                <Pager meta={data.meta} onPage={(next) => setParams({ page: String(next) })} />
              </>
            )}
          </Loaded>
        </div>
      )}
    </>
  );
}

function Rows({ data, phone }) {
  const people = byId(data.customers);
  const onOpen = (record) => openPanel({ type: "txn", record, people });

  if (!phone) return <Table columns={generalColumns(people)} rows={data.transactions} onOpen={onOpen} emptyText="No transactions found." />;

  const isReceiver = (txn) => people[txn.receiver]?.phone === phone;
  const paidFee = (txn) => (isReceiver(txn) ? 0 : toPiastres(txn.fee));
  const columns = [
    { title: "Direction", cell: (txn) => direction(txn, isReceiver(txn)) },
    {
      title: "Other side",
      cell: (txn) => {
        const [main, sub] = otherSide(txn, people, phone);
        return <TwoLines main={main} sub={txn.kind === "Send money" ? <Mono>{sub}</Mono> : sub} />;
      },
    },
    { title: "Reference", cell: (txn) => <Mono>{txn.ref_id}</Mono> },
    { title: "Date and time", className: "whitespace-nowrap", cell: (txn) => when(txn.time) },
    { title: "Wallet change", isMoney: true, cell: (txn) => <Change piastres={walletChange(txn, isReceiver(txn))} /> },
    // The sender pays the fee of a transfer, so the receiver's row has none.
    { title: "Fee", isMoney: true, cell: (txn) => (isReceiver(txn) && txn.kind === "Send money" ? <Dash /> : <Fee value={txn.fee} />) },
  ];

  // Totals only when every row is here.
  const changes = data.transactions.map((txn) => walletChange(txn, isReceiver(txn)));
  const sum = (list) => list.reduce((total, value) => total + value, 0);
  const moneyIn = sum(changes.filter((value) => value > 0));
  const moneyOut = sum(changes.filter((value) => value < 0));
  const fees = sum(data.transactions.map(paidFee));
  const foot = data.meta.total_pages > 1 ? null : (
    <tr>
      <td colSpan={columns.length} className="h-14 px-4 text-right tabular-nums">
        <span className="inline-flex flex-wrap justify-end gap-8">
          <span>In {egp(moneyIn)}</span>
          <span>Out {egp(-moneyOut)}</span>
          <span>Net <Change piastres={moneyIn + moneyOut} /></span>
          <span>Fees {egp(fees)}</span>
        </span>
      </td>
    </tr>
  );

  return (
    <Table columns={columns} rows={data.transactions} onOpen={onOpen} foot={foot}
      emptyText="No transactions for this customer." />
  );
}
