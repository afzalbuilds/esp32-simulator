# Help to make it better

Thank you! Small steps are welcome.

**The most useful help right now:** run `node test/run.mjs` on Windows, Linux or a Mac with an Intel chip. Then open an issue with your system and the last 20 lines of the output, also if everything passed. Nobody has tested these systems yet.

1. Look at [docs/LIMITS.md](docs/LIMITS.md) for things that are missing.
2. Add an example with a `test.json` that shows what should work. It fails at first.
3. Write the code until the example works, then run `npm test`.
4. Run `npm run check-release`. It looks for keys, private paths and missing files.

Rules:

- No code, names or drawings from Wokwi. No code from projects with the GPL or AGPL.
- No npm packages without a good reason. The simulator should start without an installation.
- Never put a real key in a file, a picture or a bug report.
- Say openly what was not tested.

`parts/led.mjs` explains how a part is written. `runtime/src/sim.h` explains how the sketch talks to the page. If you work with Claude Code, the folder `.claude/skills` has the full guide.

## Problems with security

Please do not open a public issue. Use "Report a vulnerability" on the Security page of the repository.
