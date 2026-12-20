// 综合验证程序：可直接用 Arduino IDE 打开并「项目 -> 导出已编译的二进制文件 (Ctrl+Alt+S)」
// 生成 build/arduino.avr.uno/test-sketch.ino.hex 后拖入浏览器仿真器即可实测！
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <Servo.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
Servo myServo;

const int PIN_BTN1 = 2;    // 按键1 (INPUT_PULLUP)
const int PIN_BTN2 = 3;    // 按键2 (INPUT_PULLUP)
const int PIN_BUZZER = 8;  // 无源蜂鸣器
const int PIN_SERVO = 9;   // 舵机
const int PIN_LED_G = 10;  // 绿 LED
const int PIN_LED_Y = 11;  // 黄 LED (PWM)
const int PIN_LED_R = 12;  // 红 LED
const int PIN_LED_L = 13;  // 板载 LED
const int PIN_POT = A0;    // 电位器

bool greenState = false;
bool lastBtn2 = HIGH;
unsigned long lastReportMs = 0;

void setup() {
  Serial.begin(9600);
  pinMode(PIN_BTN1, INPUT_PULLUP);
  pinMode(PIN_BTN2, INPUT_PULLUP);
  pinMode(PIN_LED_R, OUTPUT);
  pinMode(PIN_LED_Y, OUTPUT);
  pinMode(PIN_LED_G, OUTPUT);
  pinMode(PIN_LED_L, OUTPUT);

  myServo.attach(PIN_SERVO);

  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Real Arduino IDE");
  lcd.setCursor(0, 1);
  lcd.print("Uno HEX Ready!  ");

  Serial.println("=== Compiled by Official Arduino IDE (AVR Core 1.8.8) ===");
  Serial.println("BTN1(D2)->Red LED+Beep | BTN2(D3)->Toggle Green | Pot(A0)->Servo+PWM | Serial '1'/'0'->D13");
}

void loop() {
  // 1. 按键 1 (D2)：按下点亮红灯 + 蜂鸣器发 880Hz 提示音
  bool btn1Pressed = (digitalRead(PIN_BTN1) == LOW);
  digitalWrite(PIN_LED_R, btn1Pressed ? HIGH : LOW);
  if (btn1Pressed) {
    tone(PIN_BUZZER, 880);
  } else {
    noTone(PIN_BUZZER);
  }

  // 2. 按键 2 (D3)：按下翻转绿灯
  bool btn2 = digitalRead(PIN_BTN2);
  if (btn2 == LOW && lastBtn2 == HIGH) {
    greenState = !greenState;
    digitalWrite(PIN_LED_G, greenState ? HIGH : LOW);
    Serial.print("BTN2 toggled Green LED -> ");
    Serial.println(greenState ? "ON" : "OFF");
  }
  lastBtn2 = btn2;

  // 3. 电位器 (A0)：联动舵机 (D9) + PWM 调光 (D5 或 D11；注意 tone() 占用 Timer2，这里直接用 analogWrite(6) 或 D11 在无 tone 时工作)
  int adc = analogRead(PIN_POT);
  int angle = map(adc, 0, 1023, 0, 180);
  myServo.write(angle);

  // 4. 串口接收指令 '1' / '0' 控制板载 D13
  while (Serial.available() > 0) {
    char c = Serial.read();
    if (c == '1') {
      digitalWrite(PIN_LED_L, HIGH);
      Serial.println("Serial CMD '1' -> D13 ON");
    } else if (c == '0') {
      digitalWrite(PIN_LED_L, LOW);
      Serial.println("Serial CMD '0' -> D13 OFF");
    }
  }

  // 5. 每 400ms 刷新 LCD 第二行 & 串口打印
  unsigned long now = millis();
  if (now - lastReportMs >= 400) {
    lastReportMs = now;
    char line[17];
    snprintf(line, sizeof(line), "A0:%4d S:%3ddeg", adc, angle);
    lcd.setCursor(0, 1);
    lcd.print(line);

    Serial.print("A0=");
    Serial.print(adc);
    Serial.print(" | Servo=");
    Serial.print(angle);
    Serial.println(" deg");
  }

  delay(20);
}
