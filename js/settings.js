/* Settings: saved in this browser. Settings.get() returns the current values; Settings.open() shows the dialog.
   Pages listen for the "bingo-settings" event on window to redraw when something changes. */
var Settings = (function () {
  var KEY = "bingo.settings.v1";
  var defaults = { name: "", showBonus: true, showDoneText: true, showBreakdown: true, discordImage: true, homePhotos: true };

  function get() {
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) {}
    var out = {};
    Object.keys(defaults).forEach(function (k) { out[k] = k in saved ? saved[k] : defaults[k]; });
    return out;
  }
  function set(patch) {
    var cur = get();
    Object.keys(patch).forEach(function (k) { cur[k] = patch[k]; });
    try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch (e) {}
    window.dispatchEvent(new CustomEvent("bingo-settings"));
  }

  /* ----- Discord webhooks: a named list saved in this browser only ----- */
  var HK = "bingo.webhooks.v1", HOOK_RE = /^https:\/\/((ptb|canary)\.)?(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+/;
  function hookData() {
    var d = null;
    try { d = JSON.parse(localStorage.getItem(HK) || "null"); } catch (e) {}
    if (!d || !Array.isArray(d.hooks)) {
      d = { hooks: [], last: "" };
      try {   // carry over the single webhook saved by the older version
        var old = JSON.parse(localStorage.getItem("bingo.discord.v1") || "{}");
        if (old.webhook) { d.hooks.push({ id: "h" + Date.now().toString(36), name: "My Discord", url: old.webhook }); d.last = d.hooks[0].id; hookWrite(d); }
      } catch (e) {}
    }
    return d;
  }
  function hookWrite(d) { try { localStorage.setItem(HK, JSON.stringify(d)); } catch (e) {} window.dispatchEvent(new CustomEvent("bingo-hooks")); }
  var hooks = {
    all: function () { return hookData().hooks; },
    last: function () { return hookData().last; },
    setLast: function (id) { var d = hookData(); d.last = id; try { localStorage.setItem(HK, JSON.stringify(d)); } catch (e) {} },
    save: function (list) { var d = hookData(); d.hooks = list; if (!list.some(function (h) { return h.id === d.last; })) d.last = ""; hookWrite(d); },
    valid: function (url) { return HOOK_RE.test(url || ""); }
  };
  /* fills a <select> with the saved webhooks; "" means none picked */
  function fillHookSelect(sel, chosen, noneLabel) {
    var list = hooks.all().filter(function (h) { return hooks.valid(h.url); });
    sel.textContent = "";
    function opt(value, text) { var o = document.createElement("option"); o.value = value; o.textContent = text; sel.append(o); }
    if (noneLabel) opt("", noneLabel);
    list.forEach(function (h, i) { opt(h.id, h.name || "Webhook " + (i + 1)); });
    if (list.some(function (h) { return h.id === chosen; })) sel.value = chosen;
    else if (noneLabel) sel.value = "";
    return list;
  }

  var dlg = null;
  var toggles = [
    ["homePhotos", "Show pictures on the home screen", "Turn this off to show completed squares as plain green on your board previews."],
    ["showBonus", "Show bonus tags on squares", "The small tag in a square's corner, like “New anime”."],
    ["showDoneText", "Show the square's text once it's completed", "Turn this off to show only the picture or green on completed squares."],
    ["showBreakdown", "Show the points breakdown", "The line under your total, like “2 squares +6 · bonus +6”."],
    ["discordImage", "Attach the board picture to Discord posts", "You can still change this each time you post."]
  ];
  function build() {
    dlg = document.createElement("dialog");
    dlg.setAttribute("aria-labelledby", "set-title");
    var form = document.createElement("form"); form.className = "sheet"; form.method = "dialog";
    var h = document.createElement("h2"); h.id = "set-title"; h.textContent = "Settings";
    form.append(h);

    var f = document.createElement("div"); f.className = "field";
    var l = document.createElement("label"); l.setAttribute("for", "set-name"); l.textContent = "Your name";
    var inp = document.createElement("input"); inp.type = "text"; inp.id = "set-name"; inp.maxLength = 40; inp.autocomplete = "off"; inp.placeholder = "Shown on board pictures and Discord posts";
    inp.addEventListener("input", function () { set({ name: inp.value.trim() }); });
    f.append(l, inp); form.append(f);

    function section(id, title) {
      var d = document.createElement("details"); d.className = "section"; d.id = id;
      var sm = document.createElement("summary"); sm.textContent = title; d.append(sm); form.append(d); return d;
    }
    var display = section("set-display", "Display"), discord = section("set-discord", "Discord"), backup = section("set-backup", "Backup");

    toggles.forEach(function (t) {
      var w = document.createElement("div"); w.className = "field";
      var lab = document.createElement("label"); lab.className = "check";
      var cb = document.createElement("input"); cb.type = "checkbox"; cb.id = "set-" + t[0];
      cb.addEventListener("change", function () { var p = {}; p[t[0]] = cb.checked; set(p); });
      var sp = document.createElement("span"); sp.textContent = t[1];
      lab.append(cb, sp);
      var hint = document.createElement("p"); hint.className = "hint"; hint.textContent = t[2];
      w.append(lab, hint); (t[0] === "discordImage" ? discord : display).append(w);
    });

    var hw = document.createElement("fieldset"); hw.className = "field";
    var hl = document.createElement("legend"); hl.textContent = "Discord webhooks";
    var hh = document.createElement("p"); hh.className = "hint";
    hh.textContent = "Add a name and the webhook link for each Discord channel you post to. They are saved in this browser only, so don't share the links.";
    var hrows = document.createElement("div"); hrows.id = "set-hooks";
    var hadd = document.createElement("button"); hadd.type = "button"; hadd.className = "btn small"; hadd.textContent = "Add a webhook";
    hadd.addEventListener("click", function () {
      var l = hooks.all(); l.push({ id: "h" + Date.now().toString(36) + Math.floor(Math.random() * 1e3), name: "", url: "" }); hooks.save(l); drawHooks();
      var ins = hrows.querySelectorAll(".hook-row"); ins[ins.length - 1].querySelector("input").focus();
    });
    hw.append(hl, hh, hrows, hadd); discord.prepend(hw); discord.insertBefore(discord.querySelector("summary"), hw);

    var bk = buildBackup(); bk.querySelector("legend").remove(); backup.append(bk);

    var row = document.createElement("div"); row.className = "row";
    var done = document.createElement("button"); done.type = "button"; done.className = "btn primary"; done.textContent = "Done";
    done.addEventListener("click", function () { dlg.close(); });
    row.append(done); form.append(row);
    dlg.append(form); document.body.append(dlg);
    dlg.addEventListener("close", function () {   // drop rows left completely empty
      var l = hooks.all(), keep = l.filter(function (h) { return h.name.trim() || h.url.trim(); });
      if (keep.length !== l.length) hooks.save(keep);
    });
  }
  function buildBackup() {
    function mk(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
    function many(n, word) { return n + " " + word + (n === 1 ? "" : "s"); }
    var w = mk("fieldset", "field"), pending = null;
    var acts = mk("div", "actions"), down = mk("button", "btn small", "Download backup"), up = mk("button", "btn small", "Restore from backup");
    down.type = up.type = "button"; down.id = "bk-down"; up.id = "bk-up";
    var file = mk("input"); file.type = "file"; file.id = "bk-file"; file.accept = ".json,application/json"; file.hidden = true;
    var msg = mk("p", "hint"); msg.id = "bk-msg"; msg.setAttribute("role", "status"); msg.hidden = true;
    var ask = mk("div", "actions"); ask.hidden = true;
    var yes = mk("button", "btn small primary", "Restore it"), no = mk("button", "btn small", "Cancel"); yes.type = no.type = "button"; yes.id = "bk-yes";
    ask.append(yes, no); acts.append(down, up, file);
    w.append(mk("legend", "", "Backup"), mk("p", "hint", "Saves all your boards, photos, lists and point systems in one file. Use it to get them back or move them to another device. Discord webhooks aren't included, so you'd add those again on a new device."), acts, msg, ask);
    function say(t, bad) { msg.hidden = !t; msg.textContent = t || ""; msg.style.color = bad ? "var(--danger)" : ""; }
    function reset() { pending = null; ask.hidden = true; say(""); }
    down.addEventListener("click", function () {
      reset(); down.disabled = true; say("Making your backup…");
      Store.backup.make(get()).then(function (blob) {
        var a = document.createElement("a"), d = new Date();
        a.href = URL.createObjectURL(blob);
        a.download = "bingo-backup-" + d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2) + ".json";
        document.body.append(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
        say("Backup downloaded. Keep it somewhere safe.");
      }).catch(function () { say("The backup couldn't be made. Reload the page and try again.", true); })
        .then(function () { down.disabled = false; });
    });
    up.addEventListener("click", function () { file.click(); });
    file.addEventListener("change", function () {
      var f = file.files[0]; file.value = ""; if (!f) return;
      reset();
      f.text().then(function (t) {
        pending = Store.backup.parse(t);
        say("Backup from " + Store.fmtDate(pending.savedAt) + ": " + many(pending.boards.length, "board") + ", " + many(pending.lists.length, "list") + ", " +
          many(pending.points.length, "point system") + ", " + many(Object.keys(pending.photos).length, "photo") +
          ". Anything in the backup goes back to how it was then. Anything newer that isn't in it stays.");
        ask.hidden = false;
      }).catch(function () { say("That file isn't a backup from this site.", true); });
    });
    no.addEventListener("click", reset);
    yes.addEventListener("click", function () {
      if (!pending) return;
      var d = pending; pending = null; ask.hidden = true; say("Restoring…");
      Store.backup.restore(d).then(function () {
        if (d.settings && typeof d.settings === "object") {
          var p = {}; Object.keys(defaults).forEach(function (k) { if (typeof d.settings[k] === typeof defaults[k]) p[k] = d.settings[k]; });
          try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {}
        }
        location.reload();
      }).catch(function () { say("The restore didn't finish. This browser may be out of space. Your boards weren't changed.", true); });
    });
    dlgReset = reset;
    return w;
  }
  var dlgReset = null;
  function drawHooks() {
    var host = document.getElementById("set-hooks"), list = hooks.all(); host.textContent = "";
    if (!list.length) { var p0 = document.createElement("p"); p0.className = "hint"; p0.textContent = "No webhooks yet."; host.append(p0); }
    list.forEach(function (h, i) {
      var r = document.createElement("div"); r.className = "hook-row";
      var n = document.createElement("input"); n.type = "text"; n.placeholder = "Name, like Anime server"; n.maxLength = 40; n.value = h.name; n.setAttribute("aria-label", "Webhook name");
      var u = document.createElement("input"); u.type = "text"; u.placeholder = "https://discord.com/api/webhooks/..."; u.value = h.url; u.spellcheck = false; u.autocomplete = "off"; u.setAttribute("aria-label", "Webhook link");
      var bad = document.createElement("span"); bad.className = "hook-bad"; bad.textContent = "That doesn't look like a Discord webhook link."; bad.hidden = true;
      function check() { bad.hidden = !u.value.trim() || hooks.valid(u.value.trim()); u.classList.toggle("invalid", !bad.hidden); }
      function persist() { var l = hooks.all(); if (!l[i]) return; l[i].name = n.value.trim(); l[i].url = u.value.trim(); hooks.save(l); check(); }
      n.addEventListener("input", persist); u.addEventListener("input", persist); check();
      var x = document.createElement("button"); x.type = "button"; x.className = "btn small"; x.textContent = "Remove";
      x.addEventListener("click", function () { var l = hooks.all(); l.splice(i, 1); hooks.save(l); drawHooks(); });
      r.append(n, u, x, bad); host.append(r);
    });
  }
  /* section: "discord" opens straight to the webhooks, otherwise Display is open */
  function open(section) {
    if (!dlg) build();
    ["display", "discord", "backup"].forEach(function (k) { document.getElementById("set-" + k).open = k === (section || "display"); });
    var s = get();
    document.getElementById("set-name").value = s.name;
    toggles.forEach(function (t) { document.getElementById("set-" + t[0]).checked = !!s[t[0]]; });
    drawHooks(); dlgReset();
    dlg.showModal();
  }

  /* carry over the name saved by the first Discord dialog */
  (function migrate() {
    try {
      var d = JSON.parse(localStorage.getItem("bingo.discord.v1") || "{}");
      if (d.user && !("name" in JSON.parse(localStorage.getItem(KEY) || "{}"))) set({ name: d.user });
    } catch (e) {}
  })();

  return { get: get, set: set, open: open, hooks: hooks, fillHookSelect: fillHookSelect };
})();
