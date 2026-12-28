/* Board page: draft (reshuffle, confirm) and confirmed (photos, done marks, bonuses, points, bingo, shapes, save as image). */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var id = new URLSearchParams(location.search).get("id");
  var board = id && Store.boards.get(id);
  var urls = {};      // photo id -> object URL
  var openIdx = null; // square open in the dialog

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function st(i) { return (board.state[i] = board.state[i] || {}); }
  function save() { Store.boards.save(board); }
  /* a free space is always "done", but it only counts as completed by the player once it has a photo */
  function completed(i) { return isFree(i) ? !!st(i).photo : Store.isDone(board, i); }
  /* which part of a photo shows when it doesn't fit its square, in % (50, 50 is the middle) */
  function posOf(s) { return s && s.pos || { x: 50, y: 50 }; }
  function posCss(s) { var p = posOf(s); return p.x + "% " + p.y + "%"; }
  function sys() { return Store.points.get(board.pointsId); }
  function isFree(i) { return board.cells[i] === null; }
  function isCustomCenter(i) { return Store.centerMode(board) === "custom" && i === Store.centerIndex(board); }

  /* run a change, remember how many points it added or took away, save and redraw */
  var dialogBase = null; // total when the open square's dialog started, so a square's tile, bonus, bingo and full-board points add up as one change
  function commit(change) {
    var before = Store.stats(board, sys()).total, ci = openIdx, wasDone = ci !== null && completed(ci);
    change();
    if (ci !== null) {
      var nowDone = completed(ci), cs = st(ci);
      if (!wasDone && nowDone) cs.doneAt = Date.now(); else if (wasDone && !nowDone) delete cs.doneAt;
    }
    var after = Store.stats(board, sys()).total, base = dialogBase !== null ? dialogBase : before;
    if (after !== before) delete board.sbCopied;
    if (dialogBase !== null || after !== before) board.lastDelta = Math.round((after - base) * 100) / 100;
    if (openIdx !== null && dialogBase !== null) board.lastSquare = openIdx;
    save(); render();
  }

  if (!board) {
    $("title").textContent = "Board not found";
    $("meta").textContent = "It may have been deleted, or it was made in a different browser.";
    return;
  }
  board.state = board.state || {};
  document.title = board.name + " · BlindTaco's Bingo Site";

  function photoUrl(pid) {
    if (urls[pid]) return Promise.resolve(urls[pid]);
    return Store.photos.get(pid).then(function (blob) {
      if (!blob) return null;
      return (urls[pid] = URL.createObjectURL(blob));
    });
  }

  /* ----- render ----- */
  function render() {
    var confirmed = board.status === "confirmed", sh = Store.shapeOf(board), ps = sys();
    $("title").textContent = board.name;
    $("meta").textContent = board.size + "×" + board.size + " · " + Store.centerLabel(board) + (confirmed ? "" : " · Draft");
    var S = Settings.get();
    $("page").classList.toggle("board-confirmed", confirmed);
    $("page").classList.toggle("hide-bonus", !S.showBonus);
    $("page").classList.toggle("hide-done-text", !S.showDoneText);
    $("board-wrap").style.setProperty("--ar", sh.ar);

    /* header controls */
    var act = $("actions"); act.textContent = "";
    var mainb = el("div", "act-group"); act.append(mainb);
    if (!confirmed) {
      var lim = typeof board.shuffleLimit === "number" ? board.shuffleLimit : null;
      if (!board.layouts) { board.layouts = [board.cells.slice()]; board.layoutIdx = 0; }
      var used = lim !== null ? board.layouts.length - 1 : 0, left = lim !== null ? Math.max(0, lim - used) : null;
      var rs = el("button", "btn", lim === null ? "Reshuffle" : "Reshuffle (" + left + " left)"); rs.type = "button";
      if (left === 0) { rs.disabled = true; rs.title = "You've used all your reshuffles"; }
      rs.addEventListener("click", function () {
        if (left === 0) return;
        board.cells = Store.buildCells(shufflePool(), board.size, Store.centerMode(board), board.centerText);
        board.layouts.push(board.cells.slice());
        if (lim === null && board.layouts.length > 50) board.layouts.shift();   // no limit: keep the last 50
        board.layoutIdx = board.layouts.length - 1;
        save(); render();
      });
      if (board.layouts.length > 1) {
        var nav = el("div", "act-group shuffle-nav");
        function go(d) { board.layoutIdx = board.layoutIdx + d; board.cells = board.layouts[board.layoutIdx].slice(); save(); render(); }
        var pv = el("button", "btn small", "‹ Previous"); pv.type = "button"; pv.disabled = board.layoutIdx <= 0; pv.addEventListener("click", function () { go(-1); });
        var nx = el("button", "btn small", "Next ›"); nx.type = "button"; nx.disabled = board.layoutIdx >= board.layouts.length - 1; nx.addEventListener("click", function () { go(1); });
        nav.append(pv, el("span", "shuffle-count", "Layout " + (board.layoutIdx + 1) + " of " + board.layouts.length), nx);
        mainb.append(nav);
      }
      var cf = el("button", "btn primary", "Confirm board"); cf.type = "button";
      cf.addEventListener("click", function () {
        if (!cf.dataset.armed) {
          cf.dataset.armed = 1; cf.textContent = "Sure? This locks the board";
          setTimeout(function () { delete cf.dataset.armed; cf.textContent = "Confirm board"; }, 4000);
          return;
        }
        board.status = "confirmed"; delete board.layouts; delete board.layoutIdx; save(); render();
      });
      mainb.append(rs, cf);
    } else {
      var dc = el("button", "btn primary", "Post to Discord"); dc.type = "button";
      dc.addEventListener("click", openDiscord);
      mainb.append(dc);
      var pts = lastPts();
      var done = !!(pts && board.sbCopied);
      var add = el("button", "btn", (done ? "Copied \u2713" : "Copy /add") + (pts ? " (" + Store.fmtDelta(pts) + ")" : "")); add.type = "button"; add.id = "sb-add-btn";
      add.title = done ? "You already copied these points. Press to copy again." : "Copy the Scoreboarder command for your last points";
      add.addEventListener("click", function () {
        if (board.sbName && board.sbUser && lastPts()) copyText(addCmd(lastPts()), add); else openBoardSettings("sb");
      });
      var show = el("button", "btn", "Copy /show"); show.type = "button"; show.id = "sb-show-btn";
      show.addEventListener("click", function () { if (board.sbName) copyText(showCmd(), show); else openBoardSettings("sb"); });
      mainb.append(add, show);
    }
    var ico = el("div", "act-group icons"); act.append(ico);
    var GEAR = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
    var bs = el("button", "icon-btn", "Board settings"); bs.type = "button"; bs.id = "bs-btn";
    bs.addEventListener("click", function () { openBoardSettings(); });
    var setb = el("button", "icon-btn"); setb.type = "button"; setb.innerHTML = GEAR;
    setb.title = "Site settings"; setb.setAttribute("aria-label", "Site settings");
    setb.addEventListener("click", function () { Settings.open(); });
    ico.append(bs, setb);
    fillBoardSettings();

    /* points bar and banner */
    var stats = Store.stats(board, ps), won = confirmed ? stats.lines : [], winSet = {};
    won.forEach(function (l) { l.forEach(function (i) { winSet[i] = 1; }); });
    var pb = $("pointsbar"); pb.hidden = !ps; pb.textContent = "";
    if (ps) {
      var big = el("span", "pts-big", stats.total + " Points");
      pb.append(big);
      if (typeof board.lastDelta === "number" && board.lastDelta !== 0)
        pb.append(" ", el("span", "delta " + (board.lastDelta > 0 ? "up" : "down"), "(" + Store.fmtDelta(board.lastDelta) + ")"));
      var parts = [stats.done + (stats.done === 1 ? " square +" : " squares +") + stats.tile];
      if (stats.media) parts.push("watched +" + stats.media);
      if (stats.bonus) parts.push("bonus +" + stats.bonus);
      if (stats.lines.length) parts.push(stats.lines.length + (stats.lines.length === 1 ? " bingo +" : " bingos +") + stats.bingoPts);
      if (stats.full) parts.push("full board +" + stats.fullPts);
      if (S.showBreakdown) pb.append(el("span", "pts-break", parts.join(" · ")));
    }
    var ban = $("banner"); ban.hidden = false; ban.className = "banner";
    if (!confirmed) ban.textContent = "Draft: reshuffle, or tap a square to swap it. Confirm when you’re happy.";
    else if (won.length) { ban.classList.add("win"); ban.textContent = won.length === 1 ? "BINGO!" : "BINGO × " + won.length; }
    else {
      var m = 0, total = 0;
      board.cells.forEach(function (t, k) { if (t !== null) { total++; if (Store.isDone(board, k)) m++; } });
      ban.textContent = m + " of " + total + " squares done. Tap a square to add a photo or mark it. A photo counts as done.";
    }

    /* grid */
    var g = $("grid"); g.textContent = "";
    g.style.setProperty("--n", board.size); g.dataset.shape = board.shape || "square";
    var inner = el("div", "gridin"); g.append(inner);
    board.cells.forEach(function (text, i) {
      var s = st(i), b = el("button", "cell"); b.type = "button";
      var free = text === null, label = free ? "FREE" : text;
      if (free || isCustomCenter(i)) b.classList.add("center");
      if (free) b.classList.add("free");
      b.setAttribute("aria-label", label + (Store.isDone(board, i) ? ", done" : ""));
      if (s.photo) {
        b.classList.add("has-photo");
        var im = document.createElement("img"); im.alt = ""; im.style.objectPosition = posCss(s); b.append(im);
        photoUrl(s.photo).then(function (u) { if (u) im.src = u; });
        var capEl = el("span", "cap", label); capEl.style.setProperty("--f", Store.capSize(label)); b.append(capEl);
        b.title = label;
      } else b.append(el("span", "txt", label));
      if (Store.isGreen(s)) b.classList.add("green");
      if (!free && Store.isDone(board, i)) b.classList.add("is-done");
      var badge = el("span", "badge", "✓"); badge.setAttribute("aria-hidden", "true"); b.append(badge);
      var ct = Store.chipText(ps, s);
      if (ct) b.append(el("span", "chip", ct));
      if (confirmed || swappable(i)) { b.addEventListener("click", function () { openCell(i); }); if (!confirmed) b.classList.add("tappable"); }
      else b.disabled = true;
      inner.append(b);
    });
    fitText();
  }
  /* ----- board settings dialog ----- */
  var bdlg = $("bs-dlg");
  function fillBoardSettings() {
    var confirmed = board.status === "confirmed", sel = $("shape-sel");
    sel.textContent = "";
    Object.keys(Store.shapes).forEach(function (k) { var o = el("option", null, Store.shapes[k].label); o.value = k; sel.append(o); });
    sel.value = board.shape || "square";
    var all = Store.points.all(), psel = $("pts-sel");
    $("pts-field").hidden = !all.length;
    psel.textContent = "";
    var none = el("option", null, "None"); none.value = ""; psel.append(none);
    all.forEach(function (x) { var o = el("option", null, x.name); o.value = x.id; psel.append(o); });
    psel.value = Store.points.get(board.pointsId) ? board.pointsId : "";
    fillBoardHook();
    var lists = Store.lists.all(), lsel = $("list-sel");
    $("list-field").hidden = confirmed || !lists.length;
    lsel.textContent = "";
    var pickOne = el("option", null, "Pick a list"); pickOne.value = ""; lsel.append(pickOne);
    lists.forEach(function (x) { var o = el("option", null, x.name + (x.id === board.listId ? " (used for this board)" : "")); o.value = x.id; lsel.append(o); });
    $("sb-section").hidden = $("img-field").hidden = !confirmed;
  }
  /* which webhook this board posts to */
  function fillBoardHook() {
    var sel = $("hook-sel");
    var list = Settings.fillHookSelect(sel, board.hookId, "Not set");
    var add = el("option", null, list.length ? "Add or edit\u2026" : "Add a webhook\u2026"); add.value = "+"; sel.append(add);
  }
  function disarm() { var d = $("bs-delete"); delete d.dataset.armed; d.textContent = "Delete board"; }
  /* focus "sb" jumps to the first Scoreboarder box that still needs something */
  function openBoardSettings(focus) {
    fillBoardSettings(); disarm();
    $("bs-name").value = board.name; $("list-msg").textContent = "Items you add show up in swaps and reshuffles.";
    $("sb-name").value = board.sbName || ""; $("sb-user").value = board.sbUser || "";
    $("sb-pts").value = lastPts() || "";
    sbMsg(""); sbPreview(); bdlg.showModal();
    if (focus === "sb") (board.sbName ? board.sbUser ? $("sb-pts") : $("sb-user") : $("sb-name")).focus();
  }
  $("bs-name").addEventListener("input", function () {
    var name = this.value.trim(); if (!name) return;   // an empty box keeps the old name
    board.name = name; document.title = name + " · BlindTaco's Bingo Site"; save(); render();
  });
  $("list-sel").addEventListener("change", function () {
    var list = Store.lists.get(this.value); if (!list) return;
    var have = {};
    (board.items || []).forEach(function (t) { have[low(t)] = 1; });
    var fresh = list.items.filter(function (t) { return !have[low(t)]; });
    board.items = (board.items || []).concat(fresh); board.listId = list.id; save(); render();
    $("list-msg").textContent = fresh.length ? "Added " + fresh.length + (fresh.length === 1 ? " new item." : " new items.") : "Nothing new in that list.";
  });
  $("shape-sel").addEventListener("change", function () { board.shape = this.value; save(); render(); });
  $("pts-sel").addEventListener("change", function () {
    board.pointsId = this.value; board.lastDelta = 0; delete board.sbCopied; save(); render(); $("sb-pts").value = ""; sbPreview();
  });
  $("hook-sel").addEventListener("change", function () {
    if (this.value === "+") { fillBoardHook(); Settings.open("discord"); return; }
    board.hookId = this.value; save();
  });
  window.addEventListener("bingo-hooks", fillBoardHook);
  $("img-btn").addEventListener("click", function () { saveImage(); });
  $("bs-delete").addEventListener("click", function () {
    if (this.dataset.armed) { Store.boards.remove(board.id); location.href = "index.html"; return; }
    this.dataset.armed = 1; this.textContent = "Click again to delete";
    setTimeout(disarm, 4000);
  });
  $("bs-done").addEventListener("click", function () { bdlg.close(); });

  /* long names get smaller type until the whole name fits in its square */
  function fitText() {
    document.querySelectorAll("#grid .txt").forEach(function (t) {
      t.style.fontSize = "";
      var f = parseFloat(getComputedStyle(t).fontSize);
      while (f > 5 && (t.scrollWidth > t.clientWidth || t.scrollHeight > t.clientHeight)) { f -= 0.5; t.style.fontSize = f + "px"; }
    });
  }
  window.addEventListener("resize", fitText);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitText);

  /* ----- swap one square for another item from the board's list ----- */
  var swapped = null;   // the last swap made while the dialog is open, so it can be undone
  function low(t) { return String(t).toLowerCase(); }
  /* drafts only, and not the free space or the custom middle square */
  function swappable(i) { return board.status !== "confirmed" && !isFree(i) && !isCustomCenter(i); }
  /* items that aren't on the board and weren't swapped off it */
  function spares() {
    var used = {};
    board.cells.concat(board.dropped || []).forEach(function (t) { if (t !== null) used[low(t)] = 1; });
    return (board.items || []).filter(function (t) { return !used[low(t)]; });
  }
  /* a full reshuffle leaves swapped-off items out too, unless there wouldn't be enough left */
  function shufflePool() {
    var out = {};
    (board.dropped || []).forEach(function (t) { out[low(t)] = 1; });
    var pool = (board.items || []).filter(function (t) { return !out[low(t)]; });
    return pool.length >= Store.needed(board.size, Store.centerMode(board)) ? pool : board.items;
  }
  function putText(i, text) {
    board.cells[i] = text;
    if (board.layouts) board.layouts[board.layoutIdx] = board.cells.slice();   // flipping between layouts keeps the swap
    $("cell-title").textContent = text;
  }
  function swapTo(text) {
    var i = openIdx, old = board.cells[i];
    swapped = { i: i, text: old, state: board.state[i], dropped: (board.dropped || []).slice() };
    board.dropped = swapped.dropped.filter(function (t) { return low(t) !== low(text); }).concat(old);
    delete board.state[i];
    if (board.lastSquare === i) delete board.lastSquare;
    putText(i, text); save(); render(); syncDialog();
  }
  function syncSwap() {
    var can = swappable(openIdx), left = can ? spares() : [];
    $("swap-wrap").hidden = !can;
    if (!can) return;
    $("swap-btn").hidden = !left.length;
    $("swap-own").hidden = !!left.length;
    $("swap-hint").textContent = left.length
      ? "Picks at random from your list. " + left.length + (left.length === 1 ? " item" : " items") + " left to pick from."
      : "Every item on your list is used up, so type a replacement.";
    $("swap-undo").hidden = !swapped;
    if (swapped) $("swap-undo").textContent = "Put back \u201c" + swapped.text + "\u201d";
  }
  $("swap-btn").addEventListener("click", function () {
    var left = spares();
    if (left.length) swapTo(left[Math.floor(Math.random() * left.length)]);
  });
  function useOwn() {
    var t = $("swap-text").value.trim(); if (!t) return;
    if (board.cells.some(function (c) { return c !== null && low(c) === low(t); })) { $("swap-hint").textContent = "That's already on the board."; return; }
    if (!(board.items || []).some(function (c) { return low(c) === low(t); })) board.items = (board.items || []).concat(t);
    $("swap-text").value = ""; swapTo(t);
  }
  $("swap-use").addEventListener("click", useOwn);
  $("swap-text").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); useOwn(); } });
  $("swap-undo").addEventListener("click", function () {
    if (!swapped || swapped.i !== openIdx) return;
    board.dropped = swapped.dropped;
    if (swapped.state) board.state[swapped.i] = swapped.state; else delete board.state[swapped.i];
    putText(swapped.i, swapped.text); swapped = null; save(); render(); syncDialog();
  });

  /* ----- square dialog ----- */
  var dlg = $("cell-dlg");
  function openCell(i) {
    openIdx = i; dialogBase = Store.stats(board, sys()).total; swapped = null; $("swap-text").value = "";
    $("cell-title").textContent = isFree(i) ? "Free space" : board.cells[i];
    $("photo-err").hidden = true; disarmPhoto();
    syncDialog(); dlg.showModal();
  }
  function syncDialog() {
    var s = st(openIdx), pv = $("preview"), free = isFree(openIdx), ps = sys();
    $("drop-over").textContent = s.photo ? "Drop to replace photo" : "Drop photo here";
    $("photo-label").textContent = s.photo ? "Replace photo" : "Add photo";
    $("photo-rm").hidden = !s.photo;
    var sh = Store.shapeOf(board), cr = $("crop");
    cr.hidden = !s.photo; cr.style.setProperty("--ar", sh.ar); cr.style.setProperty("--cw", Math.round(300 / sh.h) + "px");
    pv.style.objectPosition = posCss(s);
    if (!s.photo || pv.src !== urls[s.photo]) pv.removeAttribute("src");   // never show another square's photo
    if (s.photo) photoUrl(s.photo).then(function (u) { if (u && st(openIdx) === s) pv.src = u; syncCrop(); });
    syncCrop();
    $("done-wrap").hidden = free || !!s.photo;   // photo squares are done on their own, so no checkbox
    $("m-done").checked = Store.isGreen(s);
    syncMedia();
    var bw = $("bonus-wrap"), hasBonus = (!free || !!s.photo) && ps && ps.bonuses && ps.bonuses.length;
    bw.hidden = !hasBonus;
    if (hasBonus) {
      var seg = $("bonus-seg"); seg.textContent = "";
      var opts = [{ id: "", name: "No bonus" }].concat(ps.bonuses.map(function (x) { return { id: x.id, name: x.name + " " + Store.fmtDelta(x.points) }; }));
      opts.forEach(function (o, k) {
        var r = document.createElement("input"); r.type = "radio"; r.name = "bonus"; r.id = "bn" + k; r.value = o.id;
        r.checked = (s.bonus || "") === o.id;
        r.addEventListener("change", function () {
          var i = openIdx; commit(function () { st(i).bonus = o.id || null; });
        });
        var l = el("label", null, o.name); l.setAttribute("for", r.id);
        seg.append(r, l);
      });
    }
    /* a draft square can only be swapped */
    if (board.status !== "confirmed") $("drop").hidden = $("done-wrap").hidden = bw.hidden = $("media-wrap").hidden = true;
    else $("drop").hidden = false;
    syncSwap();
  }
  function syncMedia() {
    var s = st(openIdx), ps = sys(), free = isFree(openIdx), has = (!free || !!s.photo) && ps && ps.mediaOn === true && ps.media && ps.media.length;
    $("media-wrap").hidden = !has;
    if (!has) return;
    var seg = $("media-seg"); seg.textContent = "";
    [{ id: "", name: "None" }].concat(ps.media).forEach(function (m, k) {
      var r = document.createElement("input"); r.type = "radio"; r.name = "media"; r.id = "md" + k; r.value = m.id;
      r.checked = (s.kind || "") === m.id;
      r.addEventListener("change", function () {
        var i = openIdx; commit(function () { st(i).kind = m.id || null; }); showAmt();
        if (m.id) $("m-amt").focus();
      });
      var l = el("label", null, m.name); l.setAttribute("for", r.id); seg.append(r, l);
    });
    $("m-amt").value = s.amount || "";
    showAmt();
  }
  function showAmt() {
    var s = st(openIdx), ps = sys(), mo = ps && ps.mediaOn === true && (ps.media || []).filter(function (x) { return x.id === s.kind; })[0];
    $("amt-row").hidden = !mo;
    if (!mo) return;
    $("amt-unit").textContent = mo.unit;
    var n = +s.amount || 0, p = Store.mediaPts(mo, n);
    $("amt-pts").textContent = n > 0 ? "= +" + p + (p === 1 ? " point" : " points") + (Store.isDone(board, openIdx) ? "" : " (counts once the square is done)") : "";
  }
  $("m-amt").addEventListener("input", function () {
    var i = openIdx, v = Math.max(0, +this.value || 0);
    commit(function () { st(i).amount = v || null; }); showAmt();
  });
  $("m-done").addEventListener("change", function () {
    var i = openIdx, on = this.checked; commit(function () { st(i).mark = on ? "green" : null; }); showAmt();
  });
  $("photo-in").addEventListener("change", function () {
    var f = this.files[0]; this.value = "";
    if (f) addPhoto(f);
  });
  /* ----- move a photo inside its square ----- */
  /* how many px of the photo are hidden each way in the dialog's frame */
  function hiddenPx() {
    var pv = $("preview"), w = pv.clientWidth, h = pv.clientHeight;
    if (!pv.naturalWidth || !w) return { x: 0, y: 0 };
    var k = Math.max(w / pv.naturalWidth, h / pv.naturalHeight);
    return { x: pv.naturalWidth * k - w, y: pv.naturalHeight * k - h };
  }
  function syncCrop() {
    var o = hiddenPx(), can = !$("crop").hidden && (o.x > 1 || o.y > 1);
    $("crop").classList.toggle("can-move", can); $("crop-tip").hidden = !can;
  }
  /* dx, dy: how far the photo moved, in px */
  function movePhoto(from, dx, dy) {
    var o = hiddenPx(), s = st(openIdx);
    function one(v, d, room) { return room > 1 ? Math.round(Math.max(0, Math.min(100, v - d / room * 100)) * 10) / 10 : v; }
    s.pos = { x: one(from.x, dx, o.x), y: one(from.y, dy, o.y) };
    $("preview").style.objectPosition = posCss(s);
  }
  var grab = null;
  $("preview").addEventListener("load", syncCrop);
  $("crop").addEventListener("pointerdown", function (e) {
    if (e.button || grab || !this.classList.contains("can-move")) return;
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY, from: posOf(st(openIdx)) };
    this.setPointerCapture(e.pointerId); this.classList.add("moving");
  });
  $("crop").addEventListener("pointermove", function (e) {
    if (grab && e.pointerId === grab.id) movePhoto(grab.from, e.clientX - grab.x, e.clientY - grab.y);
  });
  $("crop").addEventListener("lostpointercapture", function () {
    if (!grab) return;
    grab = null; this.classList.remove("moving"); save(); render();
  });
  $("crop").addEventListener("keydown", function (e) {
    var d = { ArrowUp: [0, -10], ArrowDown: [0, 10], ArrowLeft: [-10, 0], ArrowRight: [10, 0] }[e.key];
    if (!d || !this.classList.contains("can-move")) return;
    e.preventDefault(); movePhoto(posOf(st(openIdx)), d[0], d[1]); save(); render();
  });

  function photoMsg(t) { var e = $("photo-err"); e.hidden = !t; e.textContent = t || ""; }
  function addPhoto(f) {
    var i = openIdx;
    photoMsg("");
    return Store.photos.put(f).then(function (pid) {
      var old = st(i).photo;
      commit(function () { st(i).photo = pid; delete st(i).pos; });   // a new photo starts in the middle
      if (old) { Store.photos.remove(old); delete urls[old]; }
      syncDialog();
    }).catch(function () { photoMsg("That image couldn't be read. Try a JPG or PNG."); });
  }

  /* ----- drag and drop a photo from a folder, the desktop or another web page ----- */
  var ownDrag = false, dropTurn = 0, sheet = dlg.querySelector(".sheet");
  function isPhotoDrag(e) {
    var t = e.dataTransfer ? Array.from(e.dataTransfer.types) : [];
    return !ownDrag && (t.indexOf("Files") > -1 || t.indexOf("text/uri-list") > -1);
  }
  function showDrop(on) { $("drop").classList.toggle("over", on); }
  /* address of a picture dragged from a page; the page's HTML has the picture even when it is wrapped in a link */
  function draggedUrl(dt) {
    var im = new DOMParser().parseFromString(dt.getData("text/html") || "", "text/html").querySelector("img");
    var link = (dt.getData("text/uri-list") || "").split(/\r?\n/).filter(function (l) { return l && l[0] !== "#"; })[0];
    return [im && im.getAttribute("src"), link].filter(function (u) { return u && /^(https?:|data:image\/)/i.test(u); })[0] || null;
  }
  function addFromUrl(u) {
    var turn = ++dropTurn, ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 15000);
    photoMsg("Getting the photo…");
    fetch(u, { signal: ctl.signal, referrerPolicy: "no-referrer", credentials: "omit" }).then(function (r) {
      if (!r.ok) throw new Error("http");
      return r.blob();
    }).then(function (b) {
      if (b.type && !/^(image\/|application\/octet-stream)/.test(b.type)) throw new Error("not an image");
      if (turn === dropTurn) return addPhoto(b);
    }).catch(function () {
      if (turn === dropTurn) photoMsg("Couldn't grab a picture from that site. Save the image to your computer first, then drag it in from there.");
    }).then(function () { clearTimeout(timer); });
  }
  document.addEventListener("dragstart", function () { ownDrag = true; });
  document.addEventListener("dragend", function () { ownDrag = false; });
  /* a missed drop does nothing, instead of the browser leaving the board to open the picture */
  window.addEventListener("dragover", function (e) {
    if (!isPhotoDrag(e)) return;
    var over = dlg.open && board.status === "confirmed" && sheet.contains(e.target);
    e.preventDefault(); e.dataTransfer.dropEffect = over ? "copy" : "none"; showDrop(over);
  });
  window.addEventListener("dragleave", function (e) { if (!e.relatedTarget) showDrop(false); });
  window.addEventListener("drop", function (e) {
    showDrop(false);
    if (!isPhotoDrag(e)) return;
    e.preventDefault();
    if (!dlg.open || board.status !== "confirmed" || !sheet.contains(e.target)) return;
    var fs = Array.from(e.dataTransfer.files), f = fs.filter(function (x) { return /^image\//.test(x.type); })[0] || fs[0];
    dropTurn++;
    if (f) { addPhoto(f); return; }
    var u = draggedUrl(e.dataTransfer);
    if (u) addFromUrl(u); else photoMsg("That isn't a picture. Try dragging an image.");
  });
  function disarmPhoto() { var b = $("photo-rm"); delete b.dataset.armed; b.textContent = "Remove photo"; }
  $("photo-rm").addEventListener("click", function () {
    var i = openIdx, s = st(i), btn = this; if (!s.photo) return;
    if (!btn.dataset.armed) {
      btn.dataset.armed = 1; btn.textContent = "Click again to remove";
      setTimeout(disarmPhoto, 4000);
      return;
    }
    disarmPhoto();
    Store.photos.remove(s.photo); delete urls[s.photo];
    commit(function () { s.photo = null; delete s.pos; }); syncDialog();
  });
  $("cell-done").addEventListener("click", function () { dlg.close(); });
  dlg.addEventListener("close", function () { dialogBase = null; dropTurn++; showDrop(false); });

  /* ----- save as image ----- */
  function wrapLines(ctx, text, maxW) {
    var words = text.split(/\s+/), lines = [], cur = "";
    words.forEach(function (w) {
      var t = cur ? cur + " " + w : w;
      if (ctx.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; }
    });
    if (cur) lines.push(cur);
    return lines;
  }
  /* Best picture that fits the size limit: a PNG if it fits, then a WebP at the same size (looks the same, much smaller file),
     and only then fewer pixels. Safari can't make WebP and hands back a PNG, which the size check skips over. */
  function encode(cv, type, q) { return new Promise(function (resolve) { cv.toBlob(resolve, type, q); }); }
  function bestUnder(cv, max) {
    return [["image/png"], ["image/webp", 0.95], ["image/webp", 0.9]].reduce(function (p, t) {
      return p.then(function (b) { return b && b.size <= max ? b : encode(cv, t[0], t[1]); });
    }, Promise.resolve(null)).then(function (b) {
      if (b && b.size <= max || cv.width < 500) return b;
      var c = document.createElement("canvas"); c.width = Math.round(cv.width * 0.85); c.height = Math.round(cv.height * 0.85);
      var x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(cv, 0, 0, c.width, c.height);
      return bestUnder(c, max);
    });
  }
  /* "Chris's Bingo" in white with a navy outline across the top of the red box, shrunk if the name is too long to fit */
  function drawTitle(ctx, text, cx, cy, h, maxW) {
    var font = function (px) { return '800 ' + px + 'px "Bricolage Grotesque", "Trebuchet MS", sans-serif'; };
    var size = Math.round(h * 0.68);
    ctx.save();
    function space(px) { if ("letterSpacing" in ctx) ctx.letterSpacing = (px * 0.09).toFixed(1) + "px"; }   // a little air between letters
    ctx.font = font(size); space(size);
    var w = ctx.measureText(text).width;
    if (w > maxW) { size = Math.floor(size * maxW / w); ctx.font = font(size); space(size); }
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.fillStyle = "#fff";
    var m = ctx.measureText(text), y = cy + ((m.actualBoundingBoxAscent || 0) - (m.actualBoundingBoxDescent || 0)) / 2;
    ctx.lineJoin = "round"; ctx.lineWidth = size * 0.16; ctx.strokeStyle = "#10243a";
    ctx.strokeText(text, cx, y); ctx.fillText(text, cx, y);
    ctx.restore();
  }
  /* Draws the board the way the page shows it: cream paper, red frame with a navy outline and shadow,
     white squares (spread to fill the frame), photos with captions, green marks, and bonus tags. */
  function boardBlob(maxBytes) {
    var S = Settings.get(), ps = sys();
    var n = board.size, TW = 240, TH = Math.round(240 * Store.shapeOf(board).h), k = TW / 160;
    var GAP = Math.round(10 * k), PAD = Math.round(14 * k), BORDER = Math.round(4 * k), FR = Math.round(24 * k), CR = Math.round(10 * k);
    var SH = Math.round(8 * k), M = SH;   // just enough margin for the shadow
    var inner = Math.max(n * TW + (n - 1) * GAP, n * TH + (n - 1) * GAP) + PAD * 2;   // square inside the border
    var frame = inner + BORDER * 2, CW = frame + M * 2;
    /* The name goes in a header inside the red box, in place of the top padding. It is kept short because
       Discord fits a picture into a set height, so a taller picture means a smaller board. */
    var TITLE = S.name ? S.name + "\u2019s Bingo" : "Bingo";
    var HEAD = Math.round(frame * 0.095), FH = frame - PAD + HEAD, CH = FH + SH;
    var gx = n > 1 ? Math.max(GAP, (inner - PAD * 2 - n * TW) / (n - 1)) : 0;
    var gy = n > 1 ? Math.max(GAP, (inner - PAD * 2 - n * TH) / (n - 1)) : 0;
    var fx = M, fy = 0, ox = fx + BORDER + PAD, oy = fy + BORDER + HEAD;
    var cv = document.createElement("canvas"); 
    /* laid out at 240px per square, then drawn up to 3.2 times bigger (4096px at most) so it stays sharp when zoomed in */
    var Z = Math.min(3.2, 4096 / Math.max(CW, CH)); cv.width = Math.floor(CW * Z); cv.height = Math.floor(CH * Z);
    var ctx = cv.getContext("2d"); ctx.scale(Z, Z); ctx.imageSmoothingQuality = "high";
    var FONT = '"DM Sans", system-ui, sans-serif';

    /* transparent background: nothing is painted behind the frame */
    /* frame with offset shadow */
    ctx.fillStyle = "#10243a"; ctx.beginPath(); ctx.roundRect(fx + SH, fy + SH, frame, FH, FR); ctx.fill();
    ctx.fillStyle = "#e5383b"; ctx.strokeStyle = "#10243a"; ctx.lineWidth = BORDER;
    ctx.beginPath(); ctx.roundRect(fx + BORDER / 2, fy + BORDER / 2, frame - BORDER, FH - BORDER, FR - BORDER / 2); ctx.fill(); ctx.stroke();

    var jobs = board.cells.map(function (t, i) {
      var st0 = board.state[i] || {};
      if (!st0.photo) return Promise.resolve(null);
      return Store.photos.get(st0.photo).then(function (bl) { return bl ? createImageBitmap(bl) : null; }).catch(function () { return null; });
    });
    var fontReady = document.fonts && document.fonts.load
      ? Promise.all([document.fonts.load('600 20px "DM Sans"'), document.fonts.load('700 20px "DM Sans"'), document.fonts.load('800 20px "Bricolage Grotesque"', TITLE)]).catch(function () {}) : Promise.resolve();
    return Promise.all([Promise.all(jobs), fontReady]).then(function (res) {
      var bmps = res[0];
      drawTitle(ctx, TITLE, CW / 2, fy + BORDER + HEAD / 2, HEAD, frame - PAD * 4);
      board.cells.forEach(function (text, i) {
        var st0 = board.state[i] || {}, green = Store.isGreen(st0), done = Store.isDone(board, i), bmp = bmps[i];
        var free = text === null, label = free ? "FREE" : text, special = free || isCustomCenter(i);
        var x = ox + (i % n) * (TW + gx), y = oy + Math.floor(i / n) * (TH + gy);
        var hideText = !free && done && !S.showDoneText;
        ctx.save();
        ctx.beginPath(); ctx.roundRect(x, y, TW, TH, CR); ctx.clip();
        ctx.fillStyle = special ? "#ffc233" : "#ffffff"; ctx.fillRect(x, y, TW, TH);
        if (bmp) {
          var sc = Math.max(TW / bmp.width, TH / bmp.height), dw = bmp.width * sc, dh = bmp.height * sc;
          var po = posOf(st0);
          ctx.drawImage(bmp, x + (TW - dw) * po.x / 100, y + (TH - dh) * po.y / 100, dw, dh);
        }
        ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
        if (bmp && !hideText) {
          var cf = Math.max(10, Math.round(TW * Store.capSize(label))); ctx.font = "700 " + cf + "px " + FONT;
          var cl = wrapLines(ctx, label, TW - 20), clh = cf * 1.2;
          if (cl.length > 4) {   // same 4-line limit as the browser board
            cl = cl.slice(0, 4); var lastL = cl[3];
            while (lastL.length > 1 && ctx.measureText(lastL + "…").width > TW - 20) lastL = lastL.slice(0, -1);
            cl[3] = lastL.replace(/\s+$/, "") + "…";
          }
          ctx.lineJoin = "round"; ctx.lineWidth = cf * 0.2; ctx.strokeStyle = "#10243a"; ctx.fillStyle = "#fff";
          cl.forEach(function (l, j) {
            var ty = y + TH - 8 * k - (cl.length - 1 - j) * clh - cf * 0.22;
            ctx.strokeText(l, x + TW / 2, ty); ctx.fillText(l, x + TW / 2, ty);
          });
        } else if (!bmp && !hideText) {
          /* long names get smaller type until the whole thing fits in the square */
          var fs = free ? Math.round(TW * 0.16) : Math.round(TW * 0.11), ls, lh, fits;
          do {
            ctx.font = (free ? "800 " : "600 ") + fs + "px " + FONT;
            ls = wrapLines(ctx, label, TW - 20); lh = fs * 1.2;
            fits = ls.length * lh <= TH - 20 && ls.every(function (l) { return ctx.measureText(l).width <= TW - 20; });
          } while (!fits && --fs >= 9);
          ctx.fillStyle = "#10243a";
          var top = y + TH / 2 - (ls.length * lh) / 2 + fs * 0.88;
          ls.forEach(function (l, j) { ctx.fillText(l, x + TW / 2, top + j * lh); });
        }
        if (green) {
          ctx.fillStyle = "rgba(31,170,90,.36)"; ctx.fillRect(x, y, TW, TH);
          ctx.strokeStyle = "#1faa5a"; ctx.lineWidth = 5 * k * 2; ctx.strokeRect(x, y, TW, TH);
        }
        ctx.restore();
        if (green) {
          var br = 13 * k, bx = x + TW - 6 * k - br, by = y + 6 * k + br;
          ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(bx, by, br + 2 * k, 0, 7); ctx.fill();
          ctx.fillStyle = "#1faa5a"; ctx.beginPath(); ctx.arc(bx, by, br, 0, 7); ctx.fill();
          ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.6 * k; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.beginPath();
          ctx.moveTo(bx - br * 0.42, by + br * 0.02); ctx.lineTo(bx - br * 0.1, by + br * 0.36); ctx.lineTo(bx + br * 0.46, by - br * 0.32); ctx.stroke();
        }
        var bo = S.showBonus && Store.chipText(ps, st0);
        if (bo) {
          bo = { name: bo };
          var chf = Math.round(10.9 * k); ctx.font = "700 " + chf + "px " + FONT; ctx.textAlign = "left"; ctx.textBaseline = "middle";
          var maxW = TW * 0.7 - 14 * k, tx = bo.name;
          while (tx.length > 1 && ctx.measureText(tx).width > maxW) tx = tx.slice(0, -1);
          if (tx !== bo.name) tx = tx.replace(/\s+$/, "") + "…";
          var cw = ctx.measureText(tx).width + 14 * k, chh = chf * 1.4, cx = x + 6 * k, cy = y + 6 * k;
          ctx.fillStyle = "#10243a"; ctx.beginPath(); ctx.roundRect(cx, cy, cw, chh, chh / 2); ctx.fill();
          ctx.fillStyle = "#fff"; ctx.fillText(tx, cx + 7 * k, cy + chh / 2 + 1);
        }
      });
      return bestUnder(cv, maxBytes || Infinity);
    });
  }
  function saveImage() {
    boardBlob().then(function (blob) {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = (board.name.replace(/[^\w\- ]+/g, "").trim() || "bingo") + ".png";
      document.body.append(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    });
  }

  /* ----- Scoreboarder: copy the slash commands to paste into Discord ----- */
  function lastPts() { return sys() && typeof board.lastDelta === "number" ? board.lastDelta : 0; }
  function addCmd(pts) { return "/add scoreboard: " + (board.sbName || "") + " user: " + (board.sbUser || "") + " points: " + pts; }
  function showCmd() { return "/show scoreboard: " + (board.sbName || ""); }
  /* copies, and says so on the button; if the browser won't allow it, shows the text to copy by hand */
  function copyText(text, btn) {
    function failed() { if (!bdlg.open) openBoardSettings("sb"); sbMsg("Couldn\u2019t copy automatically. Select this and copy it: " + text); }
    if (!navigator.clipboard) { failed(); return; }
    navigator.clipboard.writeText(text).then(function () {
      var mine = lastPts() && text === addCmd(lastPts());
      if (mine) { board.sbCopied = true; save(); }
      if (bdlg.open) sbMsg("Copied: " + text);
      var was = btn.dataset.label || btn.textContent; btn.dataset.label = was; btn.textContent = "Copied!";
      setTimeout(function () { btn.textContent = was; delete btn.dataset.label; if (mine) render(); }, 1500);
    }, failed);
  }
  function sbMsg(t) { var p = $("sb-msg"); p.hidden = !t; p.textContent = t || ""; }
  function sbPreview() {
    var p = $("sb-pts").value;
    $("sb-pts-hint").textContent = sys() ? "Filled in from your last points change. You can type a different number."
      : "This board has no point system, so type the points here, or pick a point system above.";
    $("sb-add-text").textContent = addCmd(p);
    $("sb-copy-add").disabled = !(board.sbName && board.sbUser && p !== "" && +p !== 0);
  }
  $("sb-name").addEventListener("input", function () { board.sbName = this.value.trim(); save(); sbMsg(""); sbPreview(); });
  $("sb-user").addEventListener("input", function () { board.sbUser = this.value.trim(); save(); sbMsg(""); sbPreview(); });
  $("sb-pts").addEventListener("input", function () { sbMsg(""); sbPreview(); });
  $("sb-copy-add").addEventListener("click", function () { copyText(addCmd($("sb-pts").value), this); });

  /* ----- post to Discord (webhook) ----- */
  var DK = "bingo.discord.v1", ddlg = $("dc-dlg");
  function dcLoad() { try { return JSON.parse(localStorage.getItem(DK) || "{}"); } catch (e) { return {}; } }
  function dcSave(o) { try { localStorage.setItem(DK, JSON.stringify(o)); } catch (e) {} }
  var dcEdited = false;
  function dcDefault() {
    var i = +$("dc-square").value;
    return (Settings.get().name || "Someone") + " completed \"" + (isFree(i) ? "Free space" : board.cells[i]) + "\" on " + board.name + "!";
  }
  function dcText() { return $("dc-msg").value.slice(0, 1900); }
  function dcPreview() { if (!dcEdited) $("dc-msg").value = dcDefault(); }
  function dcStatus(msg, bad) {
    var p = $("dc-status"); p.hidden = !msg; p.textContent = msg || ""; p.style.color = bad ? "var(--danger)" : "";
  }
  function openDiscord() {
    var saved = dcLoad(), sel = $("dc-square"); sel.textContent = "";
    var first = -1;
    board.cells.forEach(function (t, i) {
      if (t === null && !completed(i)) return;
      var o = el("option", null, (completed(i) ? "✓ " : "") + (t === null ? "Free space" : t)); o.value = i; sel.append(o);
      if (first < 0) first = i;
    });
    /* pick the square completed most recently (by time), else the last one changed */
    var latest = -1, latestAt = 0;
    board.cells.forEach(function (t, i) {
      var d = board.state[i] && board.state[i].doneAt;
      if (d && completed(i) && d > latestAt) { latest = i; latestAt = d; }
    });
    if (latest < 0 && typeof board.lastSquare === "number" && completed(board.lastSquare)) latest = board.lastSquare;
    sel.value = latest >= 0 ? latest : first;
    var nm = Settings.get().name;
    $("dc-as").textContent = nm ? "" : "Add your name in Settings so posts say who completed it. For now it will say “Someone”."; $("dc-as").hidden = !!nm;
    $("dc-hook").textContent = "";   // forget what was picked last time
    fillHooks();
    $("dc-img").checked = Settings.get().discordImage;
    dcEdited = false; dcStatus(""); dcPreview(); $("dc-post").disabled = false;
    ddlg.showModal();
    $("dc-msg").focus();
  }
  /* starts on this board's webhook; picking another one here is only for this post */
  function fillHooks() {
    var sel = $("dc-hook"), list = Settings.fillHookSelect(sel, sel.value || board.hookId, "Pick a webhook");
    if (!sel.value && list.length === 1) sel.value = list[0].id;
    sel.hidden = !list.length;
    var mine = list.some(function (h) { return h.id === board.hookId; });
    $("dc-hook-hint").textContent = !list.length ? "No webhooks yet. Add one (a name and its link) to post to Discord."
      : mine ? "" : "The one you pick will be saved for this board.";
    $("dc-hook-hint").hidden = !$("dc-hook-hint").textContent;
    $("dc-setup").hidden = !!list.length;
  }
  $("dc-manage").addEventListener("click", function () { Settings.open("discord"); });
  window.addEventListener("bingo-hooks", function () { if (ddlg.open) fillHooks(); });
  $("dc-msg").addEventListener("input", function () { dcEdited = true; });
  window.addEventListener("bingo-settings", function () { if (ddlg.open) { var nm = Settings.get().name; $("dc-as").textContent = nm ? "" : "Add your name in Settings so posts say who completed it. For now it will say “Someone”."; $("dc-as").hidden = !!nm; dcPreview(); } });
  $("dc-square").addEventListener("change", dcPreview);
  $("dc-hook").addEventListener("change", function () { dcStatus(""); });
  $("dc-cancel").addEventListener("click", function () { ddlg.close(); });
  $("dc-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var hid = $("dc-hook").value, hk = Settings.hooks.all().filter(function (h) { return h.id === hid; })[0], hook = hk ? hk.url : "";
    if (!Settings.hooks.valid(hook)) { dcStatus("Pick a webhook first.", true); return; }
    var content = dcText();
    if (!content.trim() && !$("dc-img").checked) { dcStatus("Write a message or attach the picture.", true); return; }
    $("dc-post").disabled = true; dcStatus("Posting…");
    function picture(mb) {
      return boardBlob(mb * 1024 * 1024).then(function (blob) { return { blob: blob, name: blob.type === "image/webp" ? "bingo.webp" : "bingo.png" }; });
    }
    var work = $("dc-img").checked ? picture(9.5) : Promise.resolve(null);
    function send(img) {
      var fd = new FormData();
      fd.append("payload_json", JSON.stringify({ content: content, allowed_mentions: { parse: [] } }));
      if (img) fd.append("files[0]", img.blob, img.name);
      return fetch(hook + (hook.indexOf("?") < 0 ? "?wait=true" : "&wait=true"), { method: "POST", body: fd });
    }
    work.then(function (img) {
      /* too big for this server: try once more with a smaller file */
      return send(img).then(function (r) { return r.status === 413 && img ? picture(7).then(send) : r; });
    }).then(function (r) {
      if (r.ok) {
        var has = Settings.hooks.all().some(function (h) { return h.id === board.hookId && Settings.hooks.valid(h.url); });
        if (!has) { board.hookId = hid; save(); fillBoardHook(); }
      }
      if (r.ok) { dcStatus("Posted!"); setTimeout(function () { ddlg.close(); }, 900); return; }
      var why = r.status === 404 || r.status === 401 ? "Discord doesn't recognize that webhook. It may have been deleted, so make a new one."
        : r.status === 429 ? "Discord says to slow down. Try again in a few seconds."
        : r.status === 413 ? "The picture is too big for Discord."
        : "Discord refused the post (error " + r.status + ").";
      dcStatus(why, true); $("dc-post").disabled = false;
    }).catch(function () {
      dcStatus("Couldn't reach Discord. Check your connection and that the webhook link is right.", true); $("dc-post").disabled = false;
    });
  });

  window.addEventListener("bingo-settings", render);
  /* the browser's Back button can bring back an old copy of the page, so load it fresh */
  window.addEventListener("pageshow", function (e) { if (e.persisted) location.reload(); });
  /* changed in another tab: pick that up, so this tab doesn't save an old copy over it */
  window.addEventListener("storage", function () {
    var b = Store.boards.get(id);
    if (!b) { location.reload(); return; }
    board = b; board.state = board.state || {}; render();
    if (dlg.open) syncDialog();
  });
  render();
})();
