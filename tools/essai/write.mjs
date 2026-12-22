#!/usr/bin/env node
/**
 * Writes the two files the owner uses: the macro's text and the protocol.
 *   node tools/essai/write.mjs "<folder>"      → MACRO-SCENES-ESSAI.js and PROTOCOLE-ESSAI-LOOT-CORE-2026-12-22.md in that folder
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { bundle } from "./bundle.mjs";
import { protocol } from "./protocol.mjs";
import { CORE_WORDS } from "./words.mjs";

const folder = process.argv[2];
if ( !folder ) { console.error('usage: node tools/essai/write.mjs "<folder>"'); process.exit(2); }
if ( !CORE_WORDS ) { console.error("the Core's folder is not found: set DAS_CORE"); process.exit(2); }
for ( const [name, text] of [["MACRO-SCENES-ESSAI.js", bundle()], ["PROTOCOLE-ESSAI-LOOT-CORE-2026-12-22.md", protocol()]] ) {
  writeFileSync(join(folder, name), text);
  console.log(`${name}: ${text.split("\n").length} lines`);
}
