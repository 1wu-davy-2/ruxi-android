# Keep Kotlin serialization generated serializers.
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**
-keepclassmembers class com.ruxi.core.network.** {
    *** Companion;
}
-keepclasseswithmembers class com.ruxi.core.network.** {
    kotlinx.serialization.KSerializer serializer(...);
}
