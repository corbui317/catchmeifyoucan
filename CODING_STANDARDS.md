# Coding standards

Read by the `/code-review` skill's Standards review. Mechanical rules belong in a check
(tsc, a test, `scripts/slow-test-reporter.ts`), not here; this file is for judgement calls.

## Tests

- **No `expect` inside a long loop.** A test that sweeps many vertices, ticks or sample points
  gathers what it checks (the worst value, the first bad index, the failing cases) and asserts
  once after the loop. One `expect` per iteration costs far more than the check itself: per-vertex
  expects pushed a Map 2 test past its 5 s timeout on CI, turned `main` red and skipped a server
  deploy. A handful of iterations (one per map, per cover piece) is fine.
  Assert with a message that names the failing case, e.g.
  `expect(firstBad, \`vertex ${firstBad} of ${name}\`).toBe(-1)`.
- **Heavy tests say so.** When a test's cost is real work (a long simulation sweep), give it an
  explicit timeout with a comment saying what it does and how long it takes, rather than leaving it
  near the 5 s default. The slow-test reporter fails any test over half its timeout.
