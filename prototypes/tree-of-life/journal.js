import { addSighting, badgeProgress, nextBadge, readJournal, removeSighting } from "/data/build/life/journal.js";
import { drawBadge, icon, iconColor } from "./art.js";
import { kindOf, speciesIn } from "./data.js";
import { GROUPS, NEEDS_PROTECTION, titleOf } from "./names.js";
import { canSpeak, hush, say } from "./speak.js";

const $ = (id) => document.getElementById(id);
const STORE = "park-journal";
const AGES = [["under_5", "Under 5"], ["5_to_7", "5 to 7"], ["8_to_10", "8 to 10"], ["11_to_13", "11 to 13"], ["14_to_17", "14 to 17"], ["adult", "Grown-up"]];
const YOUNG = ["under_5", "5_to_7"];

const make = (tag, props = {}, ...children) => {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
};
const newId = () => crypto.randomUUID();
const today = () => d3.timeFormat("%Y-%m-%d")(new Date());
const dayName = (day) => d3.timeFormat("%-d %B %Y")(d3.timeParse("%Y-%m-%d")(day));
const a = (name) => (/s$/i.test(name) && !/ss$/i.test(name) ? name : `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`);

let records = [];
let memberId = null;
let badges = badgeProgress([]);
let page = null; // What the tree page lends us: { park, leaves, show, changed }
let waiting = null; // A find made before anyone said who is exploring.
let deck = [];

/* ---------- keeping records in this browser ---------- */

function restore() {
  try {
    const saved = localStorage.getItem(STORE);
    if (!saved) return;
    records = readJournal(saved).records;
    memberId = JSON.parse(saved).member_id;
  } catch {
    note("The saved finds could not be read. If you have a copy, load it here.");
  }
  if (!person()) memberId = members()[0]?.id ?? null;
}

function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify({ member_id: memberId, records }));
  } catch {
    note("This browser would not save your finds. Keep a copy before you close the page.");
  }
}

const note = (text) => { $("journal-note").textContent = text; };
const members = () => records.filter((record) => record.type === "member");
const mine = () => records.filter((record) => record.type === "sighting" && record.member_ids.includes(memberId));
export const person = () => members().find((member) => member.id === memberId) ?? null;
export const foundHere = () => new Map(mine().filter((s) => s.park_id === page?.park.id).map((s) => [s.species_id, s]));

/** Joins the sightings to what the parks' lists say about them. */
async function work() {
  const finds = await Promise.all(mine().map(async (sighting) => {
    const species = (await speciesIn(sighting.park_id)).find((s) => s.id === sighting.species_id);
    return species && {
      sighting_id: sighting.id, on: sighting.on, park_id: sighting.park_id, kind: kindOf(species), group: species.group,
      needs_protection: NEEDS_PROTECTION.has(species.conservation),
    };
  }));
  return badgeProgress(finds.filter(Boolean));
}

let latest = 0;
async function update() {
  const turn = ++latest;
  save();
  showExplorers();
  page?.changed();
  let next;
  try { next = await work(); } catch { note("Some parks did not load, so these badges may be out of date."); return []; }
  if (turn !== latest) return [];
  const levels = new Map(badges.map((badge) => [badge.badge_id, badge.level]));
  const earned = next.filter((badge) => badge.level > levels.get(badge.badge_id));
  badges = next;
  showBadges();
  showDeck();
  return earned;
}

/* ---------- finds ---------- */

export async function saw(leaf) {
  if (!person()) { waiting = leaf; return editExplorer(null); }
  const species = leaf.species;
  records = addSighting(records, { member_id: memberId, park_id: page.park.id, species_id: species.id, label: titleOf(species), on: today() }, newId);
  page.celebrate(leaf);
  const earned = await update();
  if (earned.length) setTimeout(() => showBadge(earned[0], earned), page.calm() ? 0 : 750);
  else if (person().read_aloud) say(`You found ${a(titleOf(species))}!`);
}

