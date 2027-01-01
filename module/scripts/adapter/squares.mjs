/**
 * TRP-170: the squares a player must avoid, whatever trap or piece they belong to, as one single outline: a trigger and an effect area that
 * overlap made two frames crossing each other, one filled and one not. The union is the core's own polygon library (`ClipperLib`, a global
 * of the page); without it, or with one polygon, what is given is drawn as it is.
 */

/** Two decimals of a pixel are kept: the library works on whole numbers. */
const SCALE = 100;

/**
 * @param {number[][][]} places  each place's polygons (flat point lists; a region's holes turn the other way round)
 * @returns {{ outer: number[], holes: number[][] }[]}
 */
export function unitePlaces(places) {
  const lib = globalThis.ClipperLib;
  const all = places.flat().filter(p => p?.length >= 6);
  if ( !lib || (all.length < 2) ) return all.map(outer => ({ outer, holes: [] }));
  const paths = places.flatMap(polygons => {
    const own = polygons.filter(p => p?.length >= 6).map(p => {
      const path = [];
      for ( let i = 0; i < p.length; i += 2 ) path.push(new lib.IntPoint(Math.round(p[i] * SCALE), Math.round(p[i + 1] * SCALE)));
      return path;
    });
    // Every place turned the same way, by its largest polygon: an outline of an image may turn either way.
    const largest = own.reduce((a, b) => ((Math.abs(lib.Clipper.Area(b)) > Math.abs(lib.Clipper.Area(a))) ? b : a), own[0] ?? []);
    if ( own.length && (lib.Clipper.Area(largest) < 0) ) own.forEach(p => p.reverse());
    return own;
  });
  const clipper = new lib.Clipper(), out = new lib.Paths(), rule = lib.PolyFillType.pftNonZero;
  clipper.AddPaths(paths, lib.PolyType.ptSubject, true);
  clipper.Execute(lib.ClipType.ctUnion, out, rule, rule);
  const flat = path => path.flatMap(p => [p.X / SCALE, p.Y / SCALE]);
  const holes = out.filter(p => lib.Clipper.Area(p) < 0);
  return out.filter(p => lib.Clipper.Area(p) > 0).map(p => ({ outer: flat(p),
    holes: holes.filter(hole => lib.Clipper.PointInPolygon(hole[0], p) !== 0).map(flat) }));
}
