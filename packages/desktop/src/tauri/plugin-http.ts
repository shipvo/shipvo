import { logEvent } from "./_host.ts";
import { need } from "./_caps.ts";
import { lookupCommand } from "./mocks.ts";

/**
 * The simulator makes no network calls. `fetch` calls the mock named `http:fetch`:
 * `registerCommands({ "http:fetch": ({ url, method }) => ({ status: 200, body: "{}" }) })`.
 * The mock may return a `Response`, a string (the body of a 200), or `{ status?, headers?, body? }`.
 */
export async function fetch(input: URL | Request | string, init?: RequestInit): Promise<Response> {
  need("http:default", "plugin:http|fetch");
  const url = input instanceof Request ? input.url : String(input);
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const mock = lookupCommand("http:fetch");
  if (!mock) {
    logEvent("invoke.unmocked", { command: "http:fetch", url });
    throw `Command "http:fetch" has no simulator mock. Add it to shipvo.desktop.mocks.ts.`;
  }
  logEvent("invoke.call", { command: "http:fetch", url, method });
  const r = (await mock({ url, method, headers: init?.headers ?? {}, body: init?.body ?? null })) as unknown;
  if (typeof Response !== "undefined" && r instanceof Response) return r;
  if (typeof r === "string") return new Response(r, { status: 200 });
  const o = (r ?? {}) as { status?: number; headers?: Record<string, string>; body?: unknown };
  const body = o.body === undefined ? null : typeof o.body === "string" ? o.body : JSON.stringify(o.body);
  return new Response(body, { status: o.status ?? 200, headers: o.headers });
}
