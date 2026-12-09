plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

/**
 * Vendored Liquid Glass engine.
 *
 * Source: https://github.com/Kyant0/AndroidLiquidGlass @ e09a0cb (Apache-2.0),
 * `backdrop` module only. Kept as a local module instead of a Maven dependency
 * because the published AAR needs compileSdk 37 and Kotlin 2.4 metadata — see
 * `docs/prd/V2.0-Android/Glass-Plan.md` §3–§4.
 */
android {
    namespace = "top.luckysuxin.daytale.glass"
    compileSdk = 35

    defaultConfig {
        minSdk = 29
        consumerProguardFiles("consumer-rules.pro")
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.foundation)

    testImplementation(libs.junit)
}
