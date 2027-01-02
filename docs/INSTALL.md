# Install the simulator

**There is a shorter way:** with Docker you need only one program and one command, and all libraries are already there. See [Use the simulator with Docker](DOCKER.md).

This page is for the way without Docker. You need two free programs: **Node.js** (runs the simulator) and a **C++ compiler** (translates your sketch). Then you download the simulator itself. It has no installer and changes nothing else on your computer.

| Your computer | State |
|---|---|
| Mac with an Apple chip | Tested. The simulator is made and used on such a Mac |
| Windows 11 | All tests pass on [GitHub's computers](https://github.com/afzalbuilds/tuts-simulator/actions/workflows/test.yml): Windows 11 on ARM, and Windows Server 2025 with the install steps of this page. Nobody has used it on a normal PC yet |
| Ubuntu 24.04 and 26.04, Mac with an Intel chip | All tests pass on GitHub's computers. Nobody has used it on a normal computer with these systems yet |
| Windows 10, other Linux systems | **Not tested yet** |

Go to your system: [Windows](#windows) · [Mac](#mac) · [Linux](#linux). Problems? See [Usual errors](#usual-errors).

## Windows

### Before you start: one check on Windows 11

Windows 11 can have a protection with the name **Smart App Control**. It blocks programs that have no signature. The simulator builds your sketch as such a program on your own computer, so this protection will probably block it.

1. Press the Windows key, type `Windows Security` and press Enter.
2. Open **App & browser control** and look for **Smart App Control**.
3. Is it **Off**, **Evaluation**, or not there? Go on with step 1. In evaluation it blocks nothing, but Windows can switch it on later.
4. Is it **On**? Leave it on, it protects you. Use [another way](#if-it-does-not-work-on-windows).

### 1. Open a terminal

Press the Windows key, type `powershell` and press Enter. A window with text opens. This is the terminal. You type a command there and press Enter.

### 2. Install the two programs

```powershell
winget install -e --id OpenJS.NodeJS.LTS
```

```powershell
winget install -e --id MartinStorsjo.LLVM-MinGW.UCRT
```

- At the first use, `winget` asks if you agree to the terms of its source. Read them. Type `Y` and press Enter if you agree.
- Windows can ask if the Node.js installer may make changes. Node.js needs that.
- The compiler is a download of about 180 MB.

### 3. Check that it worked

**Close the terminal and open a new one.** An old window does not know the new programs.

```powershell
node --version
```

```powershell
c++ --version
```

The first answer must be `v22` or a higher number. The second answer is some lines with the word `clang`.

### 4. Download the simulator

1. Open the page of this project on GitHub.
2. Press the green button **Code**, then **Download ZIP**.
3. Open your folder **Downloads**. Right-click the ZIP file and choose **Extract All…**, then **Extract**.

Do not start it inside the ZIP file. Extract it first.

### 5. Start

1. Open the new folder until you see the file `simulator.mjs`. Often there is a folder with the same name inside of the folder.
2. Open a terminal there. **Windows 11:** right-click an empty place and choose **Open in Terminal**. **Windows 10:** click into the address bar at the top, type `powershell` and press Enter.
3. Run:

```powershell
node simulator.mjs
```

Your browser opens the simulator. Leave the terminal open while you use it.

### If it does not work on Windows

The best other way is [Docker](DOCKER.md). There, your sketches run inside of a closed box, and Windows does not see them as new programs.

Without Docker, you can use Linux inside of Windows. Microsoft calls it WSL. It needs Windows 11, or Windows 10 version 2004 or newer.

1. Press the Windows key, type `powershell`, right-click **Windows PowerShell** and choose **Run as administrator**.
2. Run this command, then restart the computer:

   ```powershell
   wsl --install
   ```

3. Open **Ubuntu** from the start menu. It asks you to choose a user name and a password.
4. Follow the part [Linux](#linux) in that window. If no browser opens, copy the address from the terminal into your browser.

The way with WSL is **not tested** yet. Ubuntu itself passes all tests on GitHub's computers.

## Mac

### 1. Open a terminal

Press Command and Space, type `terminal` and press Enter. You type a command there and press Enter.

### 2. Install the two programs

1. **Node.js:** open [nodejs.org](https://nodejs.org), download the installer for macOS (the version with the letters LTS) and open it.
2. **C++ compiler:** run this command. A window opens. Press **Install** and wait until it is finished.

```bash
xcode-select --install
```

If the answer says that the command line tools are already installed, you have them.

### 3. Check that it worked

Close the terminal and open a new one.

```bash
node --version
```

```bash
c++ --version
```

The first answer must be `v22` or a higher number. The second answer starts with `Apple clang version`.

### 4. Download the simulator

1. Open the page of this project on GitHub.
2. Press the green button **Code**, then **Download ZIP**.
3. Open your folder **Downloads**. If you see a ZIP file, double-click it. Safari often unpacks it for you.

### 5. Start

1. In the terminal, type `cd` and a space. Do not press Enter yet.
2. Drag the folder of the simulator from the Finder into the terminal window. Now press Enter.
3. Run:

```bash
node simulator.mjs
```

macOS can ask if the terminal may open files in your folder Downloads. Press **Allow**. Your browser opens the simulator. Leave the terminal open while you use it.

## Linux

These commands are for Ubuntu and Debian.

### 1. Install the two programs

Open a terminal with Ctrl+Alt+T.

```bash
sudo apt update
```

```bash
sudo apt install g++ curl unzip
```

The Node.js of your system can be too old. [nvm](https://github.com/nvm-sh/nvm) installs a new one in your own folder:

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.42.0/install.sh | bash
```

Close the terminal, open a new one, and run:

```bash
nvm install --lts
```

### 2. Check that it worked

```bash
node --version
```

```bash
c++ --version
```

The first answer must be `v22` or a higher number. The second answer starts with `c++`.

### 3. Download and start

1. Open the page of this project on GitHub. Press **Code**, then **Download ZIP**.
2. Unpack the ZIP file. Open the folder where you see the file `simulator.mjs`.
3. Right-click an empty place and choose **Open in Terminal**. Run:

```bash
node simulator.mjs
```

Your browser opens the simulator. If not, open the address that the terminal shows.

## Every day

| To do this | Do that |
|---|---|
| Start | Open a terminal in the folder of the simulator and run `node simulator.mjs` |
| Stop | Click into the terminal and press Ctrl+C (also on a Mac). Closing the terminal also stops it |
| Open the page again | Open the address from the terminal, usually `http://127.0.0.1:8032/` |

The first start of an example takes longer, because the compiler translates everything once. Later starts are faster.

Many examples need a library. The page has a button for it when one is missing. You can also install the libraries of all examples at once:

```bash
node simulator.mjs --install examples
```

Is everything right? This command builds all examples and tests them. It needs a few minutes:

```bash
node test/run.mjs
```

At the end it says `Everything that ran passed.` An example is skipped if you do not have its library, and the test of the page is skipped if you do not have Chrome.

## On a small computer

When you press Start, several compilers work at the same time. The simulator looks at the processor and at the memory of your computer and chooses how many. All windows share this number, so your computer stays usable when you start several sketches at once. You do not have to do anything.

Do you want fewer, for example because other programs need the memory? Or more? Then start the simulator with the setting `SIMULATOR_COMPILERS`, a whole number from 1 to 100. With 1, a big library needs much longer the first time.

On Windows, in PowerShell:

```powershell
$env:SIMULATOR_COMPILERS = 2; node simulator.mjs
```

On a Mac and on Linux:

```bash
SIMULATOR_COMPILERS=2 node simulator.mjs
```

The terminal then says: `At most 2 compilers work at the same time.`

## Real hardware mode, if you want it

This is an extra. The simulator works without it. In [real hardware mode](REAL-HARDWARE.md), the same firmware that goes onto a real board runs on an emulated chip.

Press **Real hardware** at the top of the page. A window shows what is missing, how big the download is, and where it comes from. Nothing starts before you press **Download**. You can also do it in the terminal:

```bash
node simulator.mjs --install real
```

| Your computer | Download | On the disk |
|---|---|---|
| With the Arduino IDE 2 and its ESP32 package, version 3 | 6 MB | 7 MB |
| Mac or Linux without them | 475 to 500 MB | 1.4 GB |
| Windows without them | 555 MB | not measured yet |

These numbers are for the ESP32 DevKit V1. Another board [needs more](REAL-HARDWARE.md#how-big-is-the-download), and its name in the command:

```bash
node simulator.mjs --install real "XIAO ESP32C3"
```

**Arduino Uno R3 or Arduino Nano?** They always run the real program, so they need their own small download: 64 to 81 MB, or nothing with the Arduino IDE 2 and its package **Arduino AVR Boards**. On a Mac with an Apple chip, the compiler also needs [Rosetta](REAL-HARDWARE.md#the-arduino-uno-and-the-arduino-nano).

```bash
node simulator.mjs --install real "Arduino Uno R3"
```

**Arduino Uno R4 WiFi, Uno R4 Minima or Nano R4?** They always run the real program, too. Their download is 114 to 146 MB, depending on your system, and 19 to 23 MB more for arduino-cli. On a Mac it takes about 720 MB on the disk. With the Arduino IDE 2 and version 1.6 or newer (1.x) of its package **Arduino UNO R4 Boards**, there is nothing to download. On a Mac with an Apple chip, the compiler also needs Rosetta. Wi-Fi of the Uno R4 WiFi works, its Bluetooth does not yet. [More about it](REAL-HARDWARE.md#the-arduino-uno-r4-and-the-arduino-nano-r4).

```bash
node simulator.mjs --install real "Arduino Uno R4 WiFi"
```

**Raspberry Pi Pico, Pico W, Pico 2 or Pico 2 W?** They always run the real program, too. Their download is bigger: 272 to 350 MB, depending on your system, and about 1.2 GB on the disk on a Mac. With the Arduino IDE 2 and version 6 of the package by Earle F. Philhower, there is nothing to download. On Linux you also need `python3`. Wi-Fi of the two W boards works, their Bluetooth does not yet. [More about it](REAL-HARDWARE.md#the-raspberry-pi-pico-boards).

```bash
node simulator.mjs --install real "Raspberry Pi Pico"
```

## Update

1. Stop the simulator.
2. Download the new ZIP file and unpack it.
3. Copy these folders from the old folder into the new one, if you have them: `projects` (your work), `secrets` (your keys), `libraries` (libraries that you copied there), `engine` (the download for real hardware mode).
4. Did your sketches save something on the board, for example with `Preferences`, in files or on a memory card? This is in the folder `.cache/flash`. To keep it, open a terminal in the new folder and copy it, too. In the command, write the name of your old folder in place of `old-folder`.

   Mac and Linux:

   ```bash
   mkdir -p .cache && cp -R ../old-folder/.cache/flash .cache/
   ```

   Windows:

   ```powershell
   xcopy ..\old-folder\.cache\flash .cache\flash /E /I
   ```

5. Start the simulator in the new folder. If everything is there, delete the old folder.

## Remove

Copy the folder `projects` to another place if you want to keep your work. Then delete the folder of the simulator. Your keys are in it too, in `secrets`, so also empty the trash.

Did you use real hardware mode on Windows? Then there can also be a folder `tuts-esp32-simulator` in `AppData\Local`. Delete it too.

Remove the two programs only if you do not need them for something else. Windows:

```powershell
winget uninstall --id MartinStorsjo.LLVM-MinGW.UCRT
```

```powershell
winget uninstall --id OpenJS.NodeJS.LTS
```

## Usual errors

| You see | What to do |
|---|---|
| `node : The term 'node' is not recognized…` or `command not found: node` | Close **all** terminals and open a new one. If it stays, install Node.js again |
| `winget : The term 'winget' is not recognized…` | Install or update **App Installer** from the [Microsoft Store](https://apps.microsoft.com/detail/9nblggh4nns1), then open a new terminal |
| `Error: Cannot find module '…simulator.mjs'` | The terminal is in the wrong folder. Open it in the folder where you see `simulator.mjs` |
| `This simulator needs Node.js 22 or newer.` | Install the LTS version of Node.js, then open a new terminal |
| `The C++ compiler is missing.` | Run the command that is shown there, then open a new terminal |
| `npm.ps1 cannot be loaded because running scripts is disabled on this system` | You do not need `npm`. Use `node simulator.mjs` and `node test/run.mjs` |
| The address ends with `8033` instead of `8032` | The simulator is already running in another terminal. Both work. Stop the one that you do not need |
| The page says `The simulator is not running any more.` | The terminal was closed or stopped. Start the simulator again, then load the page again |
| `Waiting for another build…` at the top of the page | Another window compiles just now. Your sketch is next. This is no mistake |
| `Waiting for another simulator…` at the top of the page | A second simulator in another terminal uses the same folder and compiles the same just now. If a simulator was closed by force while it compiled, for example in the Task Manager or together with its terminal, this takes 20 to 40 seconds, and then it goes on |
| `SIMULATOR_COMPILERS is "…". It must be a whole number from 1 to 100` | The [setting for a small computer](#on-a-small-computer) has a wrong value. Correct it, or leave it out |
| `The library "…" is missing.` | Press the button in the red box. It installs the library. See also [Libraries](USE.md#libraries) |
| `The computer did not start the sketch:` | A security program can block the freshly built sketch, for example [Smart App Control](https://support.microsoft.com/windows/smart-app-control-faq-285ea03d-fa88-4d56-882e-6698afdb7003) in Windows 11. Do not switch your protection off for this. Use [Docker](DOCKER.md) |

Something else? Open an issue on GitHub. Write your system, the exact error text and what you did. **Never copy a key into an issue.**
