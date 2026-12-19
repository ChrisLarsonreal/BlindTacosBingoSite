/* Shared storage and helpers. Boards and lists live in localStorage; photos live in IndexedDB. */
var Store = (function () {
  var BK = "bingo.boards.v1", LK = "bingo.lists.v1";

  function read(k) { try { return JSON.parse(localStorage.getItem(k) || "[]"); } catch (e) { return []; } }
  function write(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ----- boards ----- */
  var boards = {
    all: function () { return read(BK); },
    get: function (id) { return read(BK).filter(function (b) { return b.id === id; })[0] || null; },
    save: function (b) {
      var l = read(BK).filter(function (x) { return x.id !== b.id; });
      l.push(b); write(BK, l);
    },
    remove: function (id) {
      var b = boards.get(id);
      if (b && b.state) Object.keys(b.state).forEach(function (k) {
        if (b.state[k].photo) photos.remove(b.state[k].photo);
      });
      write(BK, read(BK).filter(function (x) { return x.id !== id; }));
    }
  };

  /* ----- saved lists ----- */
  var lists = {
    all: function () { return read(LK); },
    get: function (id) { return read(LK).filter(function (x) { return x.id === id; })[0] || null; },
    /* saves under a name; same name (any case) updates that list */
    save: function (name, items) {
      var l = read(LK), key = name.toLowerCase(), hit = l.filter(function (x) { return x.name.toLowerCase() === key; })[0];
      if (hit) { hit.items = items; hit.updatedAt = Date.now(); }
      else l.push({ id: uid(), name: name, items: items, updatedAt: Date.now() });
      write(LK, l);
    },
    update: function (id, name, items) {
      var l = read(LK), hit = l.filter(function (x) { return x.id === id; })[0];
      if (hit) { hit.name = name; hit.items = items; hit.updatedAt = Date.now(); write(LK, l); }
    },
    remove: function (id) { write(LK, read(LK).filter(function (x) { return x.id !== id; })); }
  };

  /* ----- point systems: {id,name,tile,bingo,full,bonuses:[{id,name,points}]} ----- */
  var PK = "bingo.points.v1";
  /* media rules: points for what you watched/read. {id,name,unit,per,pts,round:"up"|"down"} = pts for every `per` units */
  var DEFAULT_MEDIA = [
    { id: "m-anime", name: "Anime", unit: "episodes", per: 1, pts: 1, round: "down" },
    { id: "m-movie", name: "Movie", unit: "minutes", per: 30, pts: 1, round: "up" },
    { id: "m-manga", name: "Manga", unit: "chapters", per: 5, pts: 1, round: "down" }
  ];
  function withMedia(x) { if (x && x.media === undefined) x.media = JSON.parse(JSON.stringify(DEFAULT_MEDIA)); return x; }
  function mediaPts(m, amount) {
    var n = +amount || 0, per = +m.per || 0;
    if (!m || n <= 0 || per <= 0) return 0;
    return (m.round === "up" ? Math.ceil(n / per) : Math.floor(n / per)) * (+m.pts || 0);
  }
  function unitText(m, n) { var u = m.unit || ""; return n === 1 && /s$/i.test(u) ? u.slice(0, -1) : u; }
  var points = {
    all: function () { return read(PK).map(withMedia); },
    get: function (id) { return id ? withMedia(read(PK).filter(function (x) { return x.id === id; })[0] || null) : null; },
    save: function (sys) {
      var l = read(PK).filter(function (x) { return x.id !== sys.id; });
      l.push(sys); write(PK, l);
    },
    remove: function (id) { write(PK, read(PK).filter(function (x) { return x.id !== id; })); }
  };

  /* ----- photos (IndexedDB) ----- */
  var dbp = null;
  function db() {
    if (!dbp) dbp = new Promise(function (res, rej) {
      var r = indexedDB.open("bingo-photos", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("photos"); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction("photos", mode), req = fn(t.objectStore("photos"));
        t.oncomplete = function () { res(req && req.result); };
        t.onerror = t.onabort = function () { rej(t.error); };
      });
    });
  }
  /* shrinks to 700px on the long side so lots of photos stay small */
  function shrink(file) {
    return createImageBitmap(file).then(function (bmp) {
      var s = Math.min(1, 700 / Math.max(bmp.width, bmp.height));
      var c = document.createElement("canvas");
      c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      return new Promise(function (res, rej) {
        c.toBlob(function (b) { b ? res(b) : rej(new Error("encode")); }, "image/jpeg", 0.85);
      });
    });
  }
  var photos = {
    put: function (file) {
      return shrink(file).then(function (blob) {
        var id = "p" + uid();
        return tx("readwrite", function (s) { return s.put(blob, id); }).then(function () { return id; });
      });
    },
    get: function (id) { return tx("readonly", function (s) { return s.get(id); }); },
    remove: function (id) { return tx("readwrite", function (s) { return s.delete(id); }).catch(function () {}); }
  };

  /* ----- helpers ----- */
  function cleanItems(text) {
    var seen = {}, out = [];
    String(text).split(/\r?\n/).forEach(function (l) {
      var t = l.trim();
      if (t && !seen[t.toLowerCase()]) { seen[t.toLowerCase()] = 1; out.push(t); }
    });
    return out;
  }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  /* center: "free" (auto done), "custom" (your own square that must be completed) or "none"; odd sizes only */
  function centerMode(b) { return b.center || (b.free ? "free" : "none"); }
  function centerIndex(b) { return b.size % 2 === 1 ? (b.size * b.size - 1) / 2 : -1; }
  function needed(size, center) { return size * size - (size % 2 === 1 && center && center !== "none" ? 1 : 0); }
  /* null in the result is the free space */
  function buildCells(items, size, center, centerText) {
    var odd = size % 2 === 1, mode = odd ? center : "none";
    var picks = shuffle(items).slice(0, needed(size, mode)), mid = odd && mode !== "none" ? (size * size - 1) / 2 : -1, k = 0, cells = [];
    for (var i = 0; i < size * size; i++) cells.push(i === mid ? (mode === "free" ? null : centerText) : picks[k++]);
    return cells;
  }
  function centerLabel(b) { var m = centerMode(b); return m === "free" ? "free space" : m === "custom" ? "custom center" : "no free space"; }
  /* done = has a photo or was marked; green is shown only when the player marked it */
  function effMark(s) { return s && (s.photo || s.mark === "green") ? "green" : null; }
  function isGreen(s) { return !!(s && s.mark === "green"); }
  /* square shapes: h = height as a multiple of width, bw = widest the board gets in px */
  var shapes = {
    square: { label: "Square", ar: "1 / 1", h: 1, bw: 1100 },
    portrait: { label: "Portrait (posters)", ar: "2 / 3", h: 1.5, bw: 780 },
    landscape: { label: "Landscape", ar: "3 / 2", h: 2 / 3, bw: 1100 }
  };
  function shapeOf(b) { return shapes[b && b.shape] || shapes.square; }
  /* ----- bingo lines and points ----- */
  function isDone(b, i) { return b.cells[i] === null || !!effMark(b.state && b.state[i]); }
  function winLines(b) {
    var n = b.size, lines = [], d1 = [], d2 = [], r, c;
    for (r = 0; r < n; r++) {
      var row = [], col = [];
      for (c = 0; c < n; c++) { row.push(r * n + c); col.push(c * n + r); }
      lines.push(row, col); d1.push(r * n + r); d2.push(r * n + (n - 1 - r));
    }
    lines.push(d1, d2);
    return lines.filter(function (l) { return l.every(function (i) { return isDone(b, i); }); });
  }
  /* sys may be null (no points). The free space earns no tile points. */
  function stats(b, sys) {
    var done = 0, tile = 0, bonus = 0, media = 0, lines = winLines(b);
    var full = b.cells.every(function (c, i) { return isDone(b, i); });
    if (sys) b.cells.forEach(function (c, i) {
      var st = b.state && b.state[i];
      /* the free space only earns tile points when it has a photo; otherwise it just helps make bingos */
      if (c === null && !(st && st.photo)) return;
      if (!effMark(st)) return;
      done++; tile += +sys.tile || 0;
      var bo = (sys.bonuses || []).filter(function (x) { return x.id === st.bonus; })[0];
      if (bo) bonus += +bo.points || 0;
      var mo = sys.mediaOn === true && (sys.media || []).filter(function (x) { return x.id === st.kind; })[0];
      if (mo) media += mediaPts(mo, st.amount);
    });
    var bingoPts = sys ? lines.length * (+sys.bingo || 0) : 0, fullPts = sys && full ? (+sys.full || 0) : 0;
    return { lines: lines, full: full, done: done, tile: tile, bonus: bonus, media: media, bingoPts: bingoPts, fullPts: fullPts,
             total: tile + bonus + media + bingoPts + fullPts };
  }
  /* small tag text for a square: bonus name and/or amount watched */
  function chipText(sys, st) {
    if (!sys || !st) return "";
    var parts = [], bo = (sys.bonuses || []).filter(function (x) { return x.id === st.bonus; })[0];
    if (bo) parts.push(bo.name);
    var mo = sys.mediaOn === true && (sys.media || []).filter(function (x) { return x.id === st.kind; })[0], n = +st.amount || 0;
    if (mo && n > 0) parts.push(n + " " + unitText(mo, n));
    return parts.join(" · ");
  }
  /* caption size for photo squares, as a fraction of the square's width: longer text gets smaller type so it stays a small strip */
  function capSize(t) {
    var n = (t || "").length;
    return n <= 16 ? 0.09 : n <= 28 ? 0.078 : n <= 44 ? 0.066 : n <= 64 ? 0.058 : 0.05;
  }
  function fmtDelta(d) { return (d > 0 ? "+" : "") + d; }
  function fmtDate(ts) { return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); }

  return {
    capSize: capSize, mediaPts: mediaPts, unitText: unitText, defaultMedia: function () { return JSON.parse(JSON.stringify(DEFAULT_MEDIA)); }, chipText: chipText,
    boards: boards, lists: lists, points: points, photos: photos,
    centerMode: centerMode, centerIndex: centerIndex, centerLabel: centerLabel, isDone: isDone, winLines: winLines, stats: stats, fmtDelta: fmtDelta,
    effMark: effMark, isGreen: isGreen, shapes: shapes, shapeOf: shapeOf, uid: uid, cleanItems: cleanItems, shuffle: shuffle, needed: needed, buildCells: buildCells, fmtDate: fmtDate
  };
})();