export function takeBack(sighting) {
  records = removeSighting(records, sighting.id);
  update();
}

export function changeDay(sighting, on) {
  if (!on || on > today()) return;
  const [member_id] = sighting.member_ids;
  records = addSighting(removeSighting(records, sighting.id), { ...sighting, member_id, on }, newId);
  update();
}
export { today };

/* ---------- explorers ---------- */

function face(member) {
  const circle = make("span", { className: "face" }, icon(member.picture));
  circle.style.setProperty("--c", iconColor(member.picture));
  return circle;
}

function showExplorers() {
  const current = person();
  $("explorer-list").replaceChildren(
    ...members().map((member) => {
      const button = make("button", { type: "button", onclick: () => { hush(); memberId = member.id; update(); } }, face(member), member.nickname);
      button.setAttribute("aria-pressed", member === current);
      return button;
    }),
    make("button", { type: "button", className: "quiet", onclick: () => editExplorer(null) }, members().length ? "Add another" : "Add an explorer"),
  );
  $("who").textContent = members().length ? "Exploring now" : "Who is exploring?";
  $("change-explorer").hidden = !current;
  $("aloud").hidden = !current || !canSpeak;
  $("aloud").setAttribute("aria-pressed", !!current?.read_aloud);
  $("aloud").textContent = current?.read_aloud ? "Reading aloud" : "Not reading aloud";
}

function editExplorer(member) {
  const form = $("explorer-form");
  form.reset();
  form.dataset.id = member?.id ?? "";
  $("explorer-title").textContent = member ? `Change ${member.nickname}` : "Add an explorer";
  $("remove-explorer").hidden = !member;
  form.elements.nickname.value = member?.nickname ?? "";
  form.elements.age_band.value = member?.age_band ?? "";
  form.elements.picture.value = member?.picture ?? GROUPS.find((group) => !members().some((m) => m.picture === group.id))?.id ?? "birds";
  form.elements.read_aloud.checked = !!member?.read_aloud;
  $("explorer-dialog").showModal();
}

function setUpExplorers() {
  const form = $("explorer-form");
  $("pictures").append(...GROUPS.map((group) => {
    const label = make("label", { title: group.name }, make("input", { type: "radio", name: "picture", value: group.id, ariaLabel: group.name }), face({ picture: group.id }));
    return label;
  }));
  form.elements.age_band.append(new Option("Choose one", ""), ...AGES.map(([value, label]) => new Option(label, value)));
  form.elements.age_band.addEventListener("change", (event) => { form.elements.read_aloud.checked = YOUNG.includes(event.target.value); });
  form.addEventListener("submit", () => {
    const nickname = form.elements.nickname.value.trim();
    const old = records.find((record) => record.id === form.dataset.id);
    const member = {
      type: "member", id: old?.id ?? newId(), nickname, age_band: form.elements.age_band.value,
      picture: form.elements.picture.value, read_aloud: form.elements.read_aloud.checked, login_id: null,
    };
    records = old ? records.map((record) => (record === old ? member : record)) : [...records, member];
    memberId = member.id;
    const leaf = waiting;
    waiting = null;
    if (!old) badges = badgeProgress([]);
    leaf ? saw(leaf) : update();
  });
  form.elements.nickname.addEventListener("input", (event) => {
    const field = event.target;
    const taken = members().some((m) => m.id !== form.dataset.id && m.nickname.toLowerCase() === field.value.trim().toLowerCase());
    field.setCustomValidity(!field.value.trim() ? "Type a nickname." : taken ? "Someone already has that nickname." : "");
  });
  $("cancel-explorer").addEventListener("click", () => { waiting = null; $("explorer-dialog").close(); });
  $("explorer-dialog").addEventListener("cancel", () => { waiting = null; });
  $("remove-explorer").addEventListener("click", () => {
    const member = members().find((m) => m.id === form.dataset.id);
    const count = mine().length;
    if (!confirm(`Remove ${member.nickname}${count ? ` and ${count} find${count === 1 ? "" : "s"}` : ""}? This cannot be undone.`)) return;
    for (const sighting of records.filter((r) => r.type === "sighting" && r.member_ids.includes(member.id))) records = removeSighting(records, sighting.id);
    records = records.filter((record) => record !== member)
      .map((record) => (record.type === "visit" ? { ...record, member_ids: record.member_ids.filter((id) => id !== member.id) } : record));
    memberId = members()[0]?.id ?? null;
    $("explorer-dialog").close();
    update();
  });
  $("change-explorer").addEventListener("click", () => editExplorer(person()));
  $("aloud").addEventListener("click", () => {
    const member = person();
    const read_aloud = !member.read_aloud;
    records = records.map((record) => (record === member ? { ...member, read_aloud } : record));
    update();
    read_aloud ? say("I will read to you.") : hush();
  });
}

