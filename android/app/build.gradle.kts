plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// CI passes the run number so every build installs over the previous one.
val buildNumber = (System.getenv("BUILD_NUMBER") ?: "1").toInt()

android {
    namespace = "com.stickermaker.audiostickers"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.stickermaker.audiostickers"
        minSdk = 30
        targetSdk = 36
        versionCode = buildNumber
        versionName = "1.0.$buildNumber"
        // Optional read-only GitHub token (CI secret UPDATE_TOKEN) so the update check works while the
        // repository is private. Empty when not set: the check then works only for a public repository.
        val updateToken = (System.getenv("UPDATE_TOKEN") ?: "").filter { it.isLetterOrDigit() || it == '_' }
        buildConfigField("String", "UPDATE_TOKEN", "\"$updateToken\"")
    }

    buildFeatures {
        buildConfig = true
    }

    signingConfigs {
        // Fixed key kept in the repo so that every build (local or CI) can update the installed app.
        // It only identifies this personal app; it is not a secret worth protecting.
        create("shared") {
            storeFile = file("../keystore/audiostickers.jks")
            storePassword = "audiostickers"
            keyAlias = "audiostickers"
            keyPassword = "audiostickers"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("shared")
        }
        debug {
            signingConfig = signingConfigs.getByName("shared")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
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
    implementation("androidx.webkit:webkit:1.14.0")
    // «Remove the background»: ML Kit subject segmentation, run on the phone by Google Play services
    // (the model is downloaded by Play services, so the app stays small).
    implementation("com.google.android.gms:play-services-mlkit-subject-segmentation:16.0.0-beta1")
}
