import { host, nextId } from "./_host.ts";
import { need } from "./_caps.ts";
import { lookupCommand } from "./mocks.ts";

const SAFE = /^((mailto:\w+)|(tel:\w+)|(https?:\/\/\w+)).+/;

/** Open a link (http, https, mailto, tel) in the simulated browser. Logged only. */
export async function open(path: string, openWith?: string): Promise<void> {
  need("shell:allow-open", "plugin:shell|open");
  if (!SAFE.test(path) && !openWith) {
    throw `Scope not defined for URL "${path}". Allowed: http, https, mailto, tel.`;
  }
  await host().shell.openExternal(path);
}

export type ChildProcess<O = string> = { code: number | null; signal: number | null; stdout: O; stderr: O };
export type CommandEvents = { close: { code: number | null; signal: number | null }; error: string };
type Handler = (arg: never) => void;

export class EventEmitter<E extends Record<string, unknown>> {
  #h = new Map<keyof E, Set<Handler>>();
  on<K extends keyof E>(event: K, handler: (arg: E[K]) => void): this {
    let s = this.#h.get(event);
    if (!s) this.#h.set(event, (s = new Set()));
    s.add(handler as Handler);
    return this;
  }
  addListener<K extends keyof E>(event: K, handler: (arg: E[K]) => void): this {
    return this.on(event, handler);
  }
  once<K extends keyof E>(event: K, handler: (arg: E[K]) => void): this {
    const wrap = (arg: E[K]) => {
      this.off(event, wrap);
      handler(arg);
    };
    return this.on(event, wrap);
  }
  off<K extends keyof E>(event: K, handler: (arg: E[K]) => void): this {
    this.#h.get(event)?.delete(handler as Handler);
    return this;
  }
  removeListener<K extends keyof E>(event: K, handler: (arg: E[K]) => void): this {
    return this.off(event, handler);
  }
  removeAllListeners<K extends keyof E>(event?: K): this {
    if (event === undefined) this.#h.clear();
    else this.#h.delete(event);
    return this;
  }
  listenerCount<K extends keyof E>(event: K): number {
    return this.#h.get(event)?.size ?? 0;
  }
  emit<K extends keyof E>(event: K, arg: E[K]): void {
    for (const h of [...(this.#h.get(event) ?? [])]) h(arg as never);
  }
}

/** A spawned program. */
export class Child {
  pid: number;
  #killed: () => void;
  constructor(pid: number, onKill: () => void) {
    this.pid = pid;
    this.#killed = onKill;
  }
  async write(_data: string | Uint8Array | number[]): Promise<void> {}
  async kill(): Promise<void> {
    this.#killed();
  }
}

type MockResult = Partial<ChildProcess<string>> | string | undefined;

/**
 * A program cannot run in the browser. `execute` and `spawn` call the mock registered as `shell:<program>`:
 * `registerCommands({ "shell:git": ({ args }) => ({ code: 0, stdout: "..." }) })`. A string result is the stdout.
 */
export class Command<O = string> extends EventEmitter<{ close: { code: number | null; signal: number | null }; error: string }> {
  program: string;
  args: string[];
  options: Record<string, unknown>;
  stdout = new EventEmitter<{ data: O }>();
  stderr = new EventEmitter<{ data: O }>();
  constructor(program: string, args: string | string[] = [], options: Record<string, unknown> = {}) {
    super();
    this.program = program;
    this.args = typeof args === "string" ? [args] : args;
    this.options = options;
  }
  static create(program: string, args: string | string[] = [], options: Record<string, unknown> = {}): Command<string> {
    return new Command<string>(program, args, options);
  }
  static sidecar(program: string, args: string | string[] = [], options: Record<string, unknown> = {}): Command<string> {
    return new Command<string>(program, args, options);
  }
  async #run(permission: string, command: string): Promise<ChildProcess<O>> {
    need(permission, command);
    const mock = lookupCommand(`shell:${this.program}`);
    if (!mock) throw `Command "shell:${this.program}" has no simulator mock. Add it to shipvo.desktop.mocks.ts.`;
    const r = (await mock({ program: this.program, args: this.args, options: this.options })) as MockResult;
    if (typeof r === "string") return { code: 0, signal: null, stdout: r as O, stderr: "" as O };
    return { code: r?.code ?? 0, signal: r?.signal ?? null, stdout: (r?.stdout ?? "") as O, stderr: (r?.stderr ?? "") as O };
  }
  async execute(): Promise<ChildProcess<O>> {
    return this.#run("shell:allow-execute", "plugin:shell|execute");
  }
  /** Runs the mock, then emits `data` for each output line and `close`. */
  async spawn(): Promise<Child> {
    need("shell:allow-spawn", "plugin:shell|spawn");
    let killed = false;
    const child = new Child(nextId(), () => {
      killed = true;
    });
    const mock = lookupCommand(`shell:${this.program}`);
    if (!mock) throw `Command "shell:${this.program}" has no simulator mock. Add it to shipvo.desktop.mocks.ts.`;
    void this.#run("shell:allow-spawn", "plugin:shell|spawn").then(
      (r) => {
        const lines = (s: unknown) => String(s ?? "").split(/\r?\n/).filter((l, i, a) => l !== "" || i < a.length - 1);
        for (const l of lines(r.stdout)) if (!killed) this.stdout.emit("data", l as O);
        for (const l of lines(r.stderr)) if (!killed) this.stderr.emit("data", l as O);
        this.emit("close", { code: killed ? null : r.code, signal: killed ? 15 : r.signal });
      },
      (e) => this.emit("error", String(e)),
    );
    return child;
  }
}
