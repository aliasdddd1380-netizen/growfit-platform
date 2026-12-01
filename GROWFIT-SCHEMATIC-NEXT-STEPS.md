# GrowFit Schematic — Next Steps

## Completed: bottom-of-page body heat map
- Replaced the old hand-drawn heat-map figure in the existing heat card with the front/back body artwork from the supplied schematic package.
- The heat card is display-only: no muscle picker, exercise search, or separate schematic controls are shown there.
- Colour is based on effective set volume: primary 1.0, secondary 0.5, stabilizer 0.25; eight effective sets reaches the top of the scale.
- Uses exercise-default relations unless a specific `schematicVariantId` is stored on the exercise.
- Unresolved relations, unselected variant-specific relations, and unmatched custom exercises remain uncoloured.
- This is a relative set-volume visualisation, not measured force, EMG, or a medical assessment.

## Completed: integrated schematic exercise picker in the coach plan tab
- Removed the separate coach schematic dialog/button from the preview build.
- Added a compact front/back muscle picker at the top of the same plan-building tab, before the ordinary exercise settings cards.
- The map and full exercise data are lazy-loaded only when the plan tab is opened.
- Coaches can select one or more muscle groups, search by exercise name, inspect the proposed muscle roles and base execution notes, choose a supported variant, and add the movement.
- A selected exercise is added to the existing plan schema and opens in the ordinary exercise card; sets, reps, tempo, load, rest and other existing settings remain editable.
- `schematicExerciseId`, `schematicVariantId`, and `schematicSearchGroups` are optional metadata. The old `m`/`s` categories are copied from the exact legacy library entry and are not rewritten from the new anatomical selection.
- Each movement inside a superset or circuit can use a different muscle selection. Tri-set and giant-set keep the selected muscle/group consistent; pre/post-exhaustion require one target muscle and keep it consistent.
- Pre-exhaustion order is presented as single-joint then multi-joint; post-exhaustion as multi-joint then single-joint. The current exercise-type classification is not sufficiently verified to enforce that automatically, so the coach must confirm the order.
- Giant set starts with four movements and can be extended to eight in the current UI.
- Group members keep one system and group ID; reordering is limited to members of that group, deleting a group member removes the whole group, and rest-between-movements vs round-rest fields are placed on the correct group positions.
- Existing athlete view remains read-only. Calorie engine and database schema are untouched.

## Next validation before production
- Run the preview package on the user's Windows machine and confirm map click/selection, exercise insertion, and group behaviour in Chrome/Edge.
- Confirm the current draft muscle relation set and artwork licensing/medical review before production use.
- Only after explicit user approval, upload the reviewed source to the new private `growfit-platform` GitHub repository.
