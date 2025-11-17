this is arduino code for it  ,
#include "esp_camera.h"
#include <WiFi.h>
#include <HTTPClient.h>

// WiFi Settings
const char* ssid = "Embedded Gate";
const char* password = "egate@0009";

// Render Server
String serverURL = "https://building-security-server.onrender.com";

// Camera pins (AI THINKER)
#define PWDN_GPIO_NUM     32
#define RESET_GPIO_NUM    -1
#define XCLK_GPIO_NUM      0
#define SIOD_GPIO_NUM     26
#define SIOC_GPIO_NUM     27
#define Y9_GPIO_NUM       35
#define Y8_GPIO_NUM       34
#define Y7_GPIO_NUM       39
#define Y6_GPIO_NUM       36
#define Y5_GPIO_NUM       21
#define Y4_GPIO_NUM       19
#define Y3_GPIO_NUM       18
#define Y2_GPIO_NUM        5
#define VSYNC_GPIO_NUM    25
#define HREF_GPIO_NUM     23
#define PCLK_GPIO_NUM     22

// -------------------- SETUP --------------------
void setup() {
  Serial.begin(115200);
  delay(3000);
  Serial.println();
  Serial.println("==================================");
  Serial.println("ESP32-CAM Building Security");
  Serial.println("==================================");

  // Camera Configuration
  camera_config_t config;
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sscb_sda = SIOD_GPIO_NUM;
  config.pin_sscb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_JPEG;
  
  // FRAMESIZE_VGA = 640x480; adjust if needed for quality/bandwidth
  config.frame_size = FRAMESIZE_VGA; 
  config.jpeg_quality = 15;  // 10-63 (lower = higher quality)
  config.fb_count = 1;
  
  // Initialize camera
  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("Camera init failed: 0x%x\n", err);
    return;
  }
  Serial.println("Camera initialized [OK]");

  // Connect to WiFi
  WiFi.begin(ssid, password);
  Serial.println("Connecting to: " + String(ssid));
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 30) {
    delay(1000);
    Serial.print(".");
    attempts++;
  }
  
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nWiFi Connected [OK]!");
    Serial.println("IP Address: " + WiFi.localIP().toString());
    Serial.println("Signal: " + String(WiFi.RSSI()) + " dBm");
  } else {
    Serial.println("\nWiFi Failed!");
    return;
  }
}

// -------------------- LOOP --------------------
void loop() {
  // Auto-reconnect WiFi if dropped
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi disconnected - Reconnecting...");
    WiFi.reconnect();
    delay(5000);
    return;
  }
  
  static unsigned long lastFrameTime = 0;
  if (millis() - lastFrameTime > 20000) {  // Send every 20 seconds
    sendFrameToServer();
    lastFrameTime = millis();
  }
  delay(5000);  // Check every 5 seconds
}

// -------------------- FUNCTIONS --------------------
void sendFrameToServer() {
  Serial.println("Capturing frame...");
  camera_fb_t * fb = esp_camera_fb_get();
  if (!fb) {
    Serial.println("Camera capture failed");
    return;
  }
  Serial.printf("Size: %d bytes\n", fb->len);

  HTTPClient http;
  String frameURL = serverURL + "/api/frame";
  http.begin(frameURL);
  http.addHeader("Content-Type", "image/jpeg");
  http.addHeader("Device-ID", "building_cam_01");
  
  // Key fixes: Increase timeouts and add retry
  http.setConnectTimeout(30000);  // 30 seconds for connect/handshake (default 5s)
  http.setTimeout(10000);         // 10 seconds for read/write (default 5s)
  
  int retryCount = 0;
  int maxRetries = 3;
  int code = -1;
  
  while (retryCount < maxRetries && code < 0) {
    Serial.printf("Attempt %d/%d - Sending to: %s\n", retryCount + 1, maxRetries, frameURL.c_str());
    code = http.POST(fb->buf, fb->len);
    
    if (code < 0) {
      Serial.printf("Attempt %d failed: %d - %s\n", retryCount + 1, code, http.errorToString(code).c_str());
      retryCount++;
      if (retryCount < maxRetries) {
        Serial.println("Retrying in 5 seconds...");
        delay(5000);
      }
    }
  }
  
  Serial.printf("Final response: %d\n", code);
  
  if (code > 0) {
    String response = http.getString();
    Serial.println("Frame sent [OK]: " + response);
  } else {
    Serial.println("Frame send failed after retries: " + String(code));
  }
  
  http.end();
  esp_camera_fb_return(fb);
}
