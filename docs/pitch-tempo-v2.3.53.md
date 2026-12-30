# v2.3.53 — faster delivery and velocity-based flight

The broadcast windup now takes 760 ms instead of 1,100 ms, with a 380 ms follow-through and a 220 ms judgement tail. At 145 km/h, the animated pitch interval drops from about 1,908 ms to 1,395 ms (27%). Automatic playback continues when the current animation settles instead of waiting for the next coarse timer tick. Pause/resume and half-inning transitions still use the shared replay clock.

Release-to-mitt flight is based on an effective 16.7 m release distance: `60120 / velocity` milliseconds. Examples: 110 km/h → 547 ms, 140 → 429 ms, 160 → 376 ms. Invalid/missing velocities use 145 km/h; unrealistic extremes are bounded. All normal recorded speeds retain their inverse relationship, including slow knuckleballs. Ball position now advances at constant path-distance progress instead of an artificial late acceleration. Playback rates scale the entire shared clock uniformly.

Visual movement is more distinct: stronger horizontal slider/sweeper break, deeper curve/slurve arc, and later forkball/splitter drop. Throwing-hand mirroring, perspective scaling, deterministic knuckle flutter and continuous paths remain intact. The starting point is the actual rendered hand and the endpoint is the exact recorded plate location. Saved pitch velocities, zone coordinates, calls, player statistics and game results are untouched.

The existing mitt-arrival receipt remains the only point that reveals ball/strike judgement. Browser regression covers both desktop and mobile, 140/160 km/h measured flights, pause/resume before release, unchanged pre-arrival counts, and immediate automatic handoff. Unit checks cover inverse timing, continuous delivery phases, stronger type-specific movement, handedness, projection and exact endpoints. Full production international replay is additionally exercised with motion enabled.

Unchanged batter images retain their wardrobe asset cache key independently of the application version. Asset manifests now explicitly identify that stable asset build, so an unrelated timing release does not redownload all uniforms.
