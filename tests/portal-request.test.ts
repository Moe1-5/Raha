import { expect, test } from "bun:test";
import { api } from "../src/portal/api";

test("commands without fields send JSON through the pilot proxy while GET and uploads keep their bodies", async () => {
  const previousFetch = globalThis.fetch;
  const previousWindow = globalThis.window;
  const requests: RequestInit[] = [];
  globalThis.window = { setTimeout, clearTimeout } as unknown as Window & typeof globalThis;
  globalThis.fetch = (async (_url: unknown, options: RequestInit) => {
    requests.push(options);
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;
  try {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      await api("/v1/test-command", { method });
      const request = requests.at(-1)!;
      expect(request.body).toBe("{}");
      expect(new Headers(request.headers).get("content-type")).toBe("application/json");
    }
    await api("/v1/test-command", { method: "POST", body: { note: "Approved" } });
    expect(requests.at(-1)!.body).toBe('{"note":"Approved"}');
    await api("/v1/test-command");
    expect(requests.at(-1)!.body).toBeUndefined();
    expect(new Headers(requests.at(-1)!.headers).has("content-type")).toBe(false);
    const upload = new Blob(["image"]);
    await api("/v1/test-upload", { method: "POST", upload });
    expect(requests.at(-1)!.body).toBe(upload);
    expect(new Headers(requests.at(-1)!.headers).get("content-type")).toBe("application/octet-stream");
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.window = previousWindow;
  }
});
