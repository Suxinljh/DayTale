# Default ProGuard rules. The app ships unminified in V2.0, so this file only
# carries the keeps that would break release builds if they were needed later.
-keepattributes *Annotation*, InnerClasses
-dontwarn kotlinx.serialization.**
-keepclassmembers class **$$serializer { *; }
-keepclasseswithmembers class * {
    kotlinx.serialization.KSerializer serializer(...);
}
