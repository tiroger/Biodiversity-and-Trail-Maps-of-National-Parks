import { beforeEach, describe, expect, it, vi } from "vitest";

import { photoFacts } from "@/lib/photo-facts";
import { type Outlines, parkAt } from "@/lib/where";

type Field = [tag: number, kind: 2 | 4 | 5, value: string | number | number[]];

/** Writes a phone's notes as a camera does: a main list that points to one for the picture and one for the place. */
function exif(fields: { main?: Field[]; picture?: Field[]; place?: Field[] }, little: boolean): number[] {
  const out: number[] = [];
  const put = (at: number, value: number, size: number) => { for (let i = 0; i < size; i++) out[at + i] = (value >>> (8 * (little ? i : size - 1 - i))) & 255; };
  out.push(...[...(little ? "II" : "MM")].map((c) => c.charCodeAt(0)));
  put(2, 42, 2); put(4, 8, 4);
  const list = (rows: Field[]) => {
    const start = out.length;
    put(start, rows.length, 2);
    for (let i = 0; i < rows.length * 12 + 4; i++) out[start + 2 + i] = 0;
    rows.forEach(([tag, kind, value], i) => {
      const at = start + 2 + i * 12;
      const size = kind === 2 ? 1 : kind === 4 ? 4 : 8;
      const values = typeof value === "string" ? [...`${value}\0`].map((c) => c.charCodeAt(0)) : [value].flat();
      put(at, tag, 2); put(at + 2, kind, 2); put(at + 4, values.length, 4);
      const spot = values.length * size > 4 ? out.length : at + 8;
      if (spot !== at + 8) put(at + 8, spot, 4);
      values.forEach((one, j) => { if (kind === 5) { put(spot + j * 8, Math.round(one * 100), 4); put(spot + j * 8 + 4, 100, 4); } else put(spot + j * size, one, size); });
    });
    return start;
  };
  const main: Field[] = [...(fields.main ?? [])];
  if (fields.picture) main.push([0x8769, 4, 0]);
  if (fields.place) main.push([0x8825, 4, 0]);
  const start = list(main);
  const link = (tag: number, to: number) => put(start + 2 + main.findIndex(([own]) => own === tag) * 12 + 8, to, 4);
  if (fields.picture) link(0x8769, list(fields.picture));
  if (fields.place) link(0x8825, list(fields.place));
  return [...[..."Exif"].map((c) => c.charCodeAt(0)), 0, 0, ...out];
}
const file = (...bytes: number[]) => new Uint8Array(bytes).buffer;
const place = (lat: number[], south: "N" | "S", lng: number[], west: "E" | "W"): Field[] => [[1, 2, south], [2, 5, lat], [3, 2, west], [4, 5, lng]];

describe("what a phone noted in a photo", () => {
  const fields = { picture: [[0x9003, 2, "2026:07:04 18:20:05"]] as Field[], place: place([44, 27, 37.8], "N", [110, 49, 41.16], "W") };
  it("is read in either order of bytes, wherever it stands in the file", () => {
    for (const little of [true, false]) {
      // The same four letters stand earlier by chance.
      const facts = photoFacts(file(0xff, 0xd8, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 1, 2, 3, ...exif(fields, little), 1, 2, 3));
      expect(facts.on).toBe("2026-07-04");
      expect(facts.place!.lat).toBeCloseTo(44.4605, 4);
      expect(facts.place!.lng).toBeCloseTo(-110.8281, 4);
    }
  });
  it("knows south from north", () => {
    expect(photoFacts(file(...exif({ place: place([14, 15, 0], "S", [170, 41, 0], "W") }, false))).place!.lat).toBeCloseTo(-14.25, 4);
  });
  it("leaves out what is missing, empty or broken", () => {
    expect(photoFacts(file())).toEqual({ place: null, on: null });
    expect(photoFacts(file(...exif({ place: place([0, 0, 0], "N", [0, 0, 0], "E") }, true)))).toEqual({ place: null, on: null });
    expect(photoFacts(file(...exif({ picture: [[0x9003, 2, "0000:00:00 00:00:00"]] }, true)))).toEqual({ place: null, on: null });
    expect(photoFacts(file(...exif({ main: [[0x0132, 2, "2026:07:04 18:20:05"]] }, true)))).toEqual({ place: null, on: "2026-07-04" });
    const whole = exif(fields, true);
    for (let end = 0; end < whole.length; end += 7) expect(() => photoFacts(file(...whole.slice(0, end)))).not.toThrow();
  });
});

describe("the park of a photo", () => {
  const square = (w: number, s: number, e: number, n: number): [number, number][] => [[w, s], [e, s], [e, n], [w, n], [w, s]];
  // The second has a hole, which is not the park's.
  const outlines: Outlines = { yell: [square(-111, 44, -110, 45)], sequ: [square(-119, 36, -118, 37), square(-118.7, 36.4, -118.3, 36.6)] };
  it("is the one it was taken in", () => {
    expect(parkAt({ lat: 44.5, lng: -110.5 }, outlines)).toBe("yell");
    expect(parkAt({ lat: 36.2, lng: -118.5 }, outlines)).toBe("sequ");
    expect(parkAt({ lat: 36.5, lng: -118.5 }, outlines)).toBeNull();
  });
  it("counts at the gate, and not in the next town", () => {
    expect(parkAt({ lat: 45.005, lng: -110.5 }, outlines)).toBe("yell");
    expect(parkAt({ lat: 45.02, lng: -110.5 }, outlines)).toBeNull();
  });
});

