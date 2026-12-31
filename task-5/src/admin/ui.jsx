import { LoadMessage, TextButton, Button } from "../shared/controls.jsx";
import { Icon } from "../shared/icons.jsx";
import { useQuery } from "../shared/query.js";
import { count, otherSide, egp, when } from "./helpers.js";
import { signed, toPiastres } from "../shared/money.js";
import { listQuery } from "./queries.js";
import { phoneText } from "../shared/phone.js";

export function PageTop({ title, sub, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 tabIndex={-1}>{title}</h1>
        {sub && <p className="mt-1 text-secondary">{sub}</p>}
      </div>
      <div className="flex gap-3">{children}</div>
    </div>
  );
}

export const Panel = ({ className = "", ...props }) => (
  <div className={`rounded-panel border border-line bg-surface ${className}`} {...props} />
);

export const AddButton = ({ onClick, children }) => (
  <Button onClick={onClick}><Icon name="plus" /> {children}</Button>
);

const openWithKey = (open) => (event) => {
  if (event.key === "Enter") open();
};

// columns: [{ title, isMoney, className, cell: (row) => ... }]. A click or Enter opens a row.
export function Table({ columns, rows, onOpen, emptyText = "Nothing found.", foot }) {
  if (rows.length === 0) return <p className="p-6 text-muted">{emptyText}</p>;
  const align = (column) => `px-4 ${column.isMoney ? "text-right tabular-nums whitespace-nowrap" : ""} ${column.className || ""}`;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[14px]/[20px]">
        <thead className="text-muted">
          <tr>{columns.map((column) => <th key={column.title} className={`h-11 font-medium ${align(column)}`}>{column.title}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} tabIndex={onOpen ? 0 : undefined}
              onClick={onOpen && (() => onOpen(row))} onKeyDown={onOpen && openWithKey(() => onOpen(row))}
              className={`border-t border-line ${onOpen ? "cursor-pointer hover:bg-raised/60 focus-visible:-outline-offset-2" : ""}`}>
              {columns.map((column) => <td key={column.title} className={`h-14 py-2 ${align(column)}`}>{column.cell(row)}</td>)}
            </tr>
          ))}
        </tbody>
        {foot && <tfoot className="border-t border-line font-semibold">{foot}</tfoot>}
      </table>
    </div>
  );
}

export function TwoLines({ main, sub }) {
  return (
    <>
      <div className="font-medium">{main}</div>
      {sub && <div className="text-[13px]/[18px] text-muted">{sub}</div>}
    </>
  );
}

export const Mono = ({ children }) => <span className="font-mono text-[13px]">{children}</span>;

export function Pager({ meta, onPage }) {
  const { page, total_pages: totalPages, total_results: totalResults } = meta;
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line px-4 py-2">
      <span className="text-[14px]/[20px] text-muted">
        {count(totalResults)} {totalResults === 1 ? "result" : "results"}, page {page} of {Math.max(1, totalPages)}
      </span>
      <span className="flex gap-5">
        <TextButton disabled={page <= 1} onClick={() => onPage(page - 1)}><Icon name="previous" /> Previous</TextButton>
        <TextButton disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next <Icon name="next" /></TextButton>
      </span>
    </div>
  );
}

// A panel with a list from Django. children(data) draws it.
export function Loaded({ name, query, children }) {
  const { data, error } = useQuery(listQuery, [name, query]);
  if (data) return <>{error && <div className="px-4"><LoadMessage error={error} /></div>}{children(data)}</>;
  return <div className="px-4 py-2"><LoadMessage error={error} onRetry={() => listQuery.entry([name, query]).reload()} /></div>;
}

// From, to and type of any transaction, when no one customer is searched.
export function generalColumns(people) {
  const who = (id) => <TwoLines main={people[id]?.name || `#${id}`} sub={people[id]?.phone && <Mono>{phoneText(people[id].phone)}</Mono>} />;
  const other = (txn) => {
    const [main, sub] = otherSide(txn, people);
    return <TwoLines main={main} sub={sub} />;
  };
  const isIncoming = (txn) => txn.kind === "Cash in" || txn.kind === "Card refund";

  return [
    { title: "From", cell: (txn) => (isIncoming(txn) ? other(txn) : who(txn.customer)) },
    { title: "To", cell: (txn) => (txn.kind === "Send money" ? who(txn.receiver) : isIncoming(txn) ? who(txn.customer) : other(txn)) },
    { title: "Type", cell: (txn) => txn.kind },
    { title: "Reference", cell: (txn) => <Mono>{txn.ref_id}</Mono> },
    { title: "Date and time", className: "whitespace-nowrap", cell: (txn) => when(txn.time) },
    { title: "Amount", isMoney: true, cell: (txn) => egp(txn.amount) },
    { title: "Fee", isMoney: true, cell: (txn) => <Fee value={txn.fee} /> },
  ];
}

export const Dash = () => <><span aria-hidden="true">–</span><span className="sr-only">No fee</span></>;

export const Fee = ({ value }) => (toPiastres(value) ? egp(value) : <Dash />);

// A signed amount. Only money that comes in is green.
export const Change = ({ piastres }) => <span className={piastres > 0 ? "text-credit" : ""}>{signed(piastres)}</span>;
