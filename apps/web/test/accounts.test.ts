import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, { value: string; options: Record<string, unknown> }>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => jar.get(name),
    set: (name: string, value: string, options: { maxAge: number }) => { if (options.maxAge) jar.set(name, { value, options }); else jar.delete(name); },
  }),
}));

const pip = { type: "member", id: "m1", nickname: "Pip", age_band: "5_to_7", picture: "fish", read_aloud: true, login_id: null };
const send = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://park.test/api", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

/** A fresh site each time, with the home version of the accounts kept in memory. */
async function site(settings: Record<string, string> = { FAMILY_FILE: ":memory:" }) {
  vi.resetModules();
  vi.unstubAllEnvs();
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
  const shown = vi.spyOn(console, "log").mockImplementation(() => {});
  const code = await import("@/app/api/account/code/route");
  const account = await import("@/app/api/account/route");
  const journal = await import("@/app/api/journal/route");
  const newest = () => /: (\d{6})\s/.exec(String(shown.mock.calls.at(-1)?.[0]))![1]!;
  const signIn = async (email = "adult@park.test") => {
    await code.POST(send({ email }));
    return account.POST(send({ email, code: newest() }));
  };
  return { code, account, journal, newest, signIn, shown };
}
const body = async (response: Response) => response.json();
beforeEach(() => { jar.clear(); vi.restoreAllMocks(); });

describe("signing in", () => {
  it("turns accounts off when the site has nowhere to keep them", async () => {
    const { journal } = await site({});
    expect(await body(await journal.GET())).toEqual({ account: "off" });
  });
  it("lets an adult in with the code and keeps the tickets away from page scripts", async () => {
    const { journal, signIn } = await site();
    expect(await body(await journal.GET())).toEqual({ account: "out" });
    expect(await body(await signIn())).toEqual({ account: "in" });
    expect(await body(await journal.GET())).toEqual({ account: "in", records: [] });
    expect([...jar.keys()].sort()).toEqual(["family-pass", "family-renew"]);
    for (const { options } of jar.values()) expect(options).toMatchObject({ httpOnly: true, sameSite: "strict", path: "/api" });
  });
  it("refuses a wrong code, a used code and a code for another address", async () => {
    const { code, account, newest } = await site();
    await code.POST(send({ email: "adult@park.test" }));
    const right = newest();
    const wrong = right === "000000" ? "111111" : "000000";
    expect((await account.POST(send({ email: "adult@park.test", code: wrong }))).status).toBe(400);
    expect((await account.POST(send({ email: "other@park.test", code: right }))).status).toBe(400);
    const request = jar.get("family-code")!;
    expect((await account.POST(send({ email: "adult@park.test", code: right }))).status).toBe(200);
    jar.set("family-code", request);
    expect((await account.POST(send({ email: "adult@park.test", code: right }))).status).toBe(400);
  });
  it("stops guessing after five tries, even with the right code", async () => {
    const { code, account, newest } = await site();
    await code.POST(send({ email: "adult@park.test" }));
    const right = newest();
    const wrong = right === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) await account.POST(send({ email: "adult@park.test", code: wrong }));
    expect((await account.POST(send({ email: "adult@park.test", code: right }))).status).toBe(400);
  });
  it("limits how many codes one address can ask for", async () => {
    const { code } = await site();
    const answers = [];
    for (let i = 0; i < 6; i++) answers.push((await code.POST(send({ email: "adult@park.test" }))).status);
    expect(answers).toEqual([200, 200, 200, 200, 200, 429]);
  });
  it("signs out this device, or every device", async () => {
    const { journal, account, signIn } = await site();
    await signIn();
    const tablet = new Map(jar);
    await signIn();
    await account.DELETE(send({ everywhere: false }));
    expect(await body(await journal.GET())).toEqual({ account: "out" });
    for (const [name, value] of tablet) jar.set(name, value);
    expect((await body(await journal.GET())).account).toBe("in");
    await signIn();
    await account.DELETE(send({ everywhere: true }));
    for (const [name, value] of tablet) jar.set(name, value);
    expect(await body(await journal.GET())).toEqual({ account: "out" });
  });
});

describe("the family's journal", () => {
  it("saves, changes and removes records", async () => {
    const { journal, signIn } = await site();
    await signIn();
    expect(await body(await journal.POST(send({ changes: [{ save: pip }] })))).toEqual({ account: "in", refused: [] });
    await journal.POST(send({ changes: [{ save: { ...pip, nickname: "Pippa" } }] }));
    expect((await body(await journal.GET())).records).toEqual([{ ...pip, nickname: "Pippa" }]);
    await journal.POST(send({ changes: [{ remove: { type: "member", id: "m1" } }] }));
    expect((await body(await journal.GET())).records).toEqual([]);
  });
  it("needs an adult to be signed in", async () => {
    const { journal, signIn } = await site();
    expect(await body(await journal.POST(send({ changes: [{ save: pip }] })))).toEqual({ account: "out" });
    await signIn();
    expect((await body(await journal.GET())).records).toEqual([]);
  });
  it("refuses a bad record and keeps the good ones", async () => {
    const { journal, signIn } = await site();
    await signIn();
    const settings = { type: "settings", id: "settings", home: { latitude: 1, longitude: 1 } };
    expect((await body(await journal.POST(send({ changes: [{ save: { ...pip, id: "m2", age_band: "ancient" } }, { save: settings }, { save: pip }] })))).refused)
      .toEqual(["member#m2", "settings#settings"]);
    expect((await body(await journal.GET())).records).toEqual([pip]);
  });
  it("never lets a browser say who can sign in, or add other fields", async () => {
    const { journal, signIn } = await site();
    await signIn();
    await journal.POST(send({ changes: [{ save: { ...pip, login_id: "someone", surname: "Park" } }] }));
    expect((await body(await journal.GET())).records).toEqual([pip]);
  });
  it("refuses requests other sites could send", async () => {
    const { journal, signIn } = await site();
    await signIn();
    expect((await journal.POST(send({ changes: [{ save: pip }] }, { "Sec-Fetch-Site": "cross-site" }))).status).toBe(400);
    expect((await journal.POST(send({ changes: [{ save: pip }] }, { "Content-Type": "text/plain" }))).status).toBe(400);
    expect((await body(await journal.GET())).records).toEqual([]);
  });
});
