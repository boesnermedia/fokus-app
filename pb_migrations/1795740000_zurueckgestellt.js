/// <reference path="../pb_data/types.d.ts" />
// Aufgaben lassen sich bis zu einem Datum zurückstellen: bis dahin tauchen sie in „Jetzt“ nicht auf.
migrate((app) => {
  const t = app.findCollectionByNameOrId("aufgaben");
  if (!t.fields.getByName("ab")) t.fields.add(new DateField({ name: "ab" }));
  app.save(t);
}, (app) => {
  const t = app.findCollectionByNameOrId("aufgaben");
  const f = t.fields.getByName("ab"); if (f) t.fields.removeById(f.id);
  app.save(t);
});
