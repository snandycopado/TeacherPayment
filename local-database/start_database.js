// Starts a PostgreSQL server on THIS computer only, so you can try the
// application without installing PostgreSQL first.
//
// Run it with:   npm start
// Stop it with:  Ctrl + C   (your data stays in the "data" folder)
//
// On AWS you will use Amazon RDS for PostgreSQL instead of this file.

import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";
import path from "node:path";

// Port 5433 is used because a normal PostgreSQL installation uses 5432.
const PORT = 5433;
const DATA_FOLDER = path.join(import.meta.dirname, "data");

const server = new EmbeddedPostgres({
  databaseDir: DATA_FOLDER,
  user: "postgres",
  // This password is only for the local practice database.
  password: "local_dev_password",
  port: PORT,
  persistent: true, // keep the data when the server stops
  // Windows would otherwise choose an old text format that cannot store
  // characters such as the rupee sign or Bengali and Hindi names.
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  // Accept connections from this computer only.
  postgresFlags: ["-c", "listen_addresses=localhost"],
});

async function startServer() {
  const databaseFilesExist = fs.existsSync(path.join(DATA_FOLDER, "PG_VERSION"));

  if (databaseFilesExist === false) {
    console.log("First run: creating the database files...");
    await server.initialise();
  }

  await server.start();
  console.log("PostgreSQL is running on localhost, port " + PORT);
  console.log("Keep this window open. Press Ctrl + C to stop.");
}

startServer();
