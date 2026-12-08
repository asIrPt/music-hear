plugins {
    kotlin("jvm") version "1.9.24"
    id("net.mamoe.mirai-console") version "2.16.0"
}

repositories {
    mavenCentral()
}

dependencies {
    implementation("org.json:json:20240303")
}

// Mirai 2.16 依赖 Shadow 6.0.0，它引用的 MavenPlugin 在 Gradle 8 中已删除，
// 因此构建必须使用 Gradle 7.6.x + JDK 17；这里改用 mirai.jvmTarget 避免与
// Mirai 插件设置的 source/target compatibility 冲突。
mirai {
    jvmTarget = JavaVersion.VERSION_17
}
