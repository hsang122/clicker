/*
  ServoClicker - a servo-driven auto clicker that taps an iPhone screen.

  iOS does not allow software auto-clickers, so this device taps the screen
  physically: a servo swings an arm with a capacitive stylus tip onto the glass.
  The ESP32 hosts a small web app; control it from Safari on the same iPhone
  (or any other phone/PC).

  Board : ESP32 (Arduino core 2.x or 3.x)
  Library: ESP32Servo (by Kevin Harrington / John K. Bennett) - install from Library Manager
*/

#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <ESP32Servo.h>

#include "config.h"
#include "web_page.h"

// ---------------------------------------------------------------------------
// Settings (persisted in NVS flash)
// ---------------------------------------------------------------------------
struct Settings {
  int restAngle;      // arm up, not touching the screen
  int pressAngle;     // stylus touching the screen
  int holdMs;         // how long the stylus stays down per tap
  int intervalMs;     // time from the start of one tap to the start of the next
  int count;          // taps per run, 0 = unlimited
  int startDelayMs;   // delay before the first tap (time to switch apps)
  int jitterMs;       // random +/- variation added to each interval
};

static const Settings DEFAULTS = {90, 70, 80, 500, 0, 3000, 0};

Settings cfg;
Preferences prefs;
WebServer server(80);
Servo servo;

// ---------------------------------------------------------------------------
// Click state machine (non-blocking, driven from loop())
// ---------------------------------------------------------------------------
enum Phase { IDLE, WAIT_START, PRESSED, RELEASED };
const char *PHASE_NAMES[] = {"idle", "waiting", "pressed", "released"};

Phase phase = IDLE;
bool running = false;        // true while a multi-tap run is active
bool singleTap = false;      // true while a one-off tap is in progress
unsigned long phaseUntil = 0;
unsigned long tapStartedAt = 0;
unsigned long nextInterval = 0;
long tapsDone = 0;
unsigned long lastServoUse = 0;
bool servoAttached = false;

static int clampInt(long v, long lo, long hi) {
  return (int)(v < lo ? lo : (v > hi ? hi : v));
}

void sanitize(Settings &s) {
  s.restAngle    = clampInt(s.restAngle, 0, 180);
  s.pressAngle   = clampInt(s.pressAngle, 0, 180);
  s.holdMs       = clampInt(s.holdMs, 20, 5000);
  s.jitterMs     = clampInt(s.jitterMs, 0, 5000);
  // A servo needs time to go down and back up; keep a sane minimum period.
  s.intervalMs   = clampInt(s.intervalMs, s.holdMs + 80, 600000);
  s.count        = clampInt(s.count, 0, 1000000);
  s.startDelayMs = clampInt(s.startDelayMs, 0, 60000);
}

void loadSettings() {
  prefs.begin("clicker", true);
  cfg.restAngle    = prefs.getInt("rest",   DEFAULTS.restAngle);
  cfg.pressAngle   = prefs.getInt("press",  DEFAULTS.pressAngle);
  cfg.holdMs       = prefs.getInt("hold",   DEFAULTS.holdMs);
  cfg.intervalMs   = prefs.getInt("intv",   DEFAULTS.intervalMs);
  cfg.count        = prefs.getInt("count",  DEFAULTS.count);
  cfg.startDelayMs = prefs.getInt("delay",  DEFAULTS.startDelayMs);
  cfg.jitterMs     = prefs.getInt("jitter", DEFAULTS.jitterMs);
  prefs.end();
  sanitize(cfg);
}

void saveSettings() {
  prefs.begin("clicker", false);
  prefs.putInt("rest",   cfg.restAngle);
  prefs.putInt("press",  cfg.pressAngle);
  prefs.putInt("hold",   cfg.holdMs);
  prefs.putInt("intv",   cfg.intervalMs);
  prefs.putInt("count",  cfg.count);
  prefs.putInt("delay",  cfg.startDelayMs);
  prefs.putInt("jitter", cfg.jitterMs);
  prefs.end();
}

