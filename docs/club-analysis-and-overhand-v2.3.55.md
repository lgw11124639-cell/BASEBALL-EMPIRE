# v2.3.55 — club analysis and complete overhand transition poses

Each of the ten clubs now maintains a three-person strategy department. The existing monthly payroll and arrears system accounts for the analysts. Completed regular-season broadcast events provide a rolling window of at most 20 games per club. An append index avoids rescanning events every day; reports update every seven days. A new season clears evidence while retaining the department. No hidden skills, future games or new random scouting rolls determine the reports.

Player reports distinguish pitchers and batters, terminal pitch types, handedness, walks and strikeouts. Small samples remain uncertain; rates are shrunk toward a neutral prior. Reports can affect the next game's pitch selection, count-dependent swing decisions, lineup selection, defensive fit priority and relief-pitcher ranking. Existing coaching development draws shift toward observed needs without adding skill gains or bypassing ceilings. Team weaknesses also influence special-investment priorities within the existing budget limits. Report comparisons describe observed changes, not guaranteed improvement or proof of causation. International/amateur pitch calls do not consume club reports.

The front-office screen contains own-team action plans and expandable player reports for every opponent. Weekly notices link through the existing report reader. Analyst quality and the scouting facility moderate tactical effects. Old saves initialize departments on the next simulated day. Server-owned saves require the corresponding `app.js` to be installed in the running API; publishing Pages alone does not upgrade that engine.

The overhand release transition now uses six newly drawn **complete whole-body** intermediate poses. Their appearance reference is the existing slim purple-kit character, cocking pose and release pose. Original source atlases, all other deliveries, and the original cocking/release images remain unchanged. The new poses are registered as complete images with a rigid similarity transform and receive club/national wardrobe colors sampled from the original source. No arm is cut out, pasted onto a torso, or sampled separately. Each of the 38 uniforms has an eight-frame transition atlas: original frame 5, six complete intermediate poses, original frame 6. Fourteen bidirectional motion fields connect the eight images. Game release coordinates, height scaling, handedness and pitch timing retain the original endpoint.

Small disconnected islands in the original knee-lift frame are masked at sampling time. Original image pixels remain intact. Derived RGBA retains native transparency between limbs and removes only nearly invisible export dust. The new runtime sets total about 7.71 MiB for all 38 uniforms; each pitcher loads its own set.

Validation: evidence thresholds, weekly retry/idempotence, season/save lifecycle, detached server execution, monthly payroll, actual 720-game balance run with analysis enabled, complete original-atlas hashes, transition/flow hashes and geometry. Browser checks cover the strategy screen at 390/1280 px, all 38 uniforms × four deliveries × two hands × two heights, original/transition pixel boundaries, profile scaling and alpha-preserving skin colors. Replay checks retain mitt-arrival judgement and velocity-dependent ball flight.

## Updating an existing running server engine

Use a detached checkout to preserve local server patches. Copy the server's existing `server/original-engine-sandbox.mjs` and `server/detached-save-restore.mjs` into it, as in the previous server upgrade. From that checkout run:

```sh
node server/stage-advance-day.mjs
node server/stage-auth-advance.mjs
node server/verify-staged-http.mjs
node server/upgrade-running-api.mjs
```

The last command is for an already-enabled engine. Its existing runtime guards refuse an unexpected process, port, database, engine state, modified staging input, or stale HTTP verification. It backs up sources and SQLite before a restart and preserves existing saves. An engine that is still disabled uses the existing disabled-upgrade path instead; this feature does not enable it automatically. No production server upgrade was performed from the Cloud workspace.