describe("the door to the model", () => {
  const photo = { photo: "/9j/4AAQ", park: "yell" };
  const jar = new Map<string, string>();
  const wolf = { id: "canis-lupus" }, fox = { id: "vulpes-vulpes" };
  async function site(model: () => Promise<Response>, settings: Record<string, string> = { LOOK_URL: "http://model.test/invocations" }) {
    vi.resetModules();
    vi.unstubAllEnvs();
    for (const [name, value] of Object.entries({ FAMILY_FILE: ":memory:", ...settings })) vi.stubEnv(name, value);
    vi.doMock("@parks/core/open", () => ({ openFacts: () => ({}) }));
    vi.doMock("@parks/core/asked", () => ({ askedSpecies: (_: unknown, id: string) => [wolf, fox].find((entry) => entry.id === id) ?? null }));
    const asked = vi.fn<(url: string, sent: { body: string }) => Promise<Response>>(model);
    vi.stubGlobal("fetch", asked);
    const shown = vi.spyOn(console, "log").mockImplementation(() => {});
    const { api } = await import("@/lib/server/api");
    const call = async (method: string, path: string, body?: unknown, headers = {}) => {
      const response = await api(new Request(`http://park.test/api/${path}`, { method, headers: { "Content-Type": "application/json", cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; "), ...headers }, body: JSON.stringify(body) }));
      for (const cookie of response.headers.getSetCookie()) { const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!; jar.set(name!, value!); }
      return { status: response.status, body: await response.json() };
    };
    const signIn = async () => {
      await call("POST", "account/code", { email: "adult@park.test" });
      await call("POST", "account", { email: "adult@park.test", code: /: (\d{6})\s/.exec(String(shown.mock.calls.at(-1)?.[0]))![1] });
    };
    return { call, signIn, asked };
  }
  const says = (reply: object) => async () => Response.json(reply);
  beforeEach(() => { jar.clear(); vi.restoreAllMocks(); });

  it("is shut where there is no model", async () => {
    const { call, signIn, asked } = await site(says({}), {});
    await signIn();
    expect((await call("GET", "journal")).body).toEqual({ account: "in", records: [] });
    expect((await call("POST", "look", photo)).status).toBe(400);
    expect((await call("POST", "look/wake", {})).status).toBe(400);
    expect(asked).not.toHaveBeenCalled();
  });
  it("opens only for a signed-in adult, from this site, with a small JPEG", async () => {
    const { call, signIn, asked } = await site(says({ sure: true, guesses: [{ id: wolf.id, sureness: 0.99 }, { id: "unknown", sureness: 0.01 }, { id: fox.id, sureness: 0.001 }] }));
    expect((await call("POST", "look", photo)).body).toEqual({ account: "out" });
    expect((await call("POST", "look/wake", {})).body).toEqual({ account: "out" });
    expect((await call("GET", "journal")).body).toEqual({ account: "out", looker: true });
    await signIn();
    for (const wrong of [{ photo: "iVBORw0KGgo" }, { photo: "/9j/<script>" }, { photo: `/9j/${"A".repeat(400_000)}` }, { park: "../x" }]) expect((await call("POST", "look", { ...photo, ...wrong })).status).toBe(400);
    expect((await call("POST", "look", photo, { "sec-fetch-site": "cross-site" })).status).toBe(400);
    expect(asked).not.toHaveBeenCalled();
    expect((await call("POST", "look", { ...photo, place: { lat: 1, lng: 2 } })).body).toEqual({ account: "in", looked: { sure: true, species: [wolf, fox] } });
    // Only the photo and the park go on to the model.
    expect(JSON.parse(asked.mock.calls[0]![1].body)).toEqual(photo);
  });
  it("is not sure of a name that the site does not know", async () => {
    const { call, signIn } = await site(says({ sure: true, guesses: [{ id: "unknown", sureness: 0.99 }, { id: fox.id, sureness: 0.01 }] }));
    await signIn();
    expect((await call("POST", "look", photo)).body.looked).toEqual({ sure: false, species: [fox] });
  });
  it("tells a photo it cannot read from a model that is down, and tells nobody why", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const unread = await site(async () => new Response("{}", { status: 400 }));
    await unread.signIn();
    expect((await unread.call("POST", "look", photo)).body).toEqual({ account: "in", looked: null });
    jar.clear();
    const down = await site(async () => { throw new Error("secret detail"); });
    await down.signIn();
    const { status, body } = await down.call("POST", "look", photo);
    expect(status).toBe(503);
    expect(JSON.stringify(body)).not.toContain("secret");
    expect((await down.call("POST", "look/wake", {})).status).toBe(200);
    expect(JSON.stringify(quiet.mock.calls)).not.toContain(photo.photo);
  });
  it("names so many photos a day, apart from the questions", async () => {
    const { call, signIn, asked } = await site(says({ sure: false, guesses: [{ id: fox.id, sureness: 0.5 }] }));
    await signIn();
    const all = await Promise.all(Array.from({ length: 62 }, () => call("POST", "look", photo)));
    expect(all.filter(({ status }) => status === 200)).toHaveLength(60);
    expect(all.filter(({ status }) => status === 429)).toHaveLength(2);
    expect(asked).toHaveBeenCalledTimes(60);
    // A try that waits for the model to wake is not another photo, and has a limit of its own.
    const again = await Promise.all(Array.from({ length: 121 }, () => call("POST", "look", { ...photo, again: true })));
    expect(again.filter(({ status }) => status === 200)).toHaveLength(120);
    expect(JSON.parse(asked.mock.calls.at(-1)![1].body)).toEqual(photo);
  });
});
