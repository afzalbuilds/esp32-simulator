# Use the simulator with an AI agent

An AI agent, such as Claude Code, Codex or Cursor, can use the simulator by itself. You say what you want. The agent writes the sketch, connects the parts, starts the board, presses the buttons and reads the Serial Monitor. When something is wrong, it sees the error and corrects it.

This works with **MCP** (Model Context Protocol), a common language between agents and tools. The program that you use for the agent is called the **client**.

Five things that you can ask for:

- *"Make a project for the ESP32: a DHT22 sensor and an OLED display that shows the temperature. Above 30 degrees a red LED blinks. Test it in the simulator."*
- *"My project `door-lock` restarts when I press the star key. Find out why."*
- *"Write a test for my project `weather`, also for a wrong Wi-Fi password."*
- *"Change my project `door-lock` for the small board XIAO ESP32C3, and test it again."*
- *"What does my project `weather` do when the sensor breaks or the Wi-Fi goes away? Test it, and make the sketch better."*

## Connect it

There are two ways. Choose one:

| Way | Good when | What you give the client |
|---|---|---|
| **The client starts the simulator** | You installed the simulator [without Docker](INSTALL.md) | The command `node …/simulator.mjs --mcp` |
| **The simulator runs already** | You use [Docker](DOCKER.md), or you have the page open anyway | The address `http://localhost:8032/mcp` |

In the commands below, write the real folder of the simulator instead of `/path/to/tuts-esp32-simulator`. On Windows it looks like `C:/path/to/tuts-esp32-simulator`. Use `/` there too, because `\` has a special meaning in these files.

### Claude Code

Run one of these commands in a terminal. `--scope user` means: in all your folders.

```bash
claude mcp add --scope user --transport stdio tuts-esp32-simulator -- node /path/to/tuts-esp32-simulator/simulator.mjs --mcp
```

```bash
claude mcp add --scope user --transport http tuts-esp32-simulator http://localhost:8032/mcp
```

Then type `/mcp` in Claude Code. It shows `tuts-esp32-simulator` as connected.

### Claude Desktop

1. Open **Settings**, then **Developer**, and press **Edit Config**. This opens the file `claude_desktop_config.json`.
2. Write this into it. Is there an `mcpServers` already? Then add only the part with `tuts-esp32-simulator`.

   ```json
   {
     "mcpServers": {
       "tuts-esp32-simulator": {
         "command": "node",
         "args": ["/path/to/tuts-esp32-simulator/simulator.mjs", "--mcp"]
       }
     }
   }
   ```

3. Close Claude Desktop completely and open it again.

This file knows only commands, no addresses. With Docker, see [Docker, but the client wants a command](#docker-but-the-client-wants-a-command).

### Cursor

Write this into the file `.cursor/mcp.json` in your home folder (for all projects), or in the folder of one project:

```json
{
  "mcpServers": {
    "tuts-esp32-simulator": {
      "command": "node",
      "args": ["/path/to/tuts-esp32-simulator/simulator.mjs", "--mcp"]
    }
  }
}
```

With Docker, the part inside is shorter: `"tuts-esp32-simulator": { "url": "http://localhost:8032/mcp" }`

### VS Code

Press `Ctrl+Shift+P` (on a Mac `Cmd+Shift+P`), choose **MCP: Add Server**, then **Copilot Global**, and answer the questions. Or write it yourself into the file `.copilot/mcp-config.json` in your home folder:

```json
{
  "mcpServers": {
    "tuts-esp32-simulator": {
      "type": "stdio",
      "command": "node",
      "args": ["/path/to/tuts-esp32-simulator/simulator.mjs", "--mcp"],
      "tools": ["*"]
    }
  }
}
```

With Docker, the part inside is: `"tuts-esp32-simulator": { "type": "http", "url": "http://localhost:8032/mcp", "tools": ["*"] }`

### Codex

```bash
codex mcp add tuts-esp32-simulator -- node /path/to/tuts-esp32-simulator/simulator.mjs --mcp
```

With Docker, write this into the file `.codex/config.toml` in your home folder:

```toml
[mcp_servers.tuts-esp32-simulator]
url = "http://localhost:8032/mcp"
```

### OpenCode

In the file `opencode.json`:

```json
{
  "mcp": {
    "tuts-esp32-simulator": {
      "type": "local",
      "command": ["node", "/path/to/tuts-esp32-simulator/simulator.mjs", "--mcp"],
      "enabled": true
    }
  }
}
```

### Another client

Look for "MCP server" in its settings. A **local** or **stdio** server wants the command `node` with the arguments `/path/to/tuts-esp32-simulator/simulator.mjs` and `--mcp`. A **remote**, **HTTP** or **Streamable HTTP** server wants the address `http://localhost:8032/mcp`. No password and no key is needed.

