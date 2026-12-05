// The counter starter of the Native SDK's default template (as shipped by PiPilot's Native Lab: app.json + src/core.ts + src/app.native).
// Only the backticks in the header comments of core.ts were replaced by quotes, so the text fits in a template string.
// Used by the tests and as the example in README.md.

export const COUNTER_APP_JSON = `{
  "$schema": "https://schema.native-sdk.dev/app/v1.json",
  "id": "dev.native_sdk.lab-starter",
  "name": "lab-starter",
  "display_name": "Lab Starter",
  "description": "A counter that lives in one native window.",
  "version": "0.1.0",
  "platforms": ["macos", "linux"],
  "permissions": ["view", "command"],
  "capabilities": ["native_views", "gpu_surfaces"],
  "shell": { "windows": [{ "label": "main", "title": "Lab Starter", "width": 480, "height": 320 }] },
  "web_engine": "system"
}`;

export const COUNTER_CORE = `// The app core: Model, Msg, update, and the pure helpers they call -
// plain TypeScript in the app-core subset, compiled to native code at
// build time (no JS runtime ships in the binary). The view lives in
// app.native and binds this model by its own field names exactly as
// written here ('tickCount' binds as '{tickCount}').

import { Cmd, Sub } from "@native-sdk/core";

export interface Model {
  readonly count: number;
  readonly ticking: boolean;
  readonly tickCount: number;
  readonly stampedMs: number;
}

export type Msg =
  | { readonly kind: "increment" }
  | { readonly kind: "decrement" }
  | { readonly kind: "reset" }
  | { readonly kind: "toggle_ticking" }
  | { readonly kind: "stamp" }
  | { readonly kind: "stamped"; readonly at: number }
  | { readonly kind: "tick"; readonly at: number };

// 'tick' and 'stamped' are dispatched by the host (timer fires and the
// Cmd.now result), never from markup - this list keeps native check's
// unbound-state lint honest about that.
export const viewUnbound = ["tick", "stamped"] as const;

export function initialModel(): Model {
  return { count: 0, ticking: false, tickCount: 0, stampedMs: -1 };
}

// Exported single-model helpers become bindings too: '{total}' in
// app.native reads this.
export function total(model: Model): number {
  return model.count + model.tickCount;
}

export function update(model: Model, msg: Msg): Model | [Model, Cmd<Msg>] {
  switch (msg.kind) {
    case "increment":
      return { ...model, count: model.count < 1000000 ? model.count + 1 : model.count };
    case "decrement":
      return { ...model, count: model.count > -1000000 ? model.count - 1 : model.count };
    case "reset":
      return { ...model, count: 0, tickCount: 0 };
    case "toggle_ticking":
      return { ...model, ticking: !model.ticking };
    case "stamp":
      // Effects are data: the host performs this after commit and
      // dispatches 'stamped' with the time.
      return [model, Cmd.now("stamped")];
    case "stamped":
      return { ...model, stampedMs: msg.at };
    case "tick":
      return { ...model, tickCount: model.tickCount < 1000000 ? model.tickCount + 1 : model.tickCount };
  }
}

// Recurring effects are declared from the model: while 'ticking' holds,
// the host fires 'tick' every second; flip it off and the timer stops.
export function subscriptions(model: Model): Sub<Msg> {
  if (!model.ticking) return Sub.none;
  return Sub.timer("tick", 1000, "tick");
}
`;

export const COUNTER_MARKUP = `<!-- The whole view: markup over the core's emitted model. Embedded at
     build time and hot-reloaded while native dev runs. -->
<column gap="12" padding="16">
  <row gap="8" cross="center">
    <text grow="1">Counter</text>
    <button size="sm" variant="ghost" on-press="reset">Reset</button>
  </row>
  <row gap="8" main="center" cross="center" grow="1">
    <button variant="secondary" on-press="decrement">-</button>
    <text>{count}</text>
    <button variant="primary" on-press="increment">+</button>
  </row>
  <row gap="8" cross="center">
    <switch checked="{ticking}" on-toggle="toggle_ticking">Tick every second</switch>
    <text grow="1">ticks {tickCount}</text>
    <button size="sm" on-press="stamp">Stamp</button>
  </row>
  <!-- The empty state is markup, not model surgery: stampedMs starts
       at -1 (never stamped), and the view says what Stamp will do
       instead of printing "-1ms". -->
  <if test="{stampedMs < 0}">
    <status-bar>total: {total} | press Stamp for a timestamp</status-bar>
  </if>
  <else>
    <status-bar>total: {total} | stamped: {stampedMs}ms</status-bar>
  </else>
</column>
`;

