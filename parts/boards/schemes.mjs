// How the flash memory is shared between the program and its files: the menu "Partition Scheme" of the Arduino IDE. Only real hardware mode has it.
// name of the table in the ESP32 package: [the words in the menu, the most bytes for the program, and the flash memory in MB, if the menu "Flash Size" must be changed for it, too].
// Which board has which ones: "schemes" in its file.
const all = {
  default: ['Default 4MB with spiffs (1.2MB APP/1.5MB SPIFFS)', 0x140000],
  default_ffat: ['Default 4MB with ffat (1.2MB APP/1.5MB FATFS)', 0x140000],
  min_spiffs: ['Minimal SPIFFS (1.9MB APP with OTA/128KB SPIFFS)', 0x1E0000],
  no_ota: ['No OTA (2MB APP/2MB SPIFFS)', 0x200000],
  huge_app: ['Huge APP (3MB No OTA/1MB SPIFFS)', 0x300000],
  default_8MB: ['Default with spiffs (3MB APP/1.5MB SPIFFS)', 0x330000],
  max_app_8MB: ['Maximum APP (7.9MB APP No OTA/No FS)', 0x7E0000],
  '8MB': ['8M with spiffs (3MB APP/1.5MB SPIFFS)', 0x330000, 8, 'default_8MB'],   // the same table, with other words on the official boards
  app3M_fat9M_16MB: ['16M Flash (3MB APP/9.9MB FATFS)', 0x300000, 16],
  nano_fat: ['With FAT partition (default)', 0x300000, undefined, 'app3M_fat9M_fact512k_16MB'],   // the two of the Arduino Nano ESP32
  nano_spiffs: ['With SPIFFS partition (advanced)', 0x300000, undefined, 'app3M_spiffs9M_fact512k_16MB']
};
/** For a board: { words: [table, bytes, flash] }. The first one is what the Arduino IDE takes without a choice, the last one has the most room for the program. */
export const schemesOf = board => Object.fromEntries(board.schemes.split(' ').map(name => { const [words, bytes, flash, table = name] = all[name]; return [words, [table, bytes, flash]]; }));
export const everyScheme = Object.values(all).map(([words]) => words);
