// How the flash memory is shared between the program and its files: the menu "Partition Scheme" of the Arduino IDE. Only real hardware mode has it.
// name of the table in the ESP32 package: [the words in the menu, the most bytes for the program]. Which board has which ones: "schemes" in its file.
const all = {
  default: ['Default 4MB with spiffs (1.2MB APP/1.5MB SPIFFS)', 0x140000],
  default_ffat: ['Default 4MB with ffat (1.2MB APP/1.5MB FATFS)', 0x140000],
  min_spiffs: ['Minimal SPIFFS (1.9MB APP with OTA/128KB SPIFFS)', 0x1E0000],
  no_ota: ['No OTA (2MB APP/2MB SPIFFS)', 0x200000],
  huge_app: ['Huge APP (3MB No OTA/1MB SPIFFS)', 0x300000],
  default_8MB: ['Default with spiffs (3MB APP/1.5MB SPIFFS)', 0x330000],
  max_app_8MB: ['Maximum APP (7.9MB APP No OTA/No FS)', 0x7E0000]
};
/** For a board: { words: [table, bytes] }. The first one is what the Arduino IDE takes without a choice, the last one has the most room for the program. */
export const schemesOf = board => Object.fromEntries(board.schemes.split(' ').map(name => [all[name][0], [name, all[name][1]]]));
export const everyScheme = Object.values(all).map(([words]) => words);
