/* Settings: saved in this browser. Settings.get() returns the current values; Settings.open() shows the dialog.
   Pages listen for the "bingo-settings" event on window to redraw when something changes. */
var Settings = (function () {
  var KEY = "bingo.settings.v1";
  var defaults = { name: "", showBonus: true, showDoneText: true, showBreakdown: true, discordImage: true };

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

  var dlg = null;
  var toggles = [
    ["showBonus", "Show bonus tags on squares", "The small tag in a square's corner, like “New anime”."],
    ["showDoneText", "Show the square's text once it's completed", "Turn this off to show only the picture or green on completed squares."],
    ["showBreakdown", "Show the points breakdown", "The line under your total, like “2 tiles +6 · bonus +6”."],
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
    var inp = document.createElement("input"); inp.type = "text"; inp.id = "set-name"; inp.maxLength = 40; inp.autocomplete = "off"; inp.placeholder = "Used in Discord posts";
    inp.addEventListener("input", function () { set({ name: inp.value.trim() }); });
    f.append(l, inp); form.append(f);

    toggles.forEach(function (t) {
      var w = document.createElement("div"); w.className = "field";
      var lab = document.createElement("label"); lab.className = "check";
      var cb = document.createElement("input"); cb.type = "checkbox"; cb.id = "set-" + t[0];
      cb.addEventListener("change", function () { var p = {}; p[t[0]] = cb.checked; set(p); });
      var sp = document.createElement("span"); sp.textContent = t[1];
      lab.append(cb, sp);
      var hint = document.createElement("p"); hint.className = "hint"; hint.textContent = t[2];
      w.append(lab, hint); form.append(w);
    });

    var row = document.createElement("div"); row.className = "row";
    var done = document.createElement("button"); done.type = "button"; done.className = "btn primary"; done.textContent = "Done";
    done.addEventListener("click", function () { dlg.close(); });
    row.append(done); form.append(row);
    dlg.append(form); document.body.append(dlg);
  }
  function open() {
    if (!dlg) build();
    var s = get();
    document.getElementById("set-name").value = s.name;
    toggles.forEach(function (t) { document.getElementById("set-" + t[0]).checked = !!s[t[0]]; });
    dlg.showModal();
  }

  /* carry over the name saved by the first Discord dialog */
  (function migrate() {
    try {
      var d = JSON.parse(localStorage.getItem("bingo.discord.v1") || "{}");
      if (d.user && !get().name) set({ name: d.user });
    } catch (e) {}
  })();

  return { get: get, set: set, open: open };
})();
