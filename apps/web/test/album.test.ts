import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

const id = (n: number) => n.toString(16).padStart(24, "0");
const photo = (n: number) => ({ id: id(n), park_id: "pinn", taken_at: "2025-04-03T09:00:00", width: 1600, height: 1200, favorite: false });
let home: string;
let cookies: string;
let api: (request: Request) => Promise<Response>;

const ask = (method: string, where: string, body?: unknown, headers: Record<string, string> = {}) =>
  api(new Request(`http://park.test/api/${where}`, { method, headers: { cookie: cookies, "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }));
const keep = (response: Response) => response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");

beforeEach(async () => {
  home = mkdtempSync(path.join(tmpdir(), "album-"));
  mkdirSync(path.join(home, "album"));
  writeFileSync(path.join(home, "album/photos.json"), JSON.stringify({ photos: [photo(1), photo(2)] }));
  for (const n of [1, 2]) for (const size of ["small", "large"]) writeFileSync(path.join(home, `album/${id(n)}-${size}.jpg`), `${size} ${n}`);
  writeFileSync(path.join(home, "secret.jpg"), "secret");
  vi.resetModules();
  vi.unstubAllEnvs();
  vi.stubEnv("FAMILY_FILE", path.join(home, "home.sqlite"));
  const shown = vi.spyOn(console, "log").mockImplementation(() => {});
  ({ api } = await import("@/lib/server/api"));
  cookies = "";
  cookies = keep(await ask("POST", "account/code", { email: "adult@park.test" }));
  cookies = keep(await ask("POST", "account", { email: "adult@park.test", code: /: (\d{6})\s/.exec(String(shown.mock.calls.at(-1)?.[0]))![1] }));
});
afterEach(() => { vi.restoreAllMocks(); rmSync(home, { recursive: true }); });

it("lists the photos and shows them to a signed-in adult", async () => {
  expect(await (await ask("GET", "album")).json()).toEqual({ account: "in", photos: [photo(1), photo(2)] });
  const picture = await ask("GET", `picture?id=${id(2)}&size=small`);
  expect([picture.status, picture.headers.get("content-type"), await picture.text()]).toEqual([200, "image/jpeg", "small 2"]);
  expect(picture.headers.get("cache-control")).toContain("private");
});
it("shows nothing to anyone else", async () => {
  cookies = "";
  expect(await (await ask("GET", "album")).json()).toEqual({ account: "out" });
  const picture = await ask("GET", `picture?id=${id(1)}&size=large`);
  expect([picture.status, await picture.json()]).toEqual([401, { account: "out" }]);
  expect(await (await ask("POST", "album", { leave_out: [id(1)] })).json()).toEqual({ account: "out" });
  expect(readdirSync(path.join(home, "album"))).toHaveLength(5);
});
it("opens nothing but the album's own pictures", async () => {
  for (const bad of ["../secret", `../album/${id(1)}`, "%2e%2e%2fsecret", "", id(1).toUpperCase().replace("1", "A")]) expect((await ask("GET", `picture?id=${bad}&size=small`)).status).toBe(400);
  expect((await ask("GET", `picture?id=${id(1)}&size=../../secret`)).status).toBe(400);
  expect((await ask("GET", `picture?id=${id(9)}&size=small`)).status).toBe(410);
});
it("deletes what is left out, and does not list it again", async () => {
  expect((await ask("POST", "album", { leave_out: ["../secret"] })).status).toBe(400);
  expect((await ask("POST", "album", { leave_out: [id(1)] }, { "sec-fetch-site": "cross-site" })).status).toBe(400);
  await Promise.all([ask("POST", "album", { leave_out: [id(1)] }), ask("POST", "album", { leave_out: [id(3)] })]);
  expect((await (await ask("GET", "album")).json()).photos).toEqual([photo(2)]);
  expect(readdirSync(path.join(home, "album")).sort()).toEqual([`${id(2)}-large.jpg`, `${id(2)}-small.jpg`, "left-out.json", "photos.json"]);
  expect(JSON.parse(readFileSync(path.join(home, "album/left-out.json"), "utf8"))).toEqual([id(1), id(3)]);
});
