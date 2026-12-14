// JNI bridge from the app (Mirage.kt) to the Cactus engine's C functions.
// The engine itself comes from the pinned Cactus 4.2.2 Android arm64 build (see ci/fetch_cactus.py).
#include <jni.h>
#include <android/log.h>
#include <cctype>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <mutex>
#include <string>
#include <vector>

// The engine's C interface, as the Cactus Python package binds it with ctypes
// (cactus/agent/runtime.py): load(bytes, uint64), models(), last_error(), describe(...).
extern "C" {
int cactus_load(const char* data, uint64_t size);
int cactus_models(void);
const char* cactus_last_error(void);
int cactus_describe(const char* rgb, int width, int height, const char* options,
                    const char* language, const char* keywords, char* out, int capacity);
}

#define LOG_TAG "BarcodeMirageJNI"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)

static std::mutex g_lock;

extern "C" JNIEXPORT jint JNICALL
Java_com_shreyas_barcode_MirageNative_loadFile(JNIEnv* env, jclass, jstring jpath) {
    const char* path = env->GetStringUTFChars(jpath, nullptr);
    FILE* f = fopen(path, "rb");
    env->ReleaseStringUTFChars(jpath, path);
    if (!f) return -1001;
    fseek(f, 0, SEEK_END);
    long n = ftell(f);
    fseek(f, 0, SEEK_SET);
    if (n <= 0) {
        fclose(f);
        return -1002;
    }
    std::vector<char> buf(static_cast<size_t>(n));
    size_t got = fread(buf.data(), 1, buf.size(), f);
    fclose(f);
    if (got != buf.size()) return -1003;
    std::lock_guard<std::mutex> guard(g_lock);
    int code = cactus_load(buf.data(), static_cast<uint64_t>(buf.size()));
    LOGI("cactus_load(%ld bytes) = %d", n, code);
    return code;
}

extern "C" JNIEXPORT jint JNICALL
Java_com_shreyas_barcode_MirageNative_models(JNIEnv*, jclass) {
    std::lock_guard<std::mutex> guard(g_lock);
    return cactus_models();
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_shreyas_barcode_MirageNative_lastError(JNIEnv* env, jclass) {
    const char* e = cactus_last_error();
    std::string s = e ? e : "";
    // Keep plain ASCII so the Java string is always valid.
    for (char& c : s) if (static_cast<unsigned char>(c) > 126 || (c < 32 && c != '\n')) c = '?';
    return env->NewStringUTF(s.c_str());
}

// Reads "... 123456 bytes needed ..." from the engine's error, as the Python package does.
static long bytes_needed(const char* err) {
    if (!err) return 0;
    const char* p = strstr(err, " bytes needed");
    if (!p) return 0;
    const char* q = p;
    while (q > err && isdigit(static_cast<unsigned char>(q[-1]))) --q;
    return q < p ? strtol(q, nullptr, 10) : 0;
}

extern "C" JNIEXPORT jbyteArray JNICALL
Java_com_shreyas_barcode_MirageNative_describe(JNIEnv* env, jclass, jbyteArray jrgb, jint width, jint height, jstring joptions) {
    if (width <= 0 || height <= 0) return nullptr;
    jsize len = env->GetArrayLength(jrgb);
    if (static_cast<long long>(len) != static_cast<long long>(width) * height * 3) return nullptr;
    jbyte* px = env->GetByteArrayElements(jrgb, nullptr);
    const char* options = env->GetStringUTFChars(joptions, nullptr);
    std::string result;
    int code = -1;
    {
        std::lock_guard<std::mutex> guard(g_lock);
        int capacity = 1 << 20;
        for (int attempt = 0; attempt < 2; ++attempt) {
            std::vector<char> out(static_cast<size_t>(capacity), 0);
            code = cactus_describe(reinterpret_cast<const char*>(px), width, height, options, nullptr, nullptr, out.data(), capacity);
            if (code >= 0) {
                result.assign(out.data(), strnlen(out.data(), out.size()));
                break;
            }
            long need = bytes_needed(cactus_last_error());
            if (need > capacity && need < (64L << 20)) capacity = static_cast<int>(need) + 1;
            else break;
        }
    }
    env->ReleaseStringUTFChars(joptions, options);
    env->ReleaseByteArrayElements(jrgb, px, JNI_ABORT);
    LOGI("cactus_describe(%dx%d) = %d, %zu bytes", width, height, code, result.size());
    if (code < 0) return nullptr;
    jbyteArray arr = env->NewByteArray(static_cast<jsize>(result.size()));
    if (!arr) return nullptr;
    env->SetByteArrayRegion(arr, 0, static_cast<jsize>(result.size()), reinterpret_cast<const jbyte*>(result.data()));
    return arr;
}
