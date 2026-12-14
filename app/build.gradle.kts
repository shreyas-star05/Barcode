plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val buildNumber = (System.getenv("BUILD_NUMBER") ?: "1").toInt()

// Mirage (Cactus engine) is built only when CI has downloaded the Android engine files
// (ci/fetch_cactus.py). Without them the app still builds and simply has no Mirage.
val cactusDir = file("src/main/cpp/cactus/android-arm64")
val withMirage = cactusDir.isDirectory && (cactusDir.listFiles()?.any { it.name.endsWith(".a") || it.name.endsWith(".so") } == true)

android {
    namespace = "com.shreyas.barcode"
    compileSdk = 36
    // CI passes the NDK it has installed; otherwise the Android Gradle plugin's default is used.
    providers.gradleProperty("ndkVersion").orNull?.let { ndkVersion = it }

    defaultConfig {
        applicationId = "com.shreyas.barcode"
        minSdk = 26 // Android 8 and newer
        targetSdk = 35
        versionCode = buildNumber
        versionName = "1.0.$buildNumber"
        buildConfigField("boolean", "WITH_MIRAGE", withMirage.toString())
        if (withMirage) {
            externalNativeBuild {
                cmake {
                    abiFilters += listOf("arm64-v8a")
                    arguments += listOf("-DANDROID_STL=c++_static", "-DCACTUS_DIR=${cactusDir.absolutePath}")
                }
            }
        }
    }

    if (withMirage) {
        externalNativeBuild {
            cmake {
                path = file("src/main/cpp/CMakeLists.txt")
            }
        }
    }

    // One fixed key, so every new build installs over the last one and keeps your history and profiles.
    signingConfigs {
        create("barcode") {
            storeFile = file("barcode.jks")
            storePassword = "barcodekey"
            keyAlias = "barcode"
            keyPassword = "barcodekey"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("barcode")
            resValue("string", "app_name", "Barcode")
            // Phones only (64- and 32-bit ARM), which keeps the APK smaller.
            ndk {
                abiFilters += listOf("arm64-v8a", "armeabi-v7a")
            }
        }
        debug {
            // Separate test app for the CI emulator check; it can load sample data.
            applicationIdSuffix = ".debug"
            signingConfig = signingConfigs.getByName("barcode")
            resValue("string", "app_name", "Barcode test")
            ndk {
                abiFilters += listOf("arm64-v8a", "x86_64")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        buildConfig = true
    }

    packaging {
        jniLibs {
            useLegacyPackaging = false
        }
    }

    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.exifinterface:exifinterface:1.4.1")
    // Barcode scanner screen from Google Play services (no camera permission needed)
    implementation("com.google.android.gms:play-services-code-scanner:16.1.0")
    // On-device text reading, models bundled in the app so it works offline
    implementation("com.google.mlkit:text-recognition:16.0.1")
    implementation("com.google.mlkit:text-recognition-devanagari:16.0.1")
}
