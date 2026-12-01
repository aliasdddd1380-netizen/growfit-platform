# GrowFit Exercise Energy Data Contract --- Phase 4.3 Addendum

## Provenance of set values and canonical resistance adapter

**Applies to:** GrowFit 4.6.4 / Exercise Energy Engine 0.6.0\
**Status:** Implemented in the shared engine and student execution UI\
**Purpose:** Clarify how current GrowFit values are promoted into
scientific model inputs.

------------------------------------------------------------------------

## 1. Set-value provenance

The legacy set record remains backward compatible:

``` json
{
  "w": 60,
  "r": 10,
  "d": true
}
```

Newly recorded values may additionally contain:

``` json
{
  "valueSources": {
    "w": "user_reported",
    "r": "user_reported"
  }
}
```

Allowed source values used by the adapter:

-   `measured`
-   `user_reported`
-   `coach_prescribed`
-   `unknown_legacy`

Rules:

1.  Values typed/edited by the athlete through the set input receive
    `user_reported`.
2.  Values copied into an empty set field from the coach plan at
    completion receive `coach_prescribed`.
3.  Existing reports without `valueSources` remain `unknown_legacy`.
4.  `coach_prescribed` and `unknown_legacy` values are not promoted to
    actual load/repetitions for Lytle.
5.  No migration rewrites existing set records.

------------------------------------------------------------------------

## 2. Profile mapping

  Legacy key   Canonical key   Default source
  ------------ --------------- -----------------
  `weight`     `weightKg`      `user_reported`
  `height`     `heightCm`      `user_reported`
  `age`        `ageYears`      `user_reported`

`sex` is not mapped to `physiologicalSexForModel`.

An explicit `bodyComposition` object is preserved with its own method,
measurement scope, source and date. No conversion from US Navy body-fat
estimates or BMI to DEXA is permitted.

------------------------------------------------------------------------

## 3. Explicit model metadata

Model-specific metadata may be supplied through `modelSelection` to
`adaptGrowFitResistanceInput()` or stored under
`log.energyTracking.modelSelection`.

Compendium selection requires:

-   `compendiumCode`
-   `compendiumCodeSource` (`coach_selected`, `athlete_selected`, or
    `verified_import`)
-   `compendiumMatchVerified: true`

Lytle movement metadata requires explicit:

-   `exerciseCode`
-   `oneRmKg`
-   `oneRmSourceType`
-   `oneRmVerified: true`
-   `setRoles` for each set

No field is inferred from free-text exercise name, planned working
weight, set order, or muscle map.

------------------------------------------------------------------------

## 4. Canonical APIs

### `adaptGrowFitResistanceInput(input)`

Returns:

-   `canonicalInput`
-   `readiness.lytle`
-   `readiness.compendium`
-   `adaptation`
-   `adaptedSession`

It does not calculate or return kcal.

### `estimateGrowFitResistance(input)`

Explicitly invokes the restricted resistance model router and returns:

-   `estimate`
-   `readiness`
-   `adaptation`
-   `canonicalInput`

It must not be called automatically from `prepare()`, nutrition, TDEE,
or the UI session summary.

------------------------------------------------------------------------

## 5. Timing coverage

Resistance-specific coverage is calculated from completed sets and
expected rest gaps after measured/estimated segments have been merged.

-   A measured segment may satisfy a missing manual estimate for the
    same slot.
-   A set without a valid duration remains missing.
-   An expected rest gap without a measured or athlete-confirmed
    estimate remains missing.
-   A zero-duration rest is represented as an explicit known zero, not
    as missing.
-   Superset/triset transitions are represented as separate rest
    segments between exercise cards.
-   Warm-up, cooldown, pause, active recovery and mixed WOD blocks are
    not silently converted to resistance work.

------------------------------------------------------------------------

## 6. Safety boundary

-   `prepare()` remains validation-only.
-   `automaticModelRouting` remains `false`.
-   No calories are automatically added to TDEE or nutrition targets.
-   No DEXA, exercise code, 1RM, set role, or actual load is invented.
-   Missing/ambiguous inputs remain missing and block the applicable
    restricted model.
