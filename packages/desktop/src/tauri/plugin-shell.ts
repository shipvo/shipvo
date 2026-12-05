import { host } from "./_host.ts";
import { lookupCommand } from "./mocks.ts";

const SAFE = /^((mailto:\w+)|(tel:\w+)|(https?:\/\/\w+)).+/;

/** Open a link (http, https, mailto, tel) in the simulated browser. Logged only. */
export async function open(path: string, openWith?: string): Promise<void> {
  if (!SAFE.test(path) && !openWith) {
    throw new Error(`Scope not defined for URL "${path}". Allowed: http, https, mailto, tel.`);
  }
  await host().shell.openExternal(path);
}

export type ChildProcess<O = string> = { code: number | null; signal: number | null; stdout: O; stderr: O };

/**
 * A program cannot run in the browser. `execute` calls the mock registered for `shell:<program>`
 * (`registerCommands({ "shell:git": ({ args }) => ({ code: 0, stdout: "..." }) })`).
 */
export class Command<O = string> {
  program: string;
  args: string[];
  options: Record<string, unknown>;
  constructor(program: string, args: string | string[] = [], options: Record<string, unknown> = {}) {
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
  async execute(): Promise<ChildProcess<O>> {
    const mock = lookupCommand(`shell:${this.program}`);
    if (!mock) {
      throw new Error(`Command "shell:${this.program}" has no simulator mock. Add it to shipvo.desktop.mocks.ts.`);
    }
    const r = (await mock({ program: this.program, args: this.args, options: this.options })) as Partial<ChildProcess<O>> | string | undefined;
    if (typeof r === "string") return { code: 0, signal: null, stdout: r as O, stderr: "" as O };
    return { code: r?.code ?? 0, signal: r?.signal ?? null, stdout: (r?.stdout ?? "") as O, stderr: (r?.stderr ?? "") as O };
  }
}
