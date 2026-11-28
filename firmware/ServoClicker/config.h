#pragma once

// ===================== Wi-Fi =====================
// Default: the ESP32 creates its own Wi-Fi hotspot (AP mode).
// On the iPhone, join this network, then open http://192.168.4.1 in Safari.
#define AP_SSID      "ServoClicker"
#define AP_PASSWORD  "clicker1234"   // at least 8 characters

// Optional: join your home Wi-Fi instead (the iPhone keeps internet access).
// Leave STA_SSID empty to use AP mode only.
// In STA mode open http://clicker.local (or the IP printed on the serial monitor).
#define STA_SSID      ""
#define STA_PASSWORD  ""
#define MDNS_NAME     "clicker"

// ===================== Pins =====================
#define SERVO_PIN    13   // servo signal wire (orange/yellow)
#define BUTTON_PIN   0    // physical start/stop button (the BOOT button on most dev boards)
#define LED_PIN      2    // on-board LED (lit while running); -1 to disable

// ===================== Servo pulse range =====================
// SG90 / MG90S usually work with 500-2400us. Narrow this if the servo buzzes at the ends.
#define SERVO_MIN_US 500
#define SERVO_MAX_US 2400

// Detach the servo after this much idle time (ms) to stop buzzing and save power.
#define SERVO_IDLE_DETACH_MS 1500
