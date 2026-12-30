# v2.3.51 — pitcher alpha and baseball innings

The pitcher atlases retain their original 40 poses, RGB colors, uniform designs and registration. Across 38 club/national atlases, 1,224,428 pixels of enclosed neutral white clothing receive restored opacity. The two-pixel outer silhouette feather and legitimate open gaps remain untouched. This targeted repair does not invent missing anatomy or repaint uniforms. Each source is encoded losslessly with exact hidden RGB preserved. Runtime optical-flow atlases are regenerated against the repaired alpha; registration, landing, release points and scaling remain unchanged. The original 60-cut native delivery is unchanged.

`repair-pitcher-mattes.py --apply` requires NumPy, Pillow, SciPy and OpenCV. It backs up originals under ignored `server.local-backup/matte-originals` and refuses to overwrite them. `verify-pitcher-mattes.py` verifies all source/spec/runtime hashes and flow dimensions; when original backups exist it additionally verifies exact RGB preservation, monotonically restored alpha, repair counts and vertical mask bounds. Browser composites cover club 0/2/5 and KR/JP/US on light and dark backgrounds. Source geometry and fine details that were already irregular remain in their original positions.

Amateur player details and season histories previously interpolated raw floating-point innings. Postseason and FA previews used decimal rounding, incorrectly presenting 5⅔ as 5.7. These displays now convert to outs before using the existing baseball innings formatter: 5⅓ → 5.1, 5⅔ → 5.2, 7.99999999999999 → 8.0. Stored values and ERA calculations remain unchanged. Regression tests cover all three amateur leagues, history and postseason.

Actual Chromium/WebGL validation covers native, registered club and international uniforms, four deliveries, both hands, heights 160/210 cm, fixed feet, proportional release points/strike zone, and skin color without alpha changes. Production international replay is also checked at desktop/mobile widths.

The server speed changes from v2.3.50 still require the separately documented Lightsail API upgrade; publishing this web release does not restart the production server.