// ---------------------------------------------------------------------------
// Servo helpers
// ---------------------------------------------------------------------------
void moveServo(int angle) {
  if (!servoAttached) {
    servo.setPeriodHertz(50);
    servo.attach(SERVO_PIN, SERVO_MIN_US, SERVO_MAX_US);
    servoAttached = true;
  }
  servo.write(clampInt(angle, 0, 180));
  lastServoUse = millis();
}

void setLed(bool on) {
#if LED_PIN >= 0
  digitalWrite(LED_PIN, on ? HIGH : LOW);
#endif
}

unsigned long computeInterval() {
  long iv = cfg.intervalMs;
  if (cfg.jitterMs > 0) iv += random(-cfg.jitterMs, cfg.jitterMs + 1);
  long minIv = cfg.holdMs + 80;
  return (unsigned long)(iv < minIv ? minIv : iv);
}

void beginTap(unsigned long now) {
  moveServo(cfg.pressAngle);
  phase = PRESSED;
  tapStartedAt = now;
  phaseUntil = now + cfg.holdMs;
}

void stopRun() {
  running = false;
  singleTap = false;
  phase = IDLE;
  moveServo(cfg.restAngle);
  setLed(false);
}

void startRun(bool withDelay) {
  if (running) return;
  tapsDone = 0;
  running = true;
  singleTap = false;
  setLed(true);
  moveServo(cfg.restAngle);
  unsigned long now = millis();
  if (withDelay && cfg.startDelayMs > 0) {
    phase = WAIT_START;
    phaseUntil = now + cfg.startDelayMs;
  } else {
    beginTap(now);
  }
}

void tapOnce() {
  if (running) return;
  singleTap = true;
  beginTap(millis());
}

void updateClicker() {
  unsigned long now = millis();

  if (phase == IDLE) {
    if (servoAttached && now - lastServoUse > SERVO_IDLE_DETACH_MS) {
      servo.detach();
      servoAttached = false;
    }
    return;
  }

  if ((long)(now - phaseUntil) < 0) return;  // current phase not finished

  switch (phase) {
    case WAIT_START:
      beginTap(now);
      break;

    case PRESSED:
      moveServo(cfg.restAngle);
      tapsDone++;
      if (singleTap) {
        singleTap = false;
        phase = IDLE;
        break;
      }
      if (cfg.count > 0 && tapsDone >= cfg.count) {
        stopRun();
        break;
      }
      phase = RELEASED;
      nextInterval = computeInterval();
      phaseUntil = tapStartedAt + nextInterval;
      break;

    case RELEASED:
      beginTap(now);
      break;

    default:
      break;
  }
}

// ---------------------------------------------------------------------------
// Physical button (toggle start/stop)
// ---------------------------------------------------------------------------
void updateButton() {
  static bool lastStable = HIGH;
  static bool lastRead = HIGH;
  static unsigned long changedAt = 0;

  bool r = digitalRead(BUTTON_PIN);
  if (r != lastRead) {
    lastRead = r;
    changedAt = millis();
  }
  if (millis() - changedAt > 40 && r != lastStable) {
    lastStable = r;
    if (r == LOW) {  // pressed
      if (running) stopRun();
      else startRun(false);  // physical button: start immediately
    }
  }
}

// ---------------------------------------------------------------------------
// Web API
// ---------------------------------------------------------------------------
void sendJsonStatus() {
  char buf[400];
  long remainingMs = 0;
  if (phase == WAIT_START) remainingMs = (long)(phaseUntil - millis());
  if (remainingMs < 0) remainingMs = 0;
  snprintf(buf, sizeof(buf),
           "{\"running\":%s,\"phase\":\"%s\",\"done\":%ld,\"startIn\":%ld,"
           "\"rest\":%d,\"press\":%d,\"hold\":%d,\"interval\":%d,"
           "\"count\":%d,\"delay\":%d,\"jitter\":%d,\"ip\":\"%s\"}",
           running ? "true" : "false", PHASE_NAMES[phase], tapsDone, remainingMs,
           cfg.restAngle, cfg.pressAngle, cfg.holdMs, cfg.intervalMs,
           cfg.count, cfg.startDelayMs, cfg.jitterMs,
           (WiFi.getMode() & WIFI_STA) && WiFi.status() == WL_CONNECTED
               ? WiFi.localIP().toString().c_str()
               : WiFi.softAPIP().toString().c_str());
  server.sendHeader("Cache-Control", "no-store");
  server.send(200, "application/json", buf);
}

