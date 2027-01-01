import type { ReactNode } from "react";

type Props = { parks: { id: string; name: string }[]; /** Null while no park is chosen. */ value: string | null; onChange: (id: string) => void; children: ReactNode };

/** Large lettering that is also the list of parks: an invisible one lies over it. */
export function ParkPicker({ parks, value, onChange, children }: Props) {
  return (
    <label className="park-name">
      <span className="visually-hidden">National park</span>
      {children}
      <select value={value ?? ""} onChange={(event) => onChange(event.currentTarget.value)}>
        {value === null && <option value="" disabled>Choose a park</option>}
        {parks.toSorted((a, b) => a.name.localeCompare(b.name)).map((park) => <option key={park.id} value={park.id}>{park.name}</option>)}
      </select>
    </label>
  );
}
