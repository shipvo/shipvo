import { logEvent } from "./_host.ts";

export type LogOptions = { file?: string; line?: number; keyValues?: Record<string, string | undefined> };
export type LoggerFn = (fn: (payload: { level: number; message: string }) => void) => Promise<() => void>;
const LEVELS = { trace: 1, debug: 2, info: 3, warn: 4, error: 5 } as const;
const sinks = new Set<(p: { level: number; message: string }) => void>();

async function write(level: keyof typeof LEVELS, message: string, options?: LogOptions): Promise<void> {
  logEvent(`log.${level}`, { message, ...(options?.file ? { file: options.file, line: options.line } : {}) });
  for (const s of [...sinks]) s({ level: LEVELS[level], message });
}

export async function error(message: string, options?: LogOptions): Promise<void> {
  return write("error", message, options);
}
export async function warn(message: string, options?: LogOptions): Promise<void> {
  return write("warn", message, options);
}
export async function info(message: string, options?: LogOptions): Promise<void> {
  return write("info", message, options);
}
export async function debug(message: string, options?: LogOptions): Promise<void> {
  return write("debug", message, options);
}
export async function trace(message: string, options?: LogOptions): Promise<void> {
  return write("trace", message, options);
}

/** Print log lines to the browser console. Returns a function that stops it. */
export async function attachConsole(): Promise<() => void> {
  const sink = (p: { level: number; message: string }) => {
    const fn = p.level >= 5 ? console.error : p.level === 4 ? console.warn : console.log;
    fn(p.message);
  };
  sinks.add(sink);
  return () => void sinks.delete(sink);
}

export async function attachLogger(fn: (payload: { level: number; message: string }) => void): Promise<() => void> {
  sinks.add(fn);
  return () => void sinks.delete(fn);
}
