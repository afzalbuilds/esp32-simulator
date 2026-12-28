# Help to make it better

Thank you! Small steps are welcome.

**The most useful help right now:** use it on your own Windows or Linux computer. All tests pass on [GitHub's computers](https://github.com/afzalbuilds/tuts-esp32-simulator/actions/workflows/test.yml), but nobody has used it on a normal computer there, for example with a virus scanner. Then open an issue with your system and what happened, also if everything worked.

1. Look at [docs/LIMITS.md](docs/LIMITS.md) for things that are missing.
2. Install the libraries that the tests need: `node simulator.mjs --install examples tests`
3. Add an example with a `test.json` that shows what should work. It fails at first.
4. Write the code until the example works, then run `npm test`.
5. Run `npm run check-release`. It looks for keys, private paths and missing files.
6. Open a pull request. GitHub runs all tests on Windows, Linux and Mac, and in the Docker image.

Rules:

- No code, names or drawings from Wokwi. No code from projects with the GPL or AGPL.
- No npm packages without a good reason. The simulator should start without an installation.
- Never put a real key in a file, a picture or a bug report.
- Say openly what was not tested.

`parts/led.mjs` explains how a part is written. `runtime/src/sim.h` explains how the sketch talks to the page. If you work with Claude Code, the folder `.claude/skills` has the full guide.

## Problems with security

Please do not open a public issue. Use "Report a vulnerability" on the Security page of the repository.
