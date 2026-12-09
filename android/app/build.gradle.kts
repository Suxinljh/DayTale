import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
}

/**
 * Device testing against `pnpm dev` on the Mac needs the LAN address, which is
 * machine-specific and therefore not committed. `local.properties` carries it:
 *   daytale.apiBaseUrl=http://192.168.1.10:5173
 * Without it a debug build talks to the emulator host and a release build to
 * production — the same split as the iOS `DayTaleAPIBaseURL` override.
 */
val localProperties = Properties().apply {
    val file = rootProject.file("local.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}
val releaseBaseUrl = "https://daytale.luckysuxin.top"
val debugBaseUrl = localProperties.getProperty("daytale.apiBaseUrl") ?: "http://10.0.2.2:5173"

/**
 * Release signing is machine-local too, so the credentials live in the
 * git-ignored `android/keystore.properties`:
 *   storeFile=/absolute/path/to/daytale.jks
 *   storePassword=…
 *   keyAlias=…
 *   keyPassword=…
 * All four present → `assembleRelease` emits a signed, installable APK. No file
 * (or an incomplete one) → the release variant stays unsigned, as before, so a
 * missing keystore can never be mistaken for a shippable build.
 */
val keystoreProperties = Properties().apply {
    val file = rootProject.file("keystore.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}
val releaseSigning = listOf("storeFile", "storePassword", "keyAlias", "keyPassword")
    .mapNotNull { keystoreProperties.getProperty(it)?.takeIf(String::isNotBlank) }
    .takeIf { it.size == 4 }

// PoC-only knob: `-PglassPoc` exposes the tier cycle chip and the tier log so the
// three renders can be compared on a real device before the settings screen
// exists. Off by default and scheduled for removal in M4 (dependency: none).
val glassPoc = providers.gradleProperty("glassPoc").orNull?.toBoolean() ?: false

ksp {
    // Keep the schema JSON in the repo: it is the input for every future
    // migration and the only proof of what a shipped version wrote to disk.
    arg("room.schemaLocation", "$projectDir/schemas")
}

android {
    namespace = "top.luckysuxin.daytale"
    compileSdk = 35

    defaultConfig {
        applicationId = "top.luckysuxin.daytale"
        minSdk = 29
        targetSdk = 35
        versionCode = 20004
        versionName = "2.0.4"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        if (releaseSigning != null) {
            create("release") {
                // `~` is expanded so a keystore under the home directory can be
                // referenced without spelling the machine-specific path out.
                val path = releaseSigning[0].replaceFirst("~", System.getProperty("user.home"))
                storeFile = rootProject.file(path)
                storePassword = releaseSigning[1]
                keyAlias = releaseSigning[2]
                keyPassword = releaseSigning[3]
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            buildConfigField("String", "API_BASE_URL", "\"$debugBaseUrl\"")
            buildConfigField("boolean", "GLASS_POC", "$glassPoc")
        }
        release {
            isMinifyEnabled = false
            buildConfigField("String", "API_BASE_URL", "\"$releaseBaseUrl\"")
            buildConfigField("boolean", "GLASS_POC", "$glassPoc")
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // Null when keystore.properties is absent — the APK is then unsigned.
            signingConfig = signingConfigs.findByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources { excludes += "/META-INF/{AL2.0,LGPL2.1}" }
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(project(":glass"))

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    debugImplementation(libs.androidx.compose.ui.tooling)

    implementation(libs.androidx.navigation.compose)
    implementation(libs.androidx.datastore.preferences)
    implementation(libs.androidx.exifinterface)

    implementation(libs.okhttp)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.androidx.room.runtime)
    implementation(libs.androidx.room.ktx)
    ksp(libs.androidx.room.compiler)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
    androidTestImplementation(libs.androidx.test.ext.junit)
    androidTestImplementation(libs.androidx.espresso.core)
}
