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

kotlin {
    jvmToolchain(17)
}
