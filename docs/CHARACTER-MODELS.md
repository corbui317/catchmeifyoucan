# Character visuals and adding a glTF model

The game never reads a player's visual: gameplay uses only the collision circle (`PLAYER_RADIUS`, 0.5).
Visuals come from a provider in `packages/client/src/character-provider.ts`:

- `createCharacter(color, hat)` is what the game calls. It returns a `CharacterVisual` (`root`, `setChaser`, `applyPose`, `dispose`).
- The default provider, `codeBuiltCharacter`, builds the cartoon bean in `character.ts` (toon shading, outlines, stubby limbs, hats).
- `character.test.ts` asserts every pose except knock-down stays inside the collision circle in plan view.

## Swapping in a glTF model

1. Put a binary glTF at `packages/client/public/models/character.glb` (origin at the feet, facing -z, about 0.5 units radius).
2. Optionally name nodes `leg_l`, `leg_r`, `arm_l`, `arm_r` so they swing with the run pose, and name body meshes `body*` so they take the player color.
3. That's it: on start the client calls `installGltfCharacter()`. If the file is missing or fails to load, the code-built model stays. No gameplay code changes.

Keep the model inside the collision radius, or players will poke into walls. Players cannot upload models.
