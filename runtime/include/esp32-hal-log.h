#pragma once
#include "esp_log.h"
#define ARDUHAL_LOG_LEVEL_NONE 0
#define ARDUHAL_LOG_LEVEL_ERROR 1
#define ARDUHAL_LOG_LEVEL_WARN 2
#define ARDUHAL_LOG_LEVEL_INFO 3
#define ARDUHAL_LOG_LEVEL_DEBUG 4
#define ARDUHAL_LOG_LEVEL_VERBOSE 5
#ifndef CORE_DEBUG_LEVEL
#define CORE_DEBUG_LEVEL 0
#endif
#define ARDUHAL_LOG_LEVEL CORE_DEBUG_LEVEL
#define simNoLog(...) do { if (0) simLog('-', "", __VA_ARGS__); } while (0)
#define log_e(...) simNoLog(__VA_ARGS__)
#define log_w(...) simNoLog(__VA_ARGS__)
#define log_i(...) simNoLog(__VA_ARGS__)
#define log_d(...) simNoLog(__VA_ARGS__)
#define log_v(...) simNoLog(__VA_ARGS__)
#define log_n(...) simNoLog(__VA_ARGS__)
#define log_buf_e(b, n) do {} while (0)
#define log_buf_d(b, n) do {} while (0)
