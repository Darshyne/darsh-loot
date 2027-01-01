/**
 * TRP-212: where a trap's visual lies — on a token or over a region —, whether this client's user sees that place, and the visual drawn
 * there. For the effects played once (runtime/trap-effects.mjs) and for those that go on (runtime/trap-loops.mjs).
 */
import { around, layOn } from "../core/trap-effects.mjs";
import { tokenBox } from "../adapter/trap-attack-area.mjs";

/** The levels a token, a region or a wall is on; null: all of them. */
export const levelsOf = doc => { const levels = doc?.level ? [doc.level] : [...(doc?._source?.levels ?? [])]; return levels.length ? levels : null; };

export const onToken = token => ({ box: around(tokenBox(token)), levels: levelsOf(token), elevation: token.elevation ?? 0 });

/** A region as its shape: its outlines, holes included. Shown over its floor, and over whoever is in `standing`. */
export function inRegion(region, from, standing) {
  const clip = [], add = node => clip.push({ points: [...node.polygon.points], hole: node.isHole });
  // An outline, its holes at once (a hole is cut in what was drawn just before it), then what lies inside those.
  const read = node => { for ( const outline of node.children ) { add(outline); outline.children.forEach(add); outline.children.forEach(read); } };
  read(region.polygonTree);
  const { x, y, width, height } = region.bounds, heights = [region.elevation?.bottom, ...standing.map(t => t.elevation)].filter(Number.isFinite);
  return { box: { x, y, width, height }, clip, from, levels: levelsOf(region), elevation: heights.length ? Math.max(...heights) : 0 };
}

export const onLevel = levels => !levels || !canvas.level || levels.includes(canvas.level.id);

/** Does this player see any of this place? One point in each square of it. */
export function seen({ box: { x, y, width, height }, clip, creature }) {
  if ( game.user.isGM ) return true;
  if ( creature ) return canvas.tokens.get(creature)?.visible === true;   // hidden by the GM, Invisible, out of sight
  if ( !canvas.visibility?.tokenVision ) return true;
  const step = canvas.grid.size, outlines = clip?.map(({ points }) => new PIXI.Polygon(points));
  const inside = (px, py) => !outlines || !!(outlines.filter(o => o.contains(px, py)).length % 2);
  for ( let py = y + (Math.min(step, height) / 2); py < y + height; py += step ) for ( let px = x + (Math.min(step, width) / 2); px < x + width; px += step ) {
    if ( inside(px, py) && canvas.visibility.testVisibility({ x: px, y: py }, { tolerance: step / 4 }) ) return true;
  }
  return false;
}

/** The visual on its place, cut to the zone's shape: above the tokens, or beneath them (`under`). */
export function drawn(texture, place) {
  const box = new PIXI.Container(), look = layOn(place.clip ? { ...place, cut: true } : place, texture);
  const sprite = box.addChild(new PIXI.Sprite(texture));
  sprite.anchor.set(0.5);
  sprite.width = look.width;
  sprite.height = look.height;
  sprite.rotation = look.rotation;
  box.position.set(look.x, look.y);
  box.look = { width: look.width, height: look.height, rotation: look.rotation };
  if ( place.clip ) {
    const mask = box.mask = box.addChild(new PIXI.Graphics());
    mask.position.set(-look.x, -look.y);
    for ( const { points, hole } of place.clip ) {
      if ( hole ) mask.beginHole();
      else mask.beginFill(0xffffff);
      mask.drawPolygon(points);
      if ( hole ) mask.endHole();
    }
    mask.endFill();
  }
  box.eventMode = "none";
  box.elevation = Math.max(place.elevation, canvas.level?.elevation?.bottom ?? -Infinity);   // never under the floor of the level shown
  box.sortLayer = canvas.primary.constructor.SORT_LAYERS.TOKENS + (place.under ? -1 : 1);
  return canvas.primary.addChild(box);
}