An agent that runs on the internet, and not on your computer, cannot reach the simulator. That is on purpose.

### Docker, but the client wants a command

The client can start a container of its own. It uses the same projects as your other one, and it is gone when the client ends:

```json
{
  "mcpServers": {
    "tuts-esp32-simulator": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "-v", "tuts-esp32-simulator:/data", "mafzal9/tuts-esp32-simulator", "node", "simulator.mjs", "--mcp"]
    }
  }
}
```

Or it can use the container that runs already. Then the `args` are:

```json
["exec", "-i", "tuts-esp32-simulator", "/app/server/container.sh", "node", "simulator.mjs", "--mcp"]
```

In both cases there is no page to [watch](#watch-the-agent). With the address `http://localhost:8032/mcp` there is one.

## Watch the agent

When the agent starts a board, it gets a link and can give it to you. Open it in your browser: you see the circuit, the display, the lights and the Serial Monitor of the agent's board. You can press its buttons, too. When the agent changes the project and starts it again, the page changes with it.

The projects of the agent are normal projects. You find them in the page under **My projects**, and in the folder `projects`.

## What the agent can do

| Tool | What it does |
|---|---|
| `list_projects` | Lists the examples and your projects, also by a word such as "oled" |
| `read_project` | Shows the files of a project |
| `write_project` | Makes a project or changes one: the sketch, the circuit, the test |
| `describe_parts` | Tells how a part is wired, what can be set, and shows a tested example. For `board`, it lists [the boards](BOARDS.md) with their pins |
| `check_project` | Checks the wires and compiles the sketch, with file and line of each error |
| `start_board` | Builds a project and runs it |
| `run_steps` | Waits for a text, presses a button, sets a sensor, looks at a pin or a light, changes the Wi-Fi, breaks a part on purpose, opens a web page of the board, and more |
| `read_board` | Shows the Serial Monitor, the parts, the pins, the files, and the displays as pictures |
| `run_test` | Runs the tests of a project, each one on a new board |
| `stop_board` | Stops a board |
| `search_libraries` | Searches in the official list of Arduino libraries |
| `install_library` | Installs a library. This loads files from the internet |

**With the real firmware:** `check_project`, `start_board` and `run_test` have the choice `real_hardware`. Then the official ESP32 package builds the firmware that a real board gets, and an emulated chip runs it. The agent sees how much memory the sketch needs, and what a crash looks like on the board. It is slower, so it is good for a last check. You must get [this mode](REAL-HARDWARE.md) once yourself, because it is a big download: an agent cannot start it. Just say: *"Test it with the real firmware, too."* With an Arduino Uno (R3 or R4), an Arduino Nano or Nano R4, or a Raspberry Pi Pico board, it is always the real program.

The steps are the same as in the file `test.json` of every example. So an agent can try something with `run_steps`, and then save the same steps as a test. [TESTING.md](TESTING.md#all-steps) lists all steps.

## Your keys

Wi-Fi passwords and other keys belong into the file `secrets/arduino_secrets.h`, as always. See [Your keys](USE.md#your-keys). The agent uses them only by their names, for example `SECRET_WIFI_PASSWORD`. It sees `••••••••` where a key would be: in the Serial Monitor, in files, in errors and in web pages of the board. It cannot open or change the file.

**This protects you from accidents, not from a bad agent.** A sketch must know the key to use it, and a sketch can do anything with it: send it somewhere, turn it around before it prints it, or draw it on a display. Never put a key directly into a sketch.

## Is it safe?

- **The agent runs programs on your computer.** A sketch is a normal program: it can read your files and use the internet, as any other program that you start. Most clients ask you before they use a tool. Read what they ask, above all for `write_project` and `start_board`.
- **Do you not trust the agent, or do you let it work alone? Use Docker,** with a storage of its own that has no keys: write `-v esp32-agent:/data` instead of `-v tuts-esp32-simulator:/data`. A sketch then sees only the container. It can still use the internet.
- The tools read and write only in the folder `projects`. Examples stay as they are. The agent must read an existing project before it can change it, and it cannot delete a project.
- Only your own computer can reach the simulator. A web page that you visit cannot use it either.
- Nothing is sent to the makers of the simulator. What your client sends to the maker of its AI model is another question. That includes your sketches and the text of the Serial Monitor, and with some clients also other files, for example your notes for other agents.

## Limits

| Limit | Value |
|---|---|
| One call of a tool | At most 50 seconds. A longer build goes on, and the next call waits for the rest |
| Boards at the same time | 6 |
| A board that nobody uses | Stops after 15 minutes. All boards stop when the client ends |
| One step | At most 45 seconds |
| Clients that use the address `http://localhost:8032/mcp` | They share their boards. Two agents at the same time should use different names for them |

What the simulator itself can and cannot do is in [LIMITS.md](LIMITS.md) and, for the real firmware, in [REAL-HARDWARE.md](REAL-HARDWARE.md#what-does-not-work). A project that works here should still be tried on a real board.

## Something does not work

| What you see | What to do |
|---|---|
| The client does not find `node` | Write the full path. `which node` shows it, on Windows `where node` |
| The client cannot connect to `http://localhost:8032/mcp` | Open <http://localhost:8032>. Does the page not open? Then start the simulator first |
| "The C++ compiler is missing" | The agent can read and write, but not build. See [INSTALL.md](INSTALL.md) |
| The first start is slow | The first build of a sketch with big libraries can take a minute. After that it takes one or two seconds |
| "Real hardware mode is not complete on this computer" | Press **Real hardware** in the page, or run `node simulator.mjs --install real`. For another board, write its name after it: `"XIAO ESP32C3"` |
| The agent does not use the simulator | Say it: *"Use the tuts-esp32-simulator tools."* |

Do you want to see if the simulator answers at all? Run this command in its folder. It must print one long line with `"name":"tuts-esp32-simulator"` in it:

```bash
echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{}}}' | node simulator.mjs --mcp
```

## What was tried

On a Mac with an Apple chip, in December 2026:

| Client | Result |
|---|---|
| OpenCode 1.18 | Works. From one short text, the agent made a night light: circuit, sketch, start, steps, test, stop |
| Claude Code 2.1 | Connects and sees all tools. A complete project was not made with it yet |
| The automatic test, `test/mcp.test.mjs` | All tools, with the new and the old versions of MCP, with a command and with the address |
| Docker | All three ways above |
| Claude Desktop, Cursor, VS Code, Codex | **Not tested yet.** The steps are from their own guides |
| Windows, Ubuntu, Mac with an Intel chip | The automatic test passes on GitHub's computers. **No client was tried there yet** |

## For people who write clients

- Protocol versions: `2026-07-28`, and the older ones with `initialize`: `2025-11-25`, `2025-06-18`, `2025-03-26`, `2024-11-05`.
- Ways: stdio, and Streamable HTTP at `/mcp`, only with `POST`. There are no sessions. An answer is a stream when the request has a `progressToken`, otherwise plain JSON.
- Only tools. No resources, prompts or tasks. All results are JSON, as text and as `structuredContent`. Pictures are PNG.
- A closed connection or `notifications/cancelled` ends a waiting call.
- The code is in `server/mcp.mjs` (the protocol), `server/agent.mjs` (the tools), `server/projects.mjs` (the files) and `server/steps.mjs` (the steps, shared with the tests).
