# Design QA

## Reference checked

- Three-column desktop workstation with narrow control rails and a dominant center workspace.
- Dark, low-chrome surface treatment with thin separators and restrained mint accents.
- Smooth, readable line chart as the visual center of gravity.
- Browser chrome stays still while dense application regions manage their own overflow.

## Implementation checked in source

- `html`, `body`, and `.app-shell` lock to the dynamic viewport and hide document overflow.
- The left rail, main workbench, and right rail each use independent vertical overflow on desktop.
- The center chart uses rolling public Coinbase websocket ticks, cubic smoothing, range controls, hover inspection, and high/low labels.
- The existing curve matrix, analytics, paper ledger, snapshots, and market URL controls remain in the three-column shell.
- Below 860px the workspace becomes the single internal scroll region so smaller screens remain usable without document scroll.

## Automated visual comparison

An implementation screenshot could not be captured in this workspace because no supported browser binary is available. Source-level responsive review, unit tests, TypeScript, ESLint, and the production build completed successfully.

**Final result: blocked for automated pixel comparison only; functional and build verification passed.**