/** A second, richer app: keyed list, text entry, templates, tabs, select, dialog, accordion. Written for the tests. */
export const TODO_CORE = `import { Cmd, utf8Bytes, applyTextInputEvent } from "@native-sdk/core";

export interface Task { readonly id: number; readonly title: Uint8Array; readonly done: boolean }
export interface Model {
  readonly tasks: readonly Task[];
  readonly nextId: number;
  readonly filter: "all" | "active" | "done";
  readonly draft: Uint8Array;
  readonly menuOpen: boolean;
  readonly confirmOpen: boolean;
  readonly tab: string;
  readonly volume: number;
  readonly faqOpen: boolean;
  readonly submits: number;
}
export type Msg =
  | { readonly kind: "add" }
  | { readonly kind: "toggle"; readonly id: number }
  | { readonly kind: "set_filter"; readonly filter: string }
  | { readonly kind: "draft_edit"; readonly edit: { kind: string } }
  | { readonly kind: "open_menu" }
  | { readonly kind: "close_menu" }
  | { readonly kind: "ask" }
  | { readonly kind: "close_ask" }
  | { readonly kind: "show_tab"; readonly name: string }
  | { readonly kind: "volume_changed"; readonly fraction: number }
  | { readonly kind: "toggle_faq" }
  | { readonly kind: "boom" }
  | { readonly kind: "copy_all" };

export function initialModel(): Model {
  return { tasks: [{ id: 1, title: utf8Bytes("Ship the core"), done: false }, { id: 2, title: utf8Bytes("Write docs"), done: true }], nextId: 3, filter: "all", draft: new Uint8Array(0), menuOpen: false, confirmOpen: false, tab: "list", volume: 0.25, faqOpen: false, submits: 0 };
}
export function visibleTasks(model: Model): readonly Task[] {
  if (model.filter === "active") return model.tasks.filter((t) => !t.done);
  if (model.filter === "done") return model.tasks.filter((t) => t.done);
  return model.tasks;
}
export function doneCount(model: Model): number { return model.tasks.filter((t) => t.done).length; }
export function update(model: Model, msg: Msg): Model | [Model, Cmd<Msg>] {
  switch (msg.kind) {
    case "add": {
      if (model.draft.length === 0) return model;
      return { ...model, tasks: [...model.tasks, { id: model.nextId, title: model.draft, done: false }], nextId: model.nextId + 1, draft: new Uint8Array(0), submits: model.submits + 1 };
    }
    case "toggle": return { ...model, tasks: model.tasks.map((t) => (t.id === msg.id ? { ...t, done: !t.done } : t)) };
    case "set_filter": return { ...model, filter: msg.filter as Model["filter"], menuOpen: false };
    case "draft_edit": return { ...model, draft: applyTextInputEvent(model.draft, msg.edit as never) };
    case "open_menu": return { ...model, menuOpen: true };
    case "close_menu": return { ...model, menuOpen: false };
    case "ask": return { ...model, confirmOpen: true };
    case "close_ask": return { ...model, confirmOpen: false };
    case "show_tab": return { ...model, tab: msg.name };
    case "volume_changed": return { ...model, volume: msg.fraction };
    case "toggle_faq": return { ...model, faqOpen: !model.faqOpen };
    case "boom": throw new Error("boom from update");
    case "copy_all": return [model, Cmd.clipboardWrite(utf8Bytes("all tasks"))];
  }
}
`;

export const TODO_MARKUP = `<template name="pill" args="label kind=info">
  <badge variant="secondary">{label} ({kind})</badge>
</template>
<column gap="8" padding="12">
  <row gap="8" cross="center">
    <text-field text="{draft}" placeholder="New task" label="New task" on-input="draft_edit" on-submit="add" grow="1" />
    <button variant="primary" on-press="add">Add</button>
  </row>
  <tabs>
    <button selected="{tab == 'list'}" on-press="show_tab:list">List</button>
    <button selected="{tab == 'more'}" on-press="show_tab:more">More</button>
  </tabs>
  <if test="{tab == 'list'}">
    <stack>
      <button variant="outline" icon="chevron-down" on-press="open_menu">Filter: {filter}</button>
      <if test="{menuOpen}">
        <dropdown-menu anchor="below" on-dismiss="close_menu">
          <menu-item selected="{filter == 'all'}" on-press="set_filter:all">All</menu-item>
          <menu-item selected="{filter == 'active'}" on-press="set_filter:active">Active</menu-item>
          <menu-item selected="{filter == 'done'}" on-press="set_filter:done">Done</menu-item>
        </dropdown-menu>
      </if>
    </stack>
    <scroll grow="1">
      <column gap="2">
        <for each="visibleTasks" key="id" as="t">
          <row gap="8" cross="center" padding="4">
            <checkbox checked="{t.done}" on-toggle="toggle:{t.id}" label="Done {t.title}" />
            <text grow="1">{t.title}</text>
            <use template="pill" label="{t.id}" />
          </row>
        </for>
        <else><text foreground="text_muted">Nothing here</text></else>
      </column>
    </scroll>
    <status-bar>{doneCount} of {plural(doneCount, 'task', 'tasks')} done, volume {percent(volume)}</status-bar>
  </if>
  <else>
    <slider value="{volume}" on-change="volume_changed" label="Volume" />
    <accordion text="FAQ" selected="{faqOpen}" on-toggle="toggle_faq"><text>Answer</text></accordion>
    <button variant="destructive" on-press="ask">Delete all</button>
    <button on-press="boom">Boom</button>
    <button on-press="copy_all">Copy</button>
    <progress value="{volume}" width="120" />
    <icon name="check-circle" />
    <terminal />
  </else>
  <if test="{confirmOpen}">
    <dialog text="Delete all?" width="320" height="160" padding="16" on-dismiss="close_ask">
      <column gap="8"><spacer height="28" /><row main="end" gap="8"><button on-press="close_ask">Cancel</button><button variant="destructive" on-press="close_ask">Delete</button></row></column>
    </dialog>
  </if>
</column>
`;
