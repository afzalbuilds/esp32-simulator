#pragma once
#include "HashBuilder.h"
#define SHA1_HASH_SIZE 20
class SHA1Builder : public HashBuilder { public: SHA1Builder() : HashBuilder(1, 20) {} };
