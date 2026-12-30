import type { BadgeProgress } from "@parks/core/journal";
import { arc as d3arc } from "d3";
import type { CSSProperties } from "react";

import { ICONS, type IconName } from "@/lib/icons";
import { GROUPS } from "@/lib/life-names";

const PETALS = { leaf: "M0 0C9-6 9-15 0-22C-9-15-9-6 0 0Z", ray: "M-6 0L0-21L6 0Z" };
const arc = d3arc<{ endAngle: number }>().innerRadius(35).outerRadius(41).cornerRadius(3).startAngle(0);
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/**
 * A badge is a small flower. Each level opens another ring of petals, and the
 * ring around the middle fills up towards the next level.
 */
export function Badge({ badge }: { badge: BadgeProgress }) {
  const branch = GROUPS.find((group) => group.id === badge.icon);
  const rings = Math.max(1, badge.level);
  const count = branch ? 12 : 14;
  const part = badge.next === null ? 1 : badge.have / badge.next;
  return (
    <svg className={`badge${badge.level ? " earned" : ""}`} viewBox="-64 -64 128 128" aria-hidden="true" style={{ "--c": branch?.color ?? "#ffd34e" } as CSSProperties}>
      {/* Outer rings first, so inner petals overlap them. */}
      {range(rings).reverse().map((ring) => (
        <g key={ring} className="petals" style={{ "--ring": ring } as CSSProperties}>
          {range(count).map((i) => (
            <path key={i} d={PETALS[branch ? "leaf" : "ray"]}
              transform={`rotate(${(360 / count) * (i + (ring % 2) / 2)}) translate(0 ${-(rings === 1 ? 39 : 33 + ring * Math.min(9, 18 / (rings - 1)))}) scale(${branch ? 0.95 : 1})`} />
          ))}
        </g>
      ))}
      <circle className="middle" r="42" />
      <path className="track" d={arc({ endAngle: 2 * Math.PI })!} />
      {part > 0 && <path className="progress" d={arc({ endAngle: 2 * Math.PI * part })!} />}
      <circle className="disc" r="32" />
      <g className="icon" transform="translate(-20.5 -20.5) scale(.855)" dangerouslySetInnerHTML={{ __html: ICONS[badge.icon as IconName] }} />
    </svg>
  );
}