/* ---------- badges ---------- */

const amount = (badge) => (badge.next === null ? "Finished" : `${badge.have} of ${badge.next}`);

function showBadges() {
  const member = person();
  const earned = badges.filter((badge) => badge.level).length;
  $("badges-title").textContent = member ? `${member.nickname}'s badges` : "Badges";
  const groups = new Set(page?.leaves.map((leaf) => leaf.group.id));
  const next = nextBadge(badges, [...groups]);
  $("next-goal").textContent = !member ? "Add an explorer to start collecting."
    : next ? `Try this next: ${next.goal[0].toLowerCase()}${next.goal.slice(1)}. ${next.have ? `You have ${next.have} so far.` : ""}` : `All ${earned} badges are finished!`;
  $("badge-list").replaceChildren(...badges.map((badge) => {
    const button = make("button", { type: "button", onclick: () => showBadge(badge) }, drawBadge(badge), make("strong", {}, badge.name), make("span", {}, amount(badge)));
    button.setAttribute("aria-label", `${badge.name}, ${badge.level ? "earned, " : ""}${amount(badge)}`);
    button.dataset.badge = badge.badge_id;
    return make("li", {}, button);
  }));
}

/** Shows one badge. After a find, it goes through every badge that find earned. */
function showBadge(badge, earned = null) {
  const labels = new Map(mine().map((sighting) => [sighting.id, sighting.label]));
  const names = [...new Set(badge.evidence_ids.map((id) => labels.get(id)))];
  const title = earned ? (badge.level > 1 ? `${badge.name} grew!` : `You earned ${badge.name}!`) : badge.name;
  const goal = badge.next === null ? "You finished this badge." : `${earned || badge.level ? "To grow it: " : ""}${earned || badge.level ? badge.goal[0].toLowerCase() + badge.goal.slice(1) : badge.goal}.`;
  $("badge-art").replaceChildren(drawBadge(badge));
  $("badge-dialog").classList.toggle("award", !!earned);
  $("badge-name").textContent = title;
  $("badge-goal").textContent = goal;
  $("badge-when").textContent = badge.earned_on ? `Earned on ${dayName(badge.earned_on)}.` : "";
  $("badge-finds").textContent = names.length ? `Found: ${names.slice(-8).join(", ")}${names.length > 8 ? ` and ${names.length - 8} more` : ""}.` : "";
  const more = earned?.slice(earned.indexOf(badge) + 1) ?? [];
  $("close-badge").textContent = more.length ? "Next badge" : earned ? "Keep exploring" : "Close";
  $("close-badge").onclick = () => (more.length ? showBadge(more[0], earned) : $("badge-dialog").close());
  if (!$("badge-dialog").open) $("badge-dialog").showModal();
  if (person()?.read_aloud) say(`${title} ${goal}`);
}

/* ---------- things to look for ---------- */

const DECK = 6;
const ORDER = ["mammals", "birds", "plants", "reptiles", "insects", "fish", "small", "fungi"];

