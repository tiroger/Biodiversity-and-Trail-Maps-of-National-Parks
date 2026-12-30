import type { OpenStatus } from "@parks/core/vocab";

import { MONTHS } from "@/lib/format";

const WORDS: Record<OpenStatus, string> = { open: "open", part: "open for part of the month", closed: "closed", unknown: "not clear" };

/** A year as twelve small blocks. Each status has its own shape as well as its colour. */
export function Months({ months }: { months: OpenStatus[] }) {
  return (
    <ol className="months" aria-label="Open months">
      {months.map((status, i) => <li key={MONTHS[i]} className={status} title={`${MONTHS[i]}: ${WORDS[status]}`}><span aria-hidden="true">{MONTHS[i]![0]}</span><span className="visually-hidden">{MONTHS[i]}: {WORDS[status]}</span></li>)}
    </ol>
  );
}

export function MonthsKey() {
  return <p className="months-key">{(["open", "part", "closed", "unknown"] as const).map((status) => <span key={status}><span className={`block ${status}`} />{{ open: "Open", part: "Part of the month", closed: "Closed", unknown: "Not clear" }[status]}</span>)}</p>;
}
