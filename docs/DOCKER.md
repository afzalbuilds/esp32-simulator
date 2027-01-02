# Use the simulator with Docker

[Docker](https://www.docker.com/products/docker-desktop/) runs a program in a closed box, a **container**. Everything that the simulator needs is already in the box: Node.js, the C++ compiler and the libraries of all examples. You install only Docker.

This is the easiest way on Windows and Linux. It also works when Windows blocks the freshly built sketches, because they run inside of the box.

## Start

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and start it. On Linux, the [Docker Engine](https://docs.docker.com/engine/install/) is enough.
2. Open a terminal and run this command. It is one line:

   ```bash
   docker run -d --name tuts-simulator -p 127.0.0.1:8032:8032 -p 127.0.0.1:8080-8089:8080-8089 -v tuts-simulator:/data mafzal9/tuts-simulator
   ```

3. Open <http://localhost:8032> in your browser.

The first time, Docker downloads the image: about 180 MB, which need about 700 MB on your disk. Later it starts in a second. The image works on computers with an Intel or AMD processor and on computers with an ARM processor, such as a Mac with an Apple chip.

What the parts of the command mean:

| Part | Meaning |
|---|---|
| `-d` | Runs in the background. You may close the terminal |
| `--name tuts-simulator` | The name for the commands below |
| `-p 127.0.0.1:8032:8032` | The page. `127.0.0.1` means: only this computer can open it |
| `-p 127.0.0.1:8080-8089:8080-8089` | The web pages that a simulated board makes, for example the one of the example **A web page on the board** |
| `-v tuts-simulator:/data` | The place for your projects, libraries and keys. They stay there when you update |

## Every day

| To do this | Run this |
|---|---|
| Stop | `docker stop tuts-simulator` |
| Start again | `docker start tuts-simulator` |
| See messages of the program | `docker logs tuts-simulator` |
| Update | See below |

In Docker Desktop you can also press the buttons **Start** and **Stop** in the list **Containers**.

The simulator chooses how many compilers work at the same time. It looks at the processors and at the memory that the container may use, so a limit like `--memory 4g` or `--cpus 2` counts, too. For another number, add `-e SIMULATOR_COMPILERS=2` to the long command, before the name of the image.

## With an AI agent

Claude Code, Cursor and others can use the simulator in the container. Give them the address `http://localhost:8032/mcp`. **[Use the simulator with an AI agent](MCP.md)** has the steps for each program.

## Test your own projects

One command tests all projects in the folder where you are, without a page. **[Test your own projects](TESTING.md#other-systems-with-docker)** has it.

## Update

Your projects stay, because they are not in the container but in `tuts-simulator:/data`.

```bash
docker pull mafzal9/tuts-simulator
```

```bash
docker rm -f tuts-simulator
```

Then run the long command from [Start](#start) again.

**Did you start it before, under the old name `tuts-esp32-simulator`?** Then your projects are in the storage with the old name. Remove the old container with `docker rm -f tuts-esp32-simulator`. In the long command, write `-v tuts-esp32-simulator:/data` in place of `-v tuts-simulator:/data`. Then everything is there again.

## With a folder that you can open

With the command above, Docker keeps your files in its own storage. Do you want to see them as normal files? Use the file [`docker-compose.yml`](../docker-compose.yml). Put it into an empty folder, open a terminal there and run:

```bash
docker compose up -d
```

Now there is a folder `simulator-data` next to it:

| Folder | What is in it |
|---|---|
| `simulator-data/projects` | Your projects. Make a copy of it from time to time |
| `simulator-data/secrets` | The file for your keys, `arduino_secrets.h`. See [Your keys](USE.md#your-keys) |
| `simulator-data/libraries` | Libraries that you installed. You can also put the folder of a library here |
| `simulator-data/engine` | Only with [real hardware mode](REAL-HARDWARE.md): its download, 1.4 GB |

`docker compose down` stops it. `docker compose pull` and then `docker compose up -d` updates it.

## Real hardware mode

The button **Real hardware** at the top of the page works here too. The first time, it downloads about 480 MB for the ESP32 DevKit V1, after it asked you. Other boards [need more](REAL-HARDWARE.md#how-big-is-the-download). It is not in the image, because the image would then be nearly four times as big. The files need 1.4 GB in your storage `tuts-simulator`, in the folder `engine`, and they stay there when you update. [Real hardware mode](REAL-HARDWARE.md) explains what it is good for.

[The port of the board](UPLOAD.md), with which the Arduino IDE uploads a sketch, does not work with Docker. The board is inside of the container, and other programs on your computer cannot reach it. For that, use the simulator [without Docker](INSTALL.md).

Real hardware mode was tested in the image for ARM, on a Mac. The image for Intel and AMD is **not tested** with it yet.

An Arduino Uno, a Nano, an Uno R4, a Nano R4 and a Raspberry Pi Pico always run the real program. The first time, the page asks you, and then loads [what they need](INSTALL.md#real-hardware-mode-if-you-want-it) into the same folder. Their examples were tested in both images.

## Your keys, without a folder

1. Copy the file with the keys out of the container:

   ```bash
   docker cp tuts-simulator:/data/secrets/arduino_secrets.h .
   ```

2. Open it with a simple text editor, write your keys between the quotes, and save it.
3. Copy it back:

   ```bash
   docker cp arduino_secrets.h tuts-simulator:/data/secrets/arduino_secrets.h
   ```

4. Restart the container. It then makes the file readable for the simulator:

   ```bash
   docker restart tuts-simulator
   ```

5. Delete the copy in your folder.

## Who can open the page?

The simulator compiles and runs programs. Somebody who can open the page can run any program in the container, read your keys there, and use your internet connection. So:

- **Keep `127.0.0.1:` in the command.** Without it, everybody in your network may reach the simulator. In a café or a school that is not a good idea.
- **Do not put it on a server that is open to the internet.** It has no login.
- In the container, the sketches run without the rights of an administrator, and they do not see the files of your computer.

Do you want to open it from another device, in a network that you trust? Then say which name or address may be used, for example for a computer with the address `192.168.1.20`:

```bash
docker run -d --name tuts-simulator -p 8032:8032 -p 8080-8089:8080-8089 -e SIMULATOR_NAMES=192.168.1.20 -v tuts-simulator:/data mafzal9/tuts-simulator
```

Then open `http://192.168.1.20:8032` there. Everybody in this network can do the same.

## Is it complete?

This command builds all examples in a new container, presses their buttons and checks what they do. At the end it says `Everything that ran passed.` A few tests are left out: they need the internet, Chrome, or a library that is not in the image.

```bash
docker run --rm mafzal9/tuts-simulator node test/run.mjs --offline
```

## Make the image yourself

In the folder of the simulator:

```bash
docker build -t mafzal9/tuts-simulator .
```

It downloads Debian, Node.js, the compiler and the libraries, and compiles all examples once. That needs a few minutes.

## Usual errors

| You see | What to do |
|---|---|
| `Cannot connect to the Docker daemon` or `The system cannot find the file specified` | Docker Desktop is not running. Start it and wait until it says that the engine runs |
| `The container name "/tuts-simulator" is already in use` | You have it already. Use `docker start tuts-simulator`, or remove it with `docker rm -f tuts-simulator`. Your projects stay |
| `port is already allocated` or `address already in use` | Another program uses this port. For the page, change the **first** number, for example `127.0.0.1:9032:8032`, and open `http://localhost:9032`. For the ports 8080 to 8089, stop the other program, or leave this part out. Then you cannot open the web pages of a board |
| `Only pages of this simulator may do this.` | You used another address than `localhost`. See [Who can open the page?](#who-can-open-the-page) |
| The page of a simulated board does not open | Is the part `-p 127.0.0.1:8080-8089:8080-8089` in your command? |

## Remove

```bash
docker rm -f tuts-simulator
```

```bash
docker rmi mafzal9/tuts-simulator
```

The next command deletes **your projects and keys** too. It cannot be undone:

```bash
docker volume rm tuts-simulator
```
