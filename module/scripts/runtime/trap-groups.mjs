/**
 * Lot 3a: the trap groups of a scene (adapter/trap-group.mjs) are computed once and kept; any change to a region, region behavior,
 * tile, token or wall of that scene forgets them, so the next reading sees the scene as it is.
 */
import { route } from "./router.mjs";
import { clearTrapGroups, sceneOf } from "../adapter/trap-group.mjs";

const DOCS = ["Region", "RegionBehavior", "Tile", "Token", "Wall"];

export function registerTrapGroups() {
  for ( const doc of DOCS ) {
    for ( const verb of ["create", "update", "delete"] ) {
      route(`${verb}${doc}`, "trap groups: forget", document => clearTrapGroups(sceneOf(document)));
    }
  }
  route("canvasReady", "trap groups: forget", () => clearTrapGroups());
}
