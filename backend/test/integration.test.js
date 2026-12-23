/**
 * Every suite that needs a database runs in this one process against one embedded engine.
 * Starting an engine per file is slow and can exhaust memory on a small machine.
 */
const { after } = require("node:test");
const { stopApp } = require("./helpers/harness");

// First: it needs the database empty.
require("./integration/migrations");
require("./integration/monitoring");
require("./integration/api");
require("./integration/ai");

after(stopApp);
