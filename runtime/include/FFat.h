#pragma once
#include "FS.h"
#define FFAT_WIPE_QUICK 0
#define FFAT_WIPE_FULL 1
#define FFAT_PARTITION_LABEL "ffat"
namespace fs { typedef SimFlashFS F_Fat; }
extern fs::F_Fat FFat;
