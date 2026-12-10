# Character visuals and adding a glTF model

The game never reads a player's visual: gameplay uses only the collision circle (`PLAYER_RADIUS`, 0.5).
Visuals come from a provider in `packages/client/src/character-provider.ts`:

- `createCharacter(color, hat)` is what the game calls. It returns a `CharacterVisual` (`root`, `setChaser`, `applyPose`, `dispose`).
- The default provider, `codeBuiltCharacter`, builds the cartoon bean in `character.ts` (toon shading, outlines, stubby limbs, hats).
- `character.test.ts` asserts every pose except knock-down stays inside the collision circle in plan view.

## Swapping in a glTF model

1. Put a binary glTF at `packages/client/public/models/character.glb` (origin at the feet, facing -z, about 0.5 units radius).
2. Optionally name nodes `leg_l`, `leg_r`, `arm_l`, `arm_r` so they swing with the run pose, and name body meshes `body*` so they take the player color.
3. The player's hat is added for you: on a node named `hat` if the model has one, otherwise on top of the model. The chaser ring and head marker are added too.
4. That's it: on start the client calls `installGltfCharacter()`, while the player fills in the join form. If the file is missing or fails to load, the code-built model stays. No gameplay code changes.

Keep the model inside the collision radius, or players will poke into walls. Players cannot upload models.

## Map visuals

Maps work the same way. `buildMapMeshes(map, provider)` in `packages/client/src/map-view.ts` asks a `MapVisualProvider` for the map's visuals; the default, `codeBuiltMapVisuals`, builds the rounded, toon-shaded meshes from the map data. Collision (players and camera) always comes from the map data in `packages/shared/src/map.ts`, never from visuals, so a provider that returns loaded glTF art changes only the look. There is no glTF map provider yet: add one when there is map art to load, and keep it lined up with the map data.

