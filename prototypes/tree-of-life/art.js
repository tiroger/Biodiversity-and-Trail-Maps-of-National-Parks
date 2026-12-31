import { GROUPS } from "./names.js";

/* Drawings on a 48 by 48 grid. "hole" shapes take the colour behind the drawing. */
const ICONS = {
  fish: '<path d="M3 24c6-11 21-14 30-3l11-8c-2 7-2 15 0 22l-11-8C24 38 9 35 3 24z"/><circle class="hole" cx="13" cy="21.5" r="2.4"/><path class="hole-line" d="M21 17c3 4 3 10 0 14"/>',
  birds: '<path d="M4 17l8-3c2-4 10-6 15-1 3 3 4 7 8 9l10 3-9 5c-3 7-9 10-15 10-9 0-13-7-12-14 0-3 0-6-1-7z"/><circle class="hole" cx="16" cy="16" r="2"/><path class="hole-line" d="M18 26c4 5 10 5 15 1"/><path class="line" d="M20 39v6M26 39v6"/>',
  mammals: '<path d="M24 23c7 0 13 8 13 14 0 7-7 6-13 5-6 1-13 2-13-5 0-6 6-14 13-14z"/><ellipse cx="8.500" cy="22" rx="4.200" ry="5.800" transform="rotate(-22 8.500 22)"/><ellipse cx="18" cy="12" rx="4.500" ry="6.500" transform="rotate(-6 18 12)"/><ellipse cx="30" cy="12" rx="4.500" ry="6.500" transform="rotate(6 30 12)"/><ellipse cx="39.500" cy="22" rx="4.200" ry="5.800" transform="rotate(22 39.500 22)"/>',
  reptiles: '<circle cx="24" cy="8" r="5.500"/><ellipse cx="10" cy="16" rx="6" ry="4" transform="rotate(40 10 16)"/><ellipse cx="38" cy="16" rx="6" ry="4" transform="rotate(-40 38 16)"/><ellipse cx="11" cy="37" rx="5.500" ry="3.600" transform="rotate(-40 11 37)"/><ellipse cx="37" cy="37" rx="5.500" ry="3.600" transform="rotate(40 37 37)"/><path d="M22 41h4l-2 6z"/><ellipse cx="24" cy="27" rx="14" ry="15.500"/><path class="hole-line" d="M24 19l6 4v8l-6 4-6-4v-8zM24 19v-6M30 23l6-3M30 31l6 3M24 35v6M18 31l-6 3M18 23l-6-3"/>',
  insects: '<path class="line" d="M11 19l-7-4M10 27H3M12 34l-6 5M37 19l7-4M38 27h7M36 34l6 5M20 8l-4-5M28 8l4-5"/><path d="M15 14a9.500 9.500 0 0 1 18 0z"/><circle cx="24" cy="29" r="15"/><path class="hole-line" d="M24 14v30M11 18.500c8 3 18 3 26 0"/><g class="hole"><circle cx="16.500" cy="27" r="2.800"/><circle cx="31.500" cy="27" r="2.800"/><circle cx="18.500" cy="36" r="2.500"/><circle cx="29.500" cy="36" r="2.500"/></g>',
  small: '<path d="M3 41c0-3 3-4 7-4h22c5 0 7-3 7-8V17h5c2 0 3 2 3 5 0 12-5 19-15 19z"/><path class="line" d="M41 18l-3-8M44 18l3-8"/><circle cx="21" cy="23" r="15"/><path class="hole-line" d="M21 23c0-3 5-3 5 1 0 6-10 6-10-1 0-9 15-9 15 1 0 5-3 8-6 9"/>',
  plants: '<path d="M41 5C18 5 7 15 9 33c17 3 31-6 32-28z"/><path class="line" d="M5 44c2-6 5-10 9-14"/><path class="hole-line" d="M13 30C19 22 26 16 34 12M21 21.500v-7M20 23l9 1"/>',
  fungi: '<path d="M18 25h12c-1 7 0 11 2 16 1 3-17 3-16 0 2-5 3-9 2-16z"/><path d="M3 26C3 13 12 5 24 5s21 8 21 21c0 3-42 3-42 0z"/><g class="hole"><circle cx="15" cy="17" r="3.200"/><circle cx="27" cy="12" r="2.800"/><circle cx="35" cy="20" r="3"/></g>',
  sprout: '<path class="line" d="M24 45V22"/><path d="M24 24C24 12 15 6 4 7c0 11 8 18 20 17z"/><path d="M24 31c0-9 7-15 20-14 0 10-8 16-20 14z"/>',
  heart: '<path d="M24 43C10 33 4 25 4 17 4 7 18 4 24 14 30 4 44 7 44 17c0 8-6 16-20 26z"/><path class="hole-line" d="M24 35V22M24 28c0-5-3-7-8-7 0 5 3 7 8 7zM24 25c0-4 3-6 8-6 0 4-3 6-8 6z"/>',
  tree: '<path d="M21 46l1-14h4l1 14z"/><circle cx="24" cy="12" r="10"/><circle cx="13" cy="23" r="10"/><circle cx="35" cy="23" r="10"/><circle cx="24" cy="27" r="9"/><path class="hole-line" d="M24 40V18M24 31l-9-8M24 27l9-7"/>',
  friends: '<path d="M22 6C8 8 2 18 5 31c12 0 20-9 17-25z"/><path d="M26 17c14 2 20 12 17 25-12 0-20-9-17-25z"/><path class="hole-line" d="M8 28c5-5 8-10 10-15M40 39c-5-5-8-10-10-15"/>',
  mountain: '<path d="M2 42L18 12l8 14 5-8 15 24z"/><path class="hole-line" d="M12 23l6 4 5-6M27 25l5 2 4-3"/><circle cx="38" cy="10" r="5"/>',
  sun: '<circle cx="24" cy="24" r="11"/><path class="line" d="M24 3v5M24 40v5M3 24h5M40 24h5M9 9l4 4M35 35l4 4M39 9l-4 4M13 35l-4 4"/>',
};
const COLORS = Object.fromEntries(GROUPS.map((group) => [group.id, group.color]));
export const iconColor = (icon) => COLORS[icon] ?? "#ffd34e";

