// Tauri's fs plugin rejects with a message string. We reject with an Error that carries the same message and the Node-style code.
const TEXT: Record<string, string> = {
  ENOENT: "No such file or directory (os error 2)",
  EEXIST: "File exists (os error 17)",
  EISDIR: "Is a directory (os error 21)",
  ENOTDIR: "Not a directory (os error 20)",
  ENOTEMPTY: "Directory not empty (os error 39)",
};

export function desktopFsError(err: unknown, path: string): Error {
  const code = (err as { code?: string })?.code;
  const base = code && TEXT[code] ? TEXT[code] : String((err as Error)?.message ?? err);
  const e = new Error(`${base}: ${path}`) as Error & { code?: string };
  if (code) e.code = code;
  return e;
}
