/// <reference path="../pb_data/types.d.ts" />
// Stand-Updates (z. B. aus dem Morgen-Lauf): seed/updates.json enthält eine Liste von Updates.
// Jedes Update wird genau einmal übernommen (Ereignis typ=import, info="update-<id>").
// Format je Projekt:
//   { mt | nr | name: Zuordnung, neu: true (anlegen, falls nicht gefunden), typ,
//     set: { Felder des Projekts }, notiz_add: "Text, der an die Notiz angehängt wird",
//     erledigen: [ "Titel offener Aufgaben, die abgehakt werden" ],
//     next: { titel, step, w, v, s, r, due, ab }    → offene Hauptaufgabe aktualisieren oder anlegen
//     aufgaben: [ { titel, step, w, v, s, r, due, ab } ] → zusätzlich anlegen, falls nicht schon offen }
cronAdd("fokus_updates", "* * * * *", () => {
  const email = $os.getenv("FOKUS_EMAIL");
  if (!email) return;
  let user; try { user = $app.findAuthRecordByEmail("users", email); } catch (_) { return; }
  const o = user.id;
  // Erst nach der Bestandsaufnahme vom 26.11.
  try { $app.findFirstRecordByFilter("ereignisse", "owner = {:o} && typ = 'import' && info = 'bestand-2026-11-26'", { o }); } catch (_) { return; }
  let data;
  try { data = JSON.parse(toString($os.readFile($os.getenv("FOKUS_UPDATES") || "/pb/seed/updates.json"))); } catch (_) { return; }

  for (const u of data.updates || []) {
    const tag = "update-" + u.id;
    let done = false;
    try { $app.findFirstRecordByFilter("ereignisse", "owner = {:o} && typ = 'import' && info = {:i}", { o, i: tag }); done = true; } catch (_) {}
    if (done) continue;
    try {
      $app.runInTransaction((tx) => {
        const one = (col, filter, params) => { try { return tx.findFirstRecordByFilter(col, filter, params); } catch (_) { return null; } };
        const hours = { S: 1, M: 4, L: 12 };
        const colP = tx.findCollectionByNameOrId("auftraege");
        const colT = tx.findCollectionByNameOrId("aufgaben");
        const colE = tx.findCollectionByNameOrId("ereignisse");

        for (const p of u.projekte || []) {
          let rec = null;
          if (p.mt) rec = one("auftraege", "owner = {:o} && mt = {:mt}", { o, mt: p.mt });
          if (!rec && p.nr) rec = one("auftraege", "owner = {:o} && nr = {:nr}", { o, nr: p.nr });
          if (!rec && p.name) rec = one("auftraege", "owner = {:o} && name = {:n}", { o, n: p.name });
          if (!rec) {
            if (!p.neu) { console.log("[fokus] Update " + u.id + ": Projekt nicht gefunden", p.nr || p.name || p.mt); continue; }
            rec = new Record(colP);
            rec.set("owner", o); rec.set("typ", p.typ || "kunde"); rec.set("name", p.name);
            rec.set("ruht", false); rec.set("storniert", false); rec.set("archiv", false);
          }
          const s = p.set || {};
          for (const k of Object.keys(s)) rec.set(k, s[k]);
          // Notiz ergänzen statt ersetzen
          if (p.notiz_add) {
            const alt = rec.getString("notiz");
            if (alt.indexOf(p.notiz_add) < 0) rec.set("notiz", alt ? alt + "\n" + p.notiz_add : p.notiz_add);
          }
          tx.save(rec);

          const art = rec.getString("typ") === "hintergrund" ? "bm" : "kunde";
          const fill = (t, a) => {
            t.set("titel", a.titel); t.set("art", art); t.set("auftrag", rec.id);
            for (const k of ["w", "v", "s", "r", "step", "due", "ab", "notiz"]) if (a[k] !== undefined) t.set(k, a[k]);
            if (a.s) t.set("stunden", hours[a.s]);
          };
          const fresh = () => {
            const t = new Record(colT);
            t.set("owner", o); t.set("status", "offen"); t.set("post", 0); t.set("starts", 0); t.set("quelle", "manuell");
            return t;
          };

          // Offene Aufgaben dieses Projekts mit diesen Titeln abhaken
          for (const ti of p.erledigen || []) {
            for (const t of tx.findRecordsByFilter("aufgaben", "owner = {:o} && auftrag = {:a} && titel = {:ti} && status = 'offen'", "", 20, 0, { o, a: rec.id, ti })) {
              t.set("status", "erledigt"); tx.save(t);
            }
          }

          if (p.next) {
            let t = one("aufgaben", "owner = {:o} && auftrag = {:a} && status = 'offen' && quelle != 'prozess' && quelle != 'routine'", { o, a: rec.id });
            if (!t) t = fresh();
            fill(t, p.next);
            tx.save(t);
          }
          for (const a of p.aufgaben || []) {
            if (one("aufgaben", "owner = {:o} && auftrag = {:a} && titel = {:ti} && status = 'offen'", { o, a: rec.id, ti: a.titel })) continue;
            const t = fresh();
            fill(t, a);
            tx.save(t);
          }
        }

        const ev = new Record(colE); ev.set("owner", o); ev.set("typ", "import"); ev.set("info", tag); tx.save(ev);
      });
      console.log("[fokus] Update übernommen:", u.id);
    } catch (err) {
      console.log("[fokus] Update fehlgeschlagen:", u.id, err);
    }
  }
});
