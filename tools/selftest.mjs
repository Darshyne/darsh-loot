#!/usr/bin/env node
/**
 * End-to-end test pass of traps and loot (2026-10-28), played on the GM side by the MCP connector: each part
 * (`api.mcp.selftest`, module/scripts/runtime/selftest.mjs) places its test documents on a free corner of the arena, checks, and
 * removes everything.
 *
 *   node tools/selftest.mjs                    all the parts
 *   node tools/selftest.mjs piege-zone butin   those ones
 *
 * Prerequisites: connector server running, `dnd-6` world open on the GM side (the connector's « Outils de test » enabled), F5 of the GM
 * client after a module change (`node tools/reload.mjs` in the engine's repo). The connection client is the engine's,
 * cloned next to this repo. Exit code 1 if a check is missing.
 */
import { connect } from "../../Foundry dnd5e moteur de combat/tools/lib/connector.mjs";

const MODULE_ID = "darsh-loot";
const ARENA = "Arène de test";

async function call(mcp, fn, args={}, timeoutMs=240000) {
  const until = Date.now() + timeoutMs;
  let r = await mcp.call("call-module-api", { moduleId: MODULE_ID, fn, args, waitMs: 8000 });
  while ( !r.settled ) {
    if ( Date.now() > until ) throw new Error(`${fn} : pas de réponse après ${timeoutMs} ms`);
    r = await mcp.call("call-module-api", { callId: r.callId, waitMs: 8000 });
  }
  return r.result;
}

const mcp = await connect({ client: "darsh-loot-selftest" });
let missing = 0;
try {
  const status = await call(mcp, "status");
  if ( status.scene !== ARENA ) {
    const listed = await mcp.call("list-scenes", {});
    const scenes = Array.isArray(listed) ? listed : (listed?.scenes ?? []);
    const arena = (scenes ?? []).find(s => s.name === ARENA);
    if ( !arena ) throw new Error(`scène « ${ARENA} » introuvable`);
    await mcp.call("call-module-api", { moduleId: "dnd5e-combat", fn: "viewScene", args: { sceneId: arena.id }, waitMs: 8000 });
    await new Promise(resolve => setTimeout(resolve, 4000));
  }
  console.log(`darsh-loot ${status.version}, monde ${status.world}, MJ actif ${status.activeGM}`);
  const wanted = process.argv.slice(2);
  const parts = wanted.length ? wanted : (await call(mcp, "selftest", {})).parts;
  for ( const part of parts ) {
    console.log(`\n▶ ${part}`);
    const started = Date.now();
    const r = await call(mcp, "selftest", { part });
    for ( const c of r.checks ) {
      console.log(`    ${c.note ? "·" : (c.ok ? "✓" : "✗")} ${c.label}`);
      if ( !c.ok ) missing++;
    }
    if ( r.error ) { console.log(`    ✗ erreur : ${r.error}`); missing++; }
    console.log(`    (${Math.round((Date.now() - started) / 1000)} s)`);
  }
} finally {
  await mcp.close?.();
}
console.log(`\n${missing ? `${missing} vérification(s) manquée(s)` : "tout tient"}`);
process.exit(missing ? 1 : 0);
