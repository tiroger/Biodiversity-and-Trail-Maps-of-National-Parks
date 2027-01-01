import { beforeEach, describe, expect, it, vi } from "vitest";

/** A browser's cookies. */
const jar = new Map<string, { value: string; settings: string }>();
const asBrowser = (api: (request: Request) => Promise<Response>) => async (request: Request) => {
  request.headers.set("cookie", [...jar].map(([name, { value }]) => `${name}=${value}`).join("; "));
  const response = await api(request);
  for (const cookie of response.headers.getSetCookie()) {
    const [, name, value, settings] = /^([^=]+)=([^;]*); (.*)$/.exec(cookie)!;
    if (settings!.includes("Max-Age=0;")) jar.delete(name!);
    else jar.set(name!, { value: value!, settings: settings! });
  }
  return response;
};

const pip = { type: "member", id: "m1", nickname: "Pip", age_band: "5_to_7", picture: "fish", read_aloud: true, login_id: null };
type Body = { body: unknown; headers: Record<string, string> };
const send = (body: unknown, headers: Record<string, string> = {}): Body => ({ body, headers });

/** A fresh site each time, with the home version of the accounts kept in memory. */
async function site(settings: Record<string, string> = { FAMILY_FILE: ":memory:" }) {
  vi.resetModules();
  vi.unstubAllEnvs();
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
  const shown = vi.spyOn(console, "log").mockImplementation(() => {});
  const { api } = await import("@/lib/server/api");
  const to = (method: string, path: string) => ({ body, headers }: Body = { body: undefined, headers: {} }) =>
    asBrowser(api)(new Request(`http://park.test/api/${path}`, { method, headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) }));
  const code = { POST: to("POST", "account/code") };
  const account = { POST: to("POST", "account"), DELETE: to("DELETE", "account") };
  const journal = { GET: () => to("GET", "journal")(), POST: to("POST", "journal") };
  const newest = () => /: (\d{6})\s/.exec(String(shown.mock.calls.at(-1)?.[0]))![1]!;
  const signIn = async (email = "adult@park.test") => {
    await code.POST(send({ email }));
    return account.POST(send({ email, code: newest() }));
  };
  return { code, account, journal, newest, signIn, shown, to };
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
    for (const { settings } of jar.values()) expect(settings).toBe("Path=/api; Max-Age=31536000; HttpOnly; SameSite=Strict");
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

describe("in AWS Lambda", () => {
  it("answers API Gateway's requests like any other", async () => {
    const { shown } = await site();
    const { handler } = await import("@/lib/server/lambda");
    const event = (method: string, rawPath: string, body?: unknown, cookies?: string[]) => ({
      rawPath, rawQueryString: "", headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" }, cookies, requestContext: { http: { method } },
      ...(body ? { body: Buffer.from(JSON.stringify(body)).toString("base64"), isBase64Encoded: true } : { isBase64Encoded: false }),
    });
    const crumbs = (cookies: string[]) => cookies.map((cookie) => cookie.split(";")[0]!);
    const asked = await handler(event("POST", "/api/account/code", { email: "adult@park.test" }));
    const code = /: (\d{6})\s/.exec(String(shown.mock.calls.at(-1)?.[0]))![1]!;
    const entered = await handler(event("POST", "/api/account", { email: "adult@park.test", code }, crumbs(asked.cookies)));
    expect(entered.cookies).toHaveLength(3);
    expect(entered.headers).not.toHaveProperty("set-cookie");
    const read = await handler(event("GET", "/api/journal", undefined, crumbs(entered.cookies)));
    expect(JSON.parse(read.body)).toEqual({ account: "in", records: [] });
    expect((await handler(event("GET", "/api/secrets"))).statusCode).toBe(400);
  });
});

describe("the helper's door", () => {
  const question = { question: "A shady site", park: null, month: 8 };
  const helperSite = async (answer: () => Promise<unknown> = async () => ({ say: "Here.", month: 8, needs: [], picks: [] })) => {
    const asked = vi.fn(answer);
    vi.doMock("@/lib/server/park-helper", () => ({ askParkHelper: asked }));
    vi.doMock("@parks/core/open", () => ({ openFacts: () => ({}) }));
    const made = await site({ FAMILY_FILE: ":memory:", HELPER_MODEL: "test" });
    return { ...made, asked, helper: made.to("POST", "ask") };
  };
  it("is shut where no model is set", async () => {
    const { journal, signIn, to } = await site();
    await signIn();
    expect(await body(await journal.GET())).toEqual({ account: "in", records: [] });
    expect((await to("POST", "ask")(send(question))).status).toBe(400);
  });
  it("opens only for a signed-in adult, from this site, with a real question", async () => {
    const { journal, signIn, helper, asked } = await helperSite();
    expect(await body(await helper(send(question)))).toEqual({ account: "out" });
    expect(await body(await journal.GET())).toEqual({ account: "out", helper: true });
    await signIn();
    expect(await body(await journal.GET())).toEqual({ account: "in", records: [], helper: true });
    expect((await helper(send(question, { "sec-fetch-site": "cross-site" }))).status).toBe(400);
    for (const wrong of [{ question: "" }, { question: "x".repeat(301) }, { park: "../x" }, { month: 13 }, { before: Array(4).fill({ question: "a", say: "b" }) }, { before: [{ question: "a", say: "x".repeat(701) }] }]) expect((await helper(send({ ...question, ...wrong }))).status).toBe(400);
    expect(asked).not.toHaveBeenCalled();
    expect(await body(await helper(send(question)))).toEqual({ account: "in", answer: { say: "Here.", month: 8, needs: [], picks: [] } });
    expect(asked).toHaveBeenCalledTimes(1);
  });
  it("answers so many questions in a day, and again the next day", async () => {
    const { signIn, helper, asked } = await helperSite();
    await signIn();
    const many = async (n: number) => (await Promise.all(Array.from({ length: n }, () => helper(send(question))))).map(({ status }) => status);
    expect((await many(32)).filter((status) => status === 200)).toHaveLength(30);
    expect((await many(1))).toEqual([429]);
    expect(asked).toHaveBeenCalledTimes(30);
    const { fileHome } = await import("@/lib/server/at-home");
    let time = Date.parse("2027-01-01T23:00:00Z");
    const home = fileHome(":memory:", () => {}, () => time);
    expect([await home.mayAsk("f1", 1), await home.mayAsk("f1", 1), await home.mayAsk("f2", 1)]).toEqual([true, false, true]);
    time += 2 * 3_600_000;
    expect([await home.mayAsk("f1", 1), await home.mayAsk("f1", 1)]).toEqual([true, false]);
  });
  it("says so when Claude cannot be reached, and tells nobody why", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const { signIn, helper } = await helperSite(async () => { throw new Error("secret detail"); });
    await signIn();
    quiet.mockImplementation(() => {});
    const response = await helper(send(question));
    expect([response.status, await response.text()]).toEqual([503, '{"error":"unavailable"}']);
  });
});
