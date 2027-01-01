plugins {
    id("com.android.application")
    id("com.google.gms.google-services")
}

// The signing key and google-services.json stay on his PC (~/.config/nexo/android); build.sh copies the second one in.
val keys = File(System.getProperty("user.home"), ".config/nexo/android")

android {
    namespace = "nexo"
    compileSdk = 36
    defaultConfig {
        applicationId = "io.github.eduardob999.nexo"
        minSdk = 31
        targetSdk = 36
        versionCode = (findProperty("code") as String? ?: "1").toInt()
        versionName = "1.$versionCode"
        manifestPlaceholders["emu"] = findProperty("emu") as String? ?: "false"
        // A build against the emulators on this PC, for tests: never his data.
        buildConfigField("boolean", "EMU", (findProperty("emu") as String? ?: "false"))
        // Test builds only: where to look for a newer version instead of the GitHub release.
        buildConfigField("String", "UPDATE_URL", "\"${findProperty("update") as String? ?: ""}\"")
    }
    buildFeatures { buildConfig = true }
    signingConfigs {
        create("nexo") {
            storeFile = File(keys, "nexo.jks"); keyAlias = "nexo"
            val p = File(keys, "pass").takeIf { it.exists() }?.readText()
            storePassword = p; keyPassword = p
        }
    }
    buildTypes {
        debug { signingConfig = signingConfigs["nexo"] }
        release { signingConfig = signingConfigs["nexo"]; isMinifyEnabled = true; isShrinkResources = true; proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt")) }
    }
}

dependencies {
    implementation(platform("com.google.firebase:firebase-bom:35.3.0"))
    implementation("com.google.firebase:firebase-auth")
    implementation("com.google.firebase:firebase-firestore")
    implementation("com.google.firebase:firebase-messaging")
    implementation("androidx.credentials:credentials:1.6.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.6.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.2.1")
    implementation("androidx.work:work-runtime:2.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.11.0")
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")
    testImplementation("junit:junit:4.13.2")
}