export function icon(name) {
  const svg = d3.create("svg").attr("class", "icon").attr("viewBox", "0 0 48 48").attr("aria-hidden", "true");
  svg.html(ICONS[name]);
  return svg.node();
}

const PETALS = {
  leaf: "M0 0C9-6 9-15 0-22C-9-15-9-6 0 0Z",
  ray: "M-6 0L0-21L6 0Z",
};

/**
 * A badge is a small flower. Each level opens another ring of petals, and the
 * ring around the middle fills up towards the next level.
 */
export function drawBadge(badge) {
  const branch = badge.icon in COLORS;
  const color = iconColor(badge.icon);
  const svg = d3.create("svg").attr("class", `badge${badge.level ? " earned" : ""}`).attr("viewBox", "-64 -64 128 128").attr("aria-hidden", "true").style("--c", color);
  const rings = Math.max(1, badge.level);
  // Outer rings first, so inner petals overlap them.
  for (const ring of d3.range(rings - 1, -1, -1)) {
    const count = branch ? 12 : 14;
    svg.append("g").attr("class", "petals").style("--ring", ring).selectAll("path").data(d3.range(count)).join("path")
      .attr("d", PETALS[branch ? "leaf" : "ray"])
      .attr("transform", (i) => `rotate(${(360 / count) * (i + (ring % 2) / 2)}) translate(0 ${-(rings === 1 ? 39 : 33 + ring * Math.min(9, 18 / (rings - 1)))}) scale(${branch ? 0.95 : 1})`);
  }
  const arc = d3.arc().innerRadius(35).outerRadius(41).cornerRadius(3).startAngle(0);
  const part = badge.next === null ? 1 : badge.have / badge.next;
  svg.append("circle").attr("class", "middle").attr("r", 42);
  svg.append("path").attr("class", "track").attr("d", arc({ endAngle: 2 * Math.PI }));
  if (part > 0) svg.append("path").attr("class", "progress").attr("d", arc({ endAngle: 2 * Math.PI * part }));
  svg.append("circle").attr("class", "disc").attr("r", 32);
  svg.append("g").attr("class", "icon").attr("transform", "translate(-20.500 -20.500) scale(.855)").html(ICONS[badge.icon]);
  return svg.node();
}
