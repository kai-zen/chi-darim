import { readFileSync, readdirSync } from "node:fs";
import { connect } from "../src/lib/server/db";

const db = connect(true);
try {
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY)");
  const applied = db.prepare("SELECT 1 FROM schema_migrations WHERE version = ?");
  const record = db.prepare("INSERT INTO schema_migrations(version) VALUES (?)");
  for (const file of readdirSync("migrations").filter(name => /^\d+_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync("migrations/" + file, "utf8");
    db.transaction(() => {
      if (applied.get(file)) return;
      db.exec(sql);
      record.run(file);
    }).immediate();
  }
} finally {
  db.close();
}
