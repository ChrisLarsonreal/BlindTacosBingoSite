/* Home page: boards, saved lists, point systems, and the forms to make them. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var dlg = $("dlg");

  function confirmButton(btn, label, onConfirm, wait) {
    btn.addEventListener("click", function () {
      if (btn.dataset.armed) { onConfirm(); return; }
      btn.dataset.armed = 1; btn.textContent = "Confirm"; btn.classList.add("danger");
      setTimeout(function () {
        if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = label; btn.classList.remove("danger"); }
      }, wait || 4000);
    });
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function pointsLine(b, sys) {
    var st = Store.stats(b, sys), d = el("div", "pts");
    d.append(el("span", "pts-num", st.total + " Points"));
    if (typeof b.lastDelta === "number" && b.lastDelta !== 0) {
      d.append(" ", el("span", "delta " + (b.lastDelta > 0 ? "up" : "down"), "(" + Store.fmtDelta(b.lastDelta) + ")"));
    }
    return d;
  }

  /* ----- boards ----- */
  var urls = {};   // photo id -> promise of an object URL, so redrawing doesn't reload pictures
  function showPhoto(square, s) {
    var img = el("img"), p = s.pos || { x: 50, y: 50 };
    img.alt = ""; img.style.objectPosition = p.x + "% " + p.y + "%";
    urls[s.photo] = urls[s.photo] || Store.photos.get(s.photo).then(function (blob) { return blob ? URL.createObjectURL(blob) : null; });
    /* the square stays green until the picture is ready, and stays that way if it can't be read */
    urls[s.photo].then(function (u) {
      if (!u) return;
      img.onload = function () { square.append(img); };
      img.src = u;
    }).catch(function () {});
  }
  function renderBoards() {
    var host = $("boards"); host.textContent = "";
    var list = Store.boards.all().sort(function (a, b) { return b.createdAt - a.createdAt; });
    $("sub").textContent = list.length ? list.length + (list.length === 1 ? " board" : " boards") : "Nothing here yet.";
    if (!list.length) {
      var e = el("div", "empty");
      e.append(el("h2", null, "No boards yet"), el("p", null, "Start a new board, add your list, and it gets shuffled onto a card."));
      host.append(e); return;
    }
    var grid = el("div", "grid"), pics = Settings.get().homePhotos;
    list.forEach(function (b) {
      var c = el("article", "card");
      var a = el("a", "open"); a.href = "board.html?id=" + encodeURIComponent(b.id); a.setAttribute("aria-label", "Open " + b.name);
      var sys = Store.points.get(b.pointsId);
      var h = el("h3", null, b.name);
      if (b.status !== "confirmed") { h.append(" "); h.append(el("span", "tag", "Draft")); }
      var mini = el("div", "mini"), sh = Store.shapeOf(b), mid = Store.centerIndex(b), cm = Store.centerMode(b);
      mini.style.setProperty("--n", b.size);
      if (pics) { mini.classList.add("pics"); mini.dataset.shape = b.shape || "square"; }
      b.cells.forEach(function (cell, i) {
        var s = document.createElement("i"), st = b.state && b.state[i];
        if (Store.effMark(st)) s.className = "on";
        else if (cell === null || (i === mid && cm === "custom")) s.className = "free";
        if (pics && st && st.photo) showPhoto(s, st);
        mini.append(s);
      });
      var m = el("p", "meta", b.size + "×" + b.size + " · " + Store.centerLabel(b) + " · " + sh.label.split(" ")[0].toLowerCase() + " · " + Store.fmtDate(b.createdAt));
      var act = el("div", "card-actions");
      var del = el("button", "btn small", "Delete"); del.type = "button";
      confirmButton(del, "Delete", function () { Store.boards.remove(b.id); renderBoards(); });
      act.append(del);
      c.append(a, h);
      if (sys) c.append(pointsLine(b, sys));
      c.append(mini, m, act); grid.append(c);
    });
    host.append(grid);
  }

  /* ----- saved lists ----- */
  function renderLists() {
    var host = $("lists"); host.textContent = "";
    var l = Store.lists.all().sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    if (!l.length) { host.append(el("p", "meta", "No saved lists yet. Use “Make a new list” to add one.")); return; }
    l.forEach(function (x) {
      var r = el("div", "list-row");
      var t = el("span"); t.append(el("b", null, x.name), " · " + x.items.length + " items");
      var act = el("div", "actions");
      var use = el("button", "btn small", "Use for a new board"); use.type = "button";
      use.addEventListener("click", function () { openForm(x); });
      var edit = el("button", "btn small", "Edit"); edit.type = "button";
      edit.addEventListener("click", function () { openListForm(x); });
      var del = el("button", "btn small", "Delete"); del.type = "button";
      confirmButton(del, "Delete", function () { Store.lists.remove(x.id); renderLists(); });
      act.append(use, edit, del); r.append(t, act); host.append(r);
    });
  }

  /* ----- point systems ----- */
  function describeSys(x) {
    var s = x.tile + " per square · " + x.bingo + " per bingo · " + x.full + " full board";
    if (x.bonuses && x.bonuses.length) s += " · " + x.bonuses.map(function (b) { return b.name + " " + Store.fmtDelta(b.points); }).join(", ");
    if (x.mediaOn === true && x.media && x.media.length) s += " · " + x.media.map(function (m) { return m.name + " " + m.pts + "/" + m.per + " " + m.unit; }).join(", ");
    return s;
  }
  function renderPts() {
    var host = $("pts"); host.textContent = "";
    var l = Store.points.all();
    if (!l.length) { host.append(el("p", "meta", "No point systems yet. Use “New point system” to set one up.")); return; }
    l.forEach(function (x) {
      var r = el("div", "list-row");
      var t = el("span"); t.append(el("b", null, x.name), el("span", "meta-inline", " · " + describeSys(x)));
      var act = el("div", "actions");
      var edit = el("button", "btn small", "Edit"); edit.type = "button";
      edit.addEventListener("click", function () { openPtsForm(x); });
      var del = el("button", "btn small", "Delete"); del.type = "button";
      confirmButton(del, "Delete", function () { Store.points.remove(x.id); renderPts(); renderBoards(); }, 8000);
      var used = Store.boards.all().filter(function (b) { return b.pointsId === x.id; }).map(function (b) { return b.name; });
      var warn = el("p", "warn", used.length ? "Deleting this removes points from: " + used.join(", ") + ". Click Confirm to delete." : "No boards use this. Click Confirm to delete.");
      warn.setAttribute("role", "status"); warn.hidden = true;
      del.addEventListener("click", function () { warn.hidden = false; setTimeout(function () { warn.hidden = true; }, 8000); });
      act.append(edit, del); r.append(t, act, warn); host.append(r);
    });
  }
  var pdlg = $("pts-dlg"), editingPts = null;
  function bonusRow(b) {
    var r = el("div", "bonus-row");
    var n = el("input"); n.type = "text"; n.placeholder = "Name, like New anime"; n.maxLength = 40; n.value = b ? b.name : "";
    n.setAttribute("aria-label", "Bonus name"); n.dataset.id = b ? b.id : Store.uid();
    var p = el("input"); p.type = "number"; p.step = "1"; p.value = b ? b.points : 1; p.setAttribute("aria-label", "Bonus points");
    var x = el("button", "btn small", "Remove"); x.type = "button";
    x.addEventListener("click", function () { r.remove(); });
    r.append(n, p, x); return r;
  }
  function mediaRow(m) {
    var r = el("div", "media-row"); r.dataset.id = m ? m.id : Store.uid();
    function inp(type, val, label, cls) { var i = el("input", cls); i.type = type; i.value = val; i.setAttribute("aria-label", label); return i; }
    var n = inp("text", m ? m.name : "", "Name", "m-name"); n.placeholder = "Anime"; n.maxLength = 30;
    var pts = inp("number", m ? m.pts : 1, "Points", "m-pts"); pts.step = "any"; pts.min = "0";
    var per = inp("number", m ? m.per : 1, "Per how many", "m-per"); per.step = "any"; per.min = "0";
    var unit = inp("text", m ? m.unit : "", "Unit", "m-unit"); unit.placeholder = "episodes"; unit.maxLength = 20;
    var rd = el("select", "m-round"); rd.setAttribute("aria-label", "Rounding");
    [["down", "Round down"], ["up", "Round up"]].forEach(function (o) { var op = el("option", null, o[1]); op.value = o[0]; rd.append(op); });
    rd.value = m && m.round === "up" ? "up" : "down";
    var x = el("button", "btn small", "Remove"); x.type = "button"; x.addEventListener("click", function () { r.remove(); });
    r.append(n, el("span", "meta-inline", "gives"), pts, el("span", "meta-inline", "per"), per, unit, rd, x); return r;
  }
  function openPtsForm(sys) {
    editingPts = sys || null;
    $("pts-title").textContent = sys ? "Edit point system" : "New point system";
    $("p-name").value = sys ? sys.name : "";
    $("p-tile").value = sys ? sys.tile : 1; $("p-bingo").value = sys ? sys.bingo : 5; $("p-full").value = sys ? sys.full : 25;
    var rows = $("bonus-rows"); rows.textContent = "";
    (sys ? sys.bonuses : []).forEach(function (b) { rows.append(bonusRow(b)); });
    $("p-media-on").checked = !!(sys && sys.mediaOn === true); $("media-body").hidden = !$("p-media-on").checked;
    var mrows = $("media-rows"); mrows.textContent = "";
    (sys ? sys.media || [] : Store.defaultMedia()).forEach(function (m) { mrows.append(mediaRow(m)); });
    $("p-bonus-sec").open = !!(sys && sys.bonuses && sys.bonuses.length); $("p-media-sec").open = $("p-media-on").checked;
    pdlg.showModal(); $("p-name").focus();
  }
  $("new-pts-btn").addEventListener("click", function () { openPtsForm(null); });
  $("settings-btn").addEventListener("click", function () { Settings.open(); });
  $("add-bonus").addEventListener("click", function () { var r = bonusRow(null); $("bonus-rows").append(r); r.querySelector("input").focus(); });
  $("p-media-on").addEventListener("change", function () { $("media-body").hidden = !this.checked; });
  $("add-media").addEventListener("click", function () { var r = mediaRow(null); $("media-rows").append(r); r.querySelector("input").focus(); });
  $("p-cancel").addEventListener("click", function () { pdlg.close(); });
  $("pts-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var bonuses = [];
    document.querySelectorAll("#bonus-rows .bonus-row").forEach(function (r) {
      var inputs = r.querySelectorAll("input"), name = inputs[0].value.trim();
      if (name) bonuses.push({ id: inputs[0].dataset.id, name: name, points: +inputs[1].value || 0 });
    });
    var media = [];
    document.querySelectorAll("#media-rows .media-row").forEach(function (r) {
      var name = r.querySelector(".m-name").value.trim(); if (!name) return;
      media.push({ id: r.dataset.id, name: name, unit: r.querySelector(".m-unit").value.trim() || "units",
        pts: +r.querySelector(".m-pts").value || 0, per: +r.querySelector(".m-per").value || 1, round: r.querySelector(".m-round").value });
    });
    Store.points.save({
      id: editingPts ? editingPts.id : Store.uid(), name: $("p-name").value.trim() || "Points",
      tile: +$("p-tile").value || 0, bingo: +$("p-bingo").value || 0, full: +$("p-full").value || 0, bonuses: bonuses, media: media, mediaOn: $("p-media-on").checked
    });
    pdlg.close(); renderPts(); renderBoards();
  });

  /* ----- new board form ----- */
  function curSize() { return +document.querySelector("input[name=size]:checked").value; }
  function curCenter() { return document.querySelector("input[name=center]:checked").value; }
  function fillPicker() {
    var l = Store.lists.all(), sel = $("f-saved");
    $("pick-wrap").hidden = !l.length;
    sel.textContent = "";
    var o = el("option", null, "None, I'll type my own"); o.value = ""; sel.append(o);
    l.forEach(function (x) { var op = el("option", null, x.name + " (" + x.items.length + ")"); op.value = x.id; sel.append(op); });
    var ps = Store.points.all(), pSel = $("f-points");
    $("pts-wrap").hidden = !ps.length;
    pSel.textContent = "";
    var n = el("option", null, "No points"); n.value = ""; pSel.append(n);
    ps.forEach(function (x) { var op = el("option", null, x.name); op.value = x.id; pSel.append(op); });
    if (ps.length) pSel.value = ps[0].id;
  }
  function fillHook(chosen) {
    var sel = $("f-hook"), list = Settings.fillHookSelect(sel, chosen, "Pick later");
    if (!chosen && list.length === 1) sel.value = list[0].id;
  }
  $("f-hook-add").addEventListener("click", function () { Settings.open("discord"); });
  window.addEventListener("bingo-hooks", function () { if (dlg.open) fillHook($("f-hook").value); });
  function refresh() {
    var size = curSize(), odd = size % 2 === 1, mode = odd ? curCenter() : "none";
    document.querySelectorAll("input[name=center]").forEach(function (r) { r.disabled = !odd; });
    $("free-hint").textContent = !odd ? "Even-sized boards have no center square."
      : mode === "custom" && !$("f-center").value.trim() ? "Type what goes in the middle square." : "";
    $("f-center").hidden = !(odd && mode === "custom");
    var need = Store.needed(size, mode), have = Store.cleanItems($("f-items").value).length, c = $("count");
    c.className = "count " + (have >= need ? "ok" : "bad");
    c.textContent = have + " of " + need + " items" + (have >= need ? "." : ", add " + (need - have) + " more.");
    var customOk = !(odd && mode === "custom") || $("f-center").value.trim();
    $("create").disabled = have < need || !customOk;
    $("f-listname").hidden = !$("f-save").checked;
    $("limit-row").hidden = $("limit-hint").hidden = !$("f-limit").checked;
  }
  $("f-limit").addEventListener("change", function () { refresh(); if (this.checked) $("f-shuffles").focus(); });
  function openForm(list) {
    fillPicker();
    $("f-items").value = list ? list.items.join("\n") : "";
    $("f-name").value = list ? list.name : "";
    if (list) $("f-saved").value = list.id;
    $("f-save").checked = false; $("f-listname").value = ""; $("f-limit").checked = false; $("f-shuffles").value = 3;
    fillHook(""); refresh(); dlg.showModal(); $("f-name").focus();
  }
  $("new-btn").addEventListener("click", function () { openForm(null); });
  $("cancel").addEventListener("click", function () { dlg.close(); });
  $("sizes").addEventListener("change", refresh);
  $("centers").addEventListener("change", function () { refresh(); if (curCenter() === "custom") $("f-center").focus(); });
  $("f-center").addEventListener("input", refresh);
  $("f-items").addEventListener("input", refresh);
  $("f-save").addEventListener("change", function () {
    refresh();
    if ($("f-save").checked) { if (!$("f-listname").value) $("f-listname").value = $("f-name").value.trim(); $("f-listname").focus(); }
  });
  $("f-saved").addEventListener("change", function () {
    var l = Store.lists.get($("f-saved").value);
    if (l) { $("f-items").value = l.items.join("\n"); refresh(); }
  });
  $("form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var size = curSize(), mode = size % 2 === 1 ? curCenter() : "none", items = Store.cleanItems($("f-items").value);
    if (items.length < Store.needed(size, mode)) return;
    var ctext = $("f-center").value.trim();
    if (mode === "custom" && !ctext) return;
    var name = $("f-name").value.trim() || "Untitled board";
    if ($("f-save").checked) {
      /* same name as the list picked above updates that list; any other taken name gets a number */
      var ln = $("f-listname").value.trim() || name, from = Store.lists.get($("f-saved").value);
      Store.lists.save(from && from.name.toLowerCase() === ln.toLowerCase() ? ln : Store.lists.freeName(ln), items);
    }
    var b = {
      id: Store.uid(), name: name, size: size, center: mode, centerText: ctext, free: mode === "free", items: items, listId: $("f-saved").value,
      shape: document.querySelector("input[name=shape]:checked").value, pointsId: $("f-points").value || "", hookId: $("f-hook").value,
      cells: Store.buildCells(items, size, mode, ctext), status: "draft", state: {}, createdAt: Date.now()
    };
    if ($("f-limit").checked) { b.shuffleLimit = Math.max(1, Math.min(50, Math.floor(+$("f-shuffles").value) || 3)); b.layouts = [b.cells.slice()]; b.layoutIdx = 0; }
    Store.boards.save(b);
    location.href = "board.html?id=" + encodeURIComponent(b.id);
  });

  /* ----- make / edit a list ----- */
  var ldlg = $("list-dlg"), editingList = null;
  function refreshList() {
    var have = Store.cleanItems($("l-items").value).length, c = $("l-count");
    c.className = "count " + (have ? "ok" : "bad");
    c.textContent = have + (have === 1 ? " item" : " items");
    $("l-save").disabled = !have;
  }
  function openListForm(list) {
    editingList = list || null;
    $("list-title").textContent = list ? "Edit list" : "New list";
    $("l-note").hidden = !list;
    $("l-name").value = list ? list.name : "";
    $("l-items").value = list ? list.items.join("\n") : "";
    refreshList(); ldlg.showModal(); $("l-name").focus();
  }
  $("new-list-btn").addEventListener("click", function () { openListForm(null); });
  $("l-cancel").addEventListener("click", function () { ldlg.close(); });
  $("l-items").addEventListener("input", refreshList);
  $("list-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var items = Store.cleanItems($("l-items").value);
    if (!items.length) return;
    var name = $("l-name").value.trim() || "Untitled list";
    if (editingList) Store.lists.update(editingList.id, name, items); else Store.lists.save(Store.lists.freeName(name), items);
    ldlg.close(); renderLists();
  });

  function renderAll() { renderBoards(); renderLists(); renderPts(); }
  /* the browser's Back button can bring back an old copy of the page, so load it fresh */
  window.addEventListener("pageshow", function (e) { if (e.persisted) location.reload(); });
  /* something changed in another tab */
  window.addEventListener("storage", renderAll);
  window.addEventListener("bingo-settings", renderBoards);
  renderAll(); refresh();
})();