int argInt(const char *name, int fallback) {
  if (!server.hasArg(name)) return fallback;
  return server.arg(name).toInt();
}

void handleSettings() {
  Settings s = cfg;
  s.restAngle    = argInt("rest", s.restAngle);
  s.pressAngle   = argInt("press", s.pressAngle);
  s.holdMs       = argInt("hold", s.holdMs);
  s.intervalMs   = argInt("interval", s.intervalMs);
  s.count        = argInt("count", s.count);
  s.startDelayMs = argInt("delay", s.startDelayMs);
  s.jitterMs     = argInt("jitter", s.jitterMs);
  sanitize(s);
  cfg = s;
  saveSettings();
  if (!running) moveServo(cfg.restAngle);
  sendJsonStatus();
}

void handleMove() {
  // Live preview while calibrating angles (ignored during a run).
  if (!running && server.hasArg("angle")) moveServo(server.arg("angle").toInt());
  sendJsonStatus();
}

void setupRoutes() {
  server.on("/", HTTP_GET, []() {
    server.sendHeader("Cache-Control", "no-store");
    server.send_P(200, "text/html; charset=utf-8", INDEX_HTML);
  });
  server.on("/api/status",   HTTP_GET,  sendJsonStatus);
  server.on("/api/settings", HTTP_POST, handleSettings);
  server.on("/api/move",     HTTP_POST, handleMove);
  server.on("/api/tap",      HTTP_POST, []() { tapOnce(); sendJsonStatus(); });
  server.on("/api/start",    HTTP_POST, []() { startRun(!server.hasArg("now")); sendJsonStatus(); });
  server.on("/api/stop",     HTTP_POST, []() { stopRun(); sendJsonStatus(); });

  // Answer Apple's captive-portal probe as "internet OK" so the iPhone stays on
  // the clicker's Wi-Fi instead of popping up a login sheet.
  server.on("/hotspot-detect.html", HTTP_GET, []() {
    server.send(200, "text/html",
                "<HTML><HEAD><TITLE>Success</TITLE></HEAD><BODY>Success</BODY></HTML>");
  });
  server.onNotFound([]() { server.send(404, "text/plain", "Not found"); });
}

// ---------------------------------------------------------------------------
// Wi-Fi
// ---------------------------------------------------------------------------
void setupWifi() {
  bool staOk = false;
  if (strlen(STA_SSID) > 0) {
    WiFi.mode(WIFI_STA);
    WiFi.begin(STA_SSID, STA_PASSWORD);
    Serial.printf("Connecting to %s", STA_SSID);
    unsigned long t0 = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - t0 < 15000) {
      delay(300);
      Serial.print('.');
    }
    Serial.println();
    staOk = WiFi.status() == WL_CONNECTED;
    if (staOk) {
      Serial.printf("Connected. Open http://%s or http://%s.local\n",
                    WiFi.localIP().toString().c_str(), MDNS_NAME);
    } else {
      Serial.println("Home Wi-Fi failed, falling back to hotspot mode.");
    }
  }
  if (!staOk) {
    WiFi.mode(WIFI_AP);
    WiFi.softAP(AP_SSID, AP_PASSWORD);
    Serial.printf("Hotspot \"%s\" (password \"%s\"). Open http://%s\n",
                  AP_SSID, AP_PASSWORD, WiFi.softAPIP().toString().c_str());
  }
  WiFi.setSleep(false);  // lower latency for the web UI
  if (MDNS.begin(MDNS_NAME)) MDNS.addService("http", "tcp", 80);
}

// ---------------------------------------------------------------------------
void setup() {
  Serial.begin(115200);
  delay(200);
  pinMode(BUTTON_PIN, INPUT_PULLUP);
#if LED_PIN >= 0
  pinMode(LED_PIN, OUTPUT);
  setLed(false);
#endif
  randomSeed(esp_random());

  ESP32PWM::allocateTimer(0);
  loadSettings();
  moveServo(cfg.restAngle);

  setupWifi();
  setupRoutes();
  server.begin();
}

void loop() {
  server.handleClient();
  updateButton();
  updateClicker();
}
