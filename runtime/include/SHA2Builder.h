#pragma once
#include "HashBuilder.h"
#define SHA2_256_HASH_SIZE 32
class SHA256Builder : public HashBuilder { public: SHA256Builder() : HashBuilder(256, 32) {} };
