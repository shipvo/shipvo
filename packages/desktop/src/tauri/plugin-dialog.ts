import { host, windowId } from "./_host.ts";

export type DialogFilter = { name: string; extensions: string[] };
export type OpenDialogOptions = {
  title?: string;
  filters?: DialogFilter[];
  defaultPath?: string;
  multiple?: boolean;
  directory?: boolean;
  recursive?: boolean;
  canCreateDirectories?: boolean;
};
export type OpenDialogReturn<T extends OpenDialogOptions> = T["directory"] extends true
  ? T["multiple"] extends true ? string[] | null : string | null
  : T["multiple"] extends true ? string[] | null : string | null;
export type SaveDialogOptions = { title?: string; filters?: DialogFilter[]; defaultPath?: string; canCreateDirectories?: boolean };
export type MessageDialogOptions = {
  title?: string;
  kind?: "info" | "warning" | "error";
  okLabel?: string;
  cancelLabel?: string;
  type?: "info" | "warning" | "error";
};

/** Pick a file or folder. A string, an array with `multiple`, or `null` when cancelled. */
export async function open<T extends OpenDialogOptions>(options: T = {} as T): Promise<OpenDialogReturn<T>> {
  const properties: ("openFile" | "openDirectory" | "multiSelections")[] = [options.directory ? "openDirectory" : "openFile"];
  if (options.multiple) properties.push("multiSelections");
  const paths = await host().dialog.open({
    title: options.title,
    defaultPath: options.defaultPath,
    filters: options.filters,
    properties,
    windowId: windowId(),
  });
  if (!paths || paths.length === 0) return null as OpenDialogReturn<T>;
  return (options.multiple ? paths : paths[0]) as OpenDialogReturn<T>;
}

/** Pick where to save. The chosen path, or `null` when cancelled. */
export async function save(options: SaveDialogOptions = {}): Promise<string | null> {
  return host().dialog.save({ title: options.title, defaultPath: options.defaultPath, filters: options.filters, windowId: windowId() });
}

function boxType(opts: string | MessageDialogOptions | undefined): "info" | "warning" | "error" {
  return (typeof opts === "object" && (opts.kind ?? opts.type)) || "info";
}
function boxTitle(opts: string | MessageDialogOptions | undefined, fallback: string): string {
  return typeof opts === "string" ? opts : opts?.title ?? fallback;
}

/** Show a message with one OK button. */
export async function message(message: string, options?: string | MessageDialogOptions): Promise<void> {
  const ok = typeof options === "object" && options.okLabel ? options.okLabel : "OK";
  await host().dialog.message({ type: boxType(options), title: boxTitle(options, "Message"), message, buttons: [ok], windowId: windowId() });
}

/** Ask a Yes / No question. `true` for Yes. */
export async function ask(message: string, options?: string | MessageDialogOptions): Promise<boolean> {
  const o = typeof options === "object" ? options : undefined;
  const r = await host().dialog.message({
    type: boxType(options) === "info" ? "question" : boxType(options),
    title: boxTitle(options, "Question"),
    message,
    buttons: [o?.okLabel ?? "Yes", o?.cancelLabel ?? "No"],
    defaultId: 0,
    cancelId: 1,
    windowId: windowId(),
  });
  return r.response === 0;
}

/** Ask an Ok / Cancel question. `true` for Ok. */
export async function confirm(message: string, options?: string | MessageDialogOptions): Promise<boolean> {
  const o = typeof options === "object" ? options : undefined;
  const r = await host().dialog.message({
    type: boxType(options) === "info" ? "question" : boxType(options),
    title: boxTitle(options, "Confirm"),
    message,
    buttons: [o?.okLabel ?? "Ok", o?.cancelLabel ?? "Cancel"],
    defaultId: 0,
    cancelId: 1,
    windowId: windowId(),
  });
  return r.response === 0;
}
