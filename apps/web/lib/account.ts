/** Asks this site's own server. `body` is null when it could not be reached or was not working. */
export async function ask<T>(path: string, method: "GET" | "POST" | "DELETE", send?: object, seconds = 20): Promise<{ status: number; body: T | null }> {
  try {
    const response = await fetch(`/api/${path}`, {
      method, cache: "no-store", signal: AbortSignal.timeout(seconds * 1000),
      ...(send && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(send) }),
    });
    return { status: response.status, body: response.status < 500 ? await response.json() as T : null };
  } catch {
    return { status: 0, body: null };
  }
}
