// Plain JavaScript renderer: everything native goes through window.notes (the preload's bridge).
const $ = (id) => document.getElementById(id);
const status = (t) => { $("status").textContent = t; };
const notes = window.notes;

$("platform").textContent = "Renderer platform: " + notes.platform;
notes.info().then((i) => { $("main-platform").textContent = "Main platform: " + i.platform; });

async function refresh() {
  const files = await notes.list();
  $("files").innerHTML = "";
  for (const f of files) { const li = document.createElement("li"); li.textContent = f;
    li.ondblclick = () => status("Opened " + f);
    li.oncontextmenu = (e) => { e.preventDefault(); status("Context menu for " + f); }; $("files").appendChild(li); }
}

async function save(direct) {
  const r = await (direct ? notes.saveDirect($("text").value) : notes.save($("text").value));
  if (r.saved) { notes.dirty(false); status("Saved " + r.path); await refresh(); } else status("Save cancelled");
}

$("text").addEventListener("input", () => notes.dirty($("text").value.length > 0));
$("save").onclick = () => save(false);
$("save-direct").onclick = () => save(true);
$("refresh").onclick = refresh;
$("notify").onclick = async () => { await notes.notify(); status("Reminder sent"); };
$("echo").onclick = async () => {
  const r = await notes.echo({ when: new Date(Date.UTC(2024, 0, 2, 3, 4, 5)), nested: { a: [1, 2, { b: "c" }] }, tags: new Set(["x", "y"]) });
  $("echo-out").textContent = JSON.stringify({
    mainSawDate: r.mainSawDate, mainSawIso: r.mainSawIso, mainSawDeep: r.mainSawDeep, mainSawSet: r.mainSawSet,
    atIsDate: r.reply.at instanceof Date, atIso: r.reply.at.toISOString(), deep: r.reply.nested.x[1].y,
  });
};
notes.onMenu((action) => { if (action === "save") save(false); });
notes.onStatus((t) => status(t));
refresh();
