cmake_minimum_required(VERSION 3.22.1)
project(barcode_mirage LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

if(NOT CACTUS_DIR)
    message(FATAL_ERROR "CACTUS_DIR is not set: run ci/fetch_cactus.py first")
endif()

# The Cactus engine's Android arm64 build ships static libraries; link all of them.
file(GLOB CACTUS_STATIC "${CACTUS_DIR}/*.a")
message(STATUS "Cactus static libraries: ${CACTUS_STATIC}")

add_library(barcode_mirage SHARED mirage_jni.cpp)
target_include_directories(barcode_mirage PRIVATE "${CACTUS_DIR}")

# Extra flags the engine needs (for example OpenMP) can be listed in cactus/link_flags.txt by the fetch script.
set(CACTUS_EXTRA_FLAGS "")
if(EXISTS "${CACTUS_DIR}/link_flags.txt")
    file(READ "${CACTUS_DIR}/link_flags.txt" CACTUS_EXTRA_FLAGS)
    string(STRIP "${CACTUS_EXTRA_FLAGS}" CACTUS_EXTRA_FLAGS)
    separate_arguments(CACTUS_EXTRA_FLAGS)
    message(STATUS "Cactus extra link flags: ${CACTUS_EXTRA_FLAGS}")
endif()

target_link_libraries(barcode_mirage
    -Wl,--start-group ${CACTUS_STATIC} -Wl,--end-group
    ${CACTUS_EXTRA_FLAGS}
    log android m dl)

# Works on phones with 16 KB memory pages too.
target_link_options(barcode_mirage PRIVATE "-Wl,-z,max-page-size=16384" "-Wl,--exclude-libs,ALL")