/** Deals pictures of things a child has a fair chance of seeing, a few from each branch. */
function deal() {
  const found = foundHere();
  const pictured = page.leaves.filter(({ species: s }) => s.picture && s.common && !found.has(s.id));
  const likely = pictured.filter(({ species: s }) => s.abundance === "common" || s.abundance === "abundant");
  const enough = likely.length >= DECK;
  const pool = d3.group(enough ? likely : pictured.filter(({ species: s }) => s.abundance !== "rare"), (leaf) => leaf.group.id);
  // The most widespread kinds are the ones people know best.
  const piles = ORDER.map((id) => d3.shuffle(d3.sort(pool.get(id) ?? [], (leaf) => -leaf.species.parks.length).slice(0, 40)));
  deck = [];
  while (deck.length < DECK && piles.some((pile) => pile.length)) {
    for (const pile of piles) if (pile.length && deck.length < DECK) deck.push(pile.pop());
  }
  $("spot-note").textContent = `${enough ? "All of these are common here." : "All of these are on this park's list."} Watch from far away, and leave plants and animals where they are.`;
}

/** A species photo, or its branch's drawing if the photo does not load. */
export function photo(leaf, alt = "") {
  const image = make("img", { src: leaf.species.picture.url, alt, loading: "lazy" });
  image.addEventListener("error", () => {
    const drawing = make("span", { className: "no-photo" }, icon(leaf.group.id));
    image.replaceWith(drawing);
  });
  return image;
}

export function credit(picture) {
  return make("small", { className: "credit" }, "Photo: ", make("a", { href: picture.page, target: "_blank", rel: "noreferrer" }, picture.credit));
}

function showDeck() {
  if (!page) return;
  const found = foundHere();
  $("spot").hidden = !deck.length;
  $("deck").replaceChildren(...deck.map((leaf) => {
    const s = leaf.species;
    const got = found.has(s.id);
    const open = make("button", { type: "button", className: "open", onclick: () => page.show(leaf) },
      photo(leaf), make("strong", {}, titleOf(s)));
    const mark = make("button", { type: "button", className: "saw", disabled: got, onclick: () => saw(leaf) }, got ? "Found!" : "I saw it!");
    mark.setAttribute("aria-label", got ? `${titleOf(s)}, found` : `I saw it: ${titleOf(s)}`);
    const item = make("li", { className: got ? "got" : "" }, open, mark, credit(s.picture));
    item.style.setProperty("--c", leaf.group.color);
    return item;
  }));
}

/* ---------- copies ---------- */

function setUpCopies() {
  $("keep-copy").addEventListener("click", () => {
    const link = make("a", { href: URL.createObjectURL(new Blob([JSON.stringify({ member_id: memberId, records }, null, 1)], { type: "application/json" })), download: `park-journal-${today()}.json` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    note("Copy saved to your downloads. It has nicknames in it, so keep it private.");
  });
  $("load-copy").addEventListener("change", async (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    try {
      const copy = readJournal(await file.text());
      const known = new Set(records.map((record) => record.id));
      const added = copy.records.filter((record) => !known.has(record.id));
      records = [...records, ...added];
      memberId ??= members()[0]?.id ?? null;
      await update();
      const count = added.filter((record) => record.type === "sighting").length;
      note(`Loaded ${count} new find${count === 1 ? "" : "s"}.${copy.skipped ? ` ${copy.skipped} entries could not be read.` : ""}`);
    } catch {
      note("That file is not a copy of a park journal.");
    }
  });
}

/* ---------- joining the page ---------- */

/** Called each time a park's tree is ready. */
export function enterPark(next) {
  page = next;
  deal();
  update();
}

restore();
setUpExplorers();
setUpCopies();
showExplorers();
$("new-deck").addEventListener("click", () => { deal(); showDeck(); });
$("badge-dialog").addEventListener("close", hush);
for (const dialog of document.querySelectorAll("dialog")) dialog.addEventListener("click", (event) => { if (event.target === dialog) { waiting = null; dialog.close(); } });
// Another tab may have saved a find.
addEventListener("storage", (event) => { if (event.key === STORE) { restore(); update(); } });
