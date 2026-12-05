import { host, windowId } from "./_host.ts";
import { need } from "./_caps.ts";
import { getName } from "./app.ts";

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
export type OpenDialogReturn<T extends OpenDialogOptions> = T["multiple"] extends true ? string[] | null : string | null;
export type SaveDialogOptions = { title?: string; filters?: DialogFilter[]; defaultPath?: string; canCreateDirectories?: boolean };

export type MessageDialogDefaultButtons = "Ok" | "OkCancel" | "YesNo" | "YesNoCancel";
export type MessageDialogCustomButtons =
  | { ok: string }
  | { ok: string; cancel: string }
  | { yes: string; no: string; cancel: string }
  | { yes: string; no: string };
export type MessageDialogButtons = MessageDialogDefaultButtons | MessageDialogCustomButtons;
export type MessageDialogResult = "Yes" | "No" | "Ok" | "Cancel" | (string & {});
export type MessageDialogOptions = {
  title?: string;
  kind?: "info" | "warning" | "error";
  buttons?: MessageDialogButtons;
  /** Deprecated in Tauri: use `buttons`. */
  okLabel?: string;
  cancelLabel?: string;
  type?: "info" | "warning" | "error";
};

/** Pick a file or folder. A string, an array with `multiple`, or `null` when cancelled. */
export async function open<T extends OpenDialogOptions>(options: T = {} as T): Promise<OpenDialogReturn<T>> {
  need("dialog:allow-open", "plugin:dialog|open");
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
  need("dialog:allow-save", "plugin:dialog|save");
  return host().dialog.save({ title: options.title, defaultPath: options.defaultPath, filters: options.filters, windowId: windowId() });
}

/** The labels drawn, and the result each button gives (a default button gives its name, a custom one gives its label). */
function plan(buttons: MessageDialogButtons, okLabel?: string, cancelLabel?: string): { labels: string[]; results: string[] } {
  if (typeof buttons === "object") {
    if ("yes" in buttons) {
      const b = buttons as { yes: string; no: string; cancel?: string };
      const labels = [b.yes, b.no, ...(b.cancel ? [b.cancel] : [])];
      return { labels, results: labels };
    }
    const b = buttons as { ok: string; cancel?: string };
    const labels = [b.ok, ...(b.cancel ? [b.cancel] : [])];
    return { labels, results: labels };
  }
  switch (buttons) {
    case "OkCancel": {
      const l = [okLabel ?? "Ok", cancelLabel ?? "Cancel"];
      return { labels: l, results: l };
    }
    case "YesNo": {
      const l = [okLabel ?? "Yes", cancelLabel ?? "No"];
      return { labels: l, results: l };
    }
    case "YesNoCancel":
      return { labels: ["Yes", "No", "Cancel"], results: ["Yes", "No", "Cancel"] };
    default:
      return { labels: [okLabel ?? "OK"], results: [okLabel ?? "Ok"] };
  }
}

async function box(
  command: string,
  permission: string,
  text: string,
  options: string | MessageDialogOptions | undefined,
  fallbackButtons: MessageDialogButtons,
  question: boolean,
): Promise<{ result: string; first: string }> {
  need(permission, command);
  const o: MessageDialogOptions = typeof options === "string" ? { title: options } : options ?? {};
  const kind = o.kind ?? o.type ?? "info";
  const { labels, results } = plan(o.buttons ?? fallbackButtons, o.okLabel, o.cancelLabel);
  const r = await host().dialog.message({
    type: kind === "info" && question ? "question" : kind,
    title: o.title ?? (await getName()),
    message: text,
    buttons: labels,
    defaultId: 0,
    cancelId: labels.length > 1 ? labels.length - 1 : 0,
    windowId: windowId(),
  });
  const i = r.response >= 0 && r.response < results.length ? r.response : labels.length - 1;
  return { result: results[i], first: results[0] };
}

/** Show a message. Resolves with the pressed button: "Ok", "Yes", "No", "Cancel" or the custom label. */
export async function message(message: string, options?: string | MessageDialogOptions): Promise<MessageDialogResult> {
  return (await box("plugin:dialog|message", "dialog:allow-message", message, options, "Ok", false)).result;
}

/** Ask a Yes / No question. `true` for Yes. */
export async function ask(message: string, options?: string | MessageDialogOptions): Promise<boolean> {
  const b = await box("plugin:dialog|ask", "dialog:allow-ask", message, options, "YesNo", true);
  return b.result === b.first;
}

/** Ask an Ok / Cancel question. `true` for Ok. */
export async function confirm(message: string, options?: string | MessageDialogOptions): Promise<boolean> {
  const b = await box("plugin:dialog|confirm", "dialog:allow-confirm", message, options, "OkCancel", true);
  return b.result === b.first;
}
