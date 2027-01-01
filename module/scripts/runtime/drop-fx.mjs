/**
 * "Diablo-style" throw effect (SPEC §3.8), played by each client, without writing anything: when a pile tile
 * is born or receives an object (`flags.darsh-loot.lastDrop`, set by the GM), a sprite of the object flies in an arc from the character
 * to the pile while making a turn on itself, squashes a little on arrival, then the landing sound plays (Interface
 * channel: follows each player's volume). Trajectory: core/drop.mjs. Nothing is seen or heard if the arrival
 * point is out of the player's sight.
 */
import { MODULE_ID } from "../shared.mjs";
import { route } from "./router.mjs";
import { FLIGHT_MS, flight } from "../core/drop.mjs";

const SOUNDS = {
  metal: `modules/${MODULE_ID}/assets/sounds/drop-metal.mp3`,
  coins: `modules/${MODULE_ID}/assets/sounds/drop-coins.mp3`,
  glass: `modules/${MODULE_ID}/assets/sounds/drop-glass.mp3`,
  soft: `modules/${MODULE_ID}/assets/sounds/drop-soft.mp3`
};
const VOLUME = 0.6;

/** The landing sound. */
export function landingSound(kind) {
  return game.audio.play(SOUNDS[kind] ?? SOUNDS.soft, { context: game.audio.interface, volume: VOLUME });
}

/** Does the player see this point? (Always for the GM, and on a scene without token vision.) */
function visible(point) {
  if ( game.user.isGM || !canvas.visibility?.tokenVision ) return true;
  return canvas.visibility.testVisibility(point, { tolerance: canvas.grid.size / 4 });
}

/**
 * The flight of an object towards a pile (tile) or a creature (token: stuck weapon, §3.10), then the sound.
 * @param {TileDocument|TokenDocument} doc
 */
export async function playDrop(doc, drop) {
  if ( !canvas.ready || (doc.parent !== canvas.scene) || !drop?.to ) return;
  if ( !visible(drop.to) ) return;
  // Thrown weapon (§3.10): no flight (the engine already animates the throw), the sound only.
  if ( drop.noFlight ) return landingSound(drop.sound);
  const texture = await foundry.canvas.loadTexture(drop.img).catch(() => null);
  // The scene may change at any moment: this one's canvas is torn down with the sprites on it (their `position` is then null).
  const gone = () => doc.parent !== canvas.scene;
  if ( gone() || !canvas.ready ) return;
  if ( texture ) {
    const sprite = new PIXI.Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.eventMode = "none";
    const width = (doc.documentName === "Tile") ? doc.width : doc.parent.grid.size * 0.5;
    const base = width / Math.max(texture.width, texture.height, 1);
    canvas.interface.addChild(sprite);
    const start = performance.now();
    await new Promise(resolve => {
      const tick = () => {
        if ( sprite.destroyed ) return done();
        const t = (performance.now() - start) / FLIGHT_MS;
        const f = flight(drop.from, drop.to, t);
        sprite.position.set(f.x, f.y);
        sprite.rotation = f.rotation;
        sprite.scale.set(base * f.scaleX, base * f.scaleY);
        if ( t >= 1 ) done();
      };
      // A hidden tab does not run the ticker: the end arrives anyway, through the timer.
      const timer = setTimeout(() => done(), FLIGHT_MS + 250);
      let finished = false;
      function done() {
        if ( finished ) return;
        finished = true;
        clearTimeout(timer);
        canvas.app.ticker.remove(tick);
        resolve();
      }
      canvas.app.ticker.add(tick);
    });
    if ( !sprite.destroyed ) sprite.destroy();
    if ( gone() || !canvas.ready ) return;   // nothing lands on the scene now shown
  }
  // `mute` (lot 1): coins flying to each member of a share — one sound for the whole gesture, played by the GM client for all.
  if ( drop.mute ) return;
  await landingSound(drop.sound);
}

function onCreateTile(tile) {
  const drop = tile.getFlag(MODULE_ID, "lastDrop");
  if ( drop ) playDrop(tile, drop);
}

/**
 * The diff of an update only carries the modified subfields (same pile: unchanged `from` and `to` are not in it):
 * it is only used to know that an object has just arrived, and the complete flag is read on the document.
 */
function onUpdateTile(tile, changes) {
  if ( !foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.lastDrop`) ) return;
  playDrop(tile, tile.getFlag(MODULE_ID, "lastDrop"));
}

/**
 * Lot 1: a card that says something flew from a point to tokens (`flags.darsh-loot.flyFx` = `{ scene, from, to: [token
 * uuids], at?: [{ region, x, y }], img }` — the coins of a share going to each member, a gift going to its receiver, an item
 * deposited into a container). Every client plays it; the sound
 * is the card's own (played once for all by the GM client).
 */
function onCreateMessage(message) {
  const fx = message.getFlag?.(MODULE_ID, "flyFx");
  if ( !fx || !canvas?.ready || (canvas.scene?.id !== fx.scene) || ((Date.now() - (message.timestamp ?? 0)) > 10000) ) return;
  for ( const uuid of fx.to ?? [] ) {
    const token = fromUuidSync(uuid, { strict: false });
    if ( token?.parent !== canvas.scene ) continue;
    const size = canvas.scene.grid.size;
    const to = { x: token._source.x + ((token._source.width * size) / 2), y: token._source.y + ((token._source.height * size) / 2) };
    playDrop(token, { from: fx.from, to, img: fx.img, mute: true });
  }
  // Players' deposit (2026-12-06): `at: [{ region, x, y }]` — into a container, a region of the scene.
  for ( const point of fx.at ?? [] ) {
    const region = fromUuidSync(point.region, { strict: false });
    if ( region?.parent !== canvas.scene ) continue;
    playDrop(region, { from: fx.from, to: { x: point.x, y: point.y }, img: fx.img, mute: true });
  }
}

export function registerDropFx() {
  route("createChatMessage", "something flies to a token (share, gift)", onCreateMessage);
  route("createTile", "throw effect", onCreateTile);
  route("updateTile", "throw effect", onUpdateTile);
}
