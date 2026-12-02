# vendor/

Packages BhashaCheck installs from a file instead of npm, until they are published (D-065).

| File                     | What it is                                                                                        | Remove when          |
| ------------------------ | ------------------------------------------------------------------------------------------------- | -------------------- |
| `rsml-3.5.0-8ff0ba0.tgz` | `npm pack` of rsml 3.5.0 from OpenBhasha/RSML commit `8ff0ba0` (branch `feat/3.5.0-core`, PR #12) | rsml 3.5.0 is on npm |

To switch to the published package: set `"rsml": "3.5.0"` in `apps/api/package.json` and `apps/web/package.json`, delete the `.tgz`, remove `COPY vendor vendor` from both Dockerfiles, run `pnpm install` and `pnpm check`.

To vendor a newer rsml build: in `../rsml/npm-package`, run `npm test`, then `npm pack --pack-destination ../../bhashacheck/vendor`, rename the file with the commit it came from, update both `package.json` files and run `pnpm install`.
