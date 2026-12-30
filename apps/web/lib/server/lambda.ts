import { api } from "./api";

/** What API Gateway sends (its HTTP API, payload version 2.0), as far as it is used here. */
type Event = {
  rawPath: string; rawQueryString: string; headers: Record<string, string | undefined>; cookies?: string[];
  body?: string; isBase64Encoded: boolean; requestContext: { http: { method: string } };
};

/** Runs the family's server in AWS Lambda. */
export async function handler(event: Event) {
  const { method } = event.requestContext.http;
  const headers = new Headers();
  for (const [name, value] of Object.entries(event.headers)) if (value !== undefined) headers.set(name, value);
  if (event.cookies) headers.set("cookie", event.cookies.join("; "));
  const body = event.body === undefined || method === "GET" ? undefined : Buffer.from(event.body, event.isBase64Encoded ? "base64" : "utf8");
  const response = await api(new Request(new URL(event.rawPath, "https://park-journal.invalid"), { method, headers, body }));
  return {
    statusCode: response.status,
    headers: Object.fromEntries([...response.headers].filter(([name]) => name !== "set-cookie")),
    cookies: response.headers.getSetCookie(),
    body: await response.text(),
  };
}
