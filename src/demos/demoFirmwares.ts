import { DEMO_HEX } from './generatedHex';

export interface DemoFirmware {
  id: keyof typeof DEMO_HEX;
  title: string;
  shortTitle: string;
  description: string;
  usedPins: string[];
  hex: string;
  inoReference: string;
}

export const DEMO_FIRMWARES: DemoFirmware[] = [
  {
    id: 'blink',
    title: '示例 1：多路流水灯 + 串口播报',
    shortTitle: '1. 流水灯 + 串口',
    description: '依次点亮板载 D13 和外接红/黄/绿 LED（D12/D11/D10），同时通过 9600 波特率串口输出状态。',
    usedPins: ['D13 (板载L)', 'D12 (红LED)', 'D11 (黄LED)', 'D10 (绿LED)', 'TX (串口)'],
    hex: DEMO_HEX.blink,
    inoReference: `// 示例 1 等效 Arduino 代码（可在 Arduino IDE 中编译导出 .hex）
void setup() {
  Serial.begin(9600);
  pinMode(13, OUTPUT); // 板载 LED
  pinMode(12, OUTPUT); // 红 LED
  pinMode(11, OUTPUT); // 黄 LED
  pinMode(10, OUTPUT); // 绿 LED
  Serial.println("[Arduino Uno] Blink & LED Chaser started!");
}

void loop() {
  digitalWrite(13, HIGH); digitalWrite(12, HIGH);
  digitalWrite(11, LOW);  digitalWrite(10, LOW);
  Serial.println("LED -> D13 + D12 (Red)");
  delay(250);

  digitalWrite(13, LOW);  digitalWrite(12, LOW);
  digitalWrite(11, HIGH); digitalWrite(10, LOW);
  Serial.println("LED -> D11 (Yellow)");
  delay(250);

  digitalWrite(11, LOW);  digitalWrite(10, HIGH);
  Serial.println("LED -> D10 (Green)");
  delay(250);

  digitalWrite(12, HIGH); digitalWrite(11, HIGH); digitalWrite(10, HIGH);
  Serial.println("LED -> ALL ON");
  delay(250);
}`,
  },
  {
    id: 'buttonSerial',
    title: '示例 2：按键控灯 + 串口双向交互',
    shortTitle: '2. 按键 + 串口交互',
    description: '按住按键 1（D2）点亮红灯，按下按键 2（D3）翻转绿灯；在右侧串口发送 "1" 或 "0" 可控制板载 D13 灯，发送其他字符将原样回显。',
    usedPins: ['D2 (按键1)', 'D3 (按键2)', 'D12 (红LED)', 'D10 (绿LED)', 'D13 (板载L)', 'RX/TX'],
    hex: DEMO_HEX.buttonSerial,
    inoReference: `// 示例 2 等效 Arduino 代码（INPUT_PULLUP 按键 + 串口指令控制）
bool lastBtn1 = HIGH, lastBtn2 = HIGH;
bool greenState = false;

void setup() {
  Serial.begin(9600);
  pinMode(2, INPUT_PULLUP); // 按键 1（接 GND，按下为 LOW）
  pinMode(3, INPUT_PULLUP); // 按键 2（接 GND，按下为 LOW）
  pinMode(12, OUTPUT);      // 红 LED
  pinMode(10, OUTPUT);      // 绿 LED
  pinMode(13, OUTPUT);      // 板载 LED
  Serial.println("[Ready] Press BTN1(D2) / BTN2(D3), or send 1/0 via Serial!");
}

void loop() {
  bool b1 = digitalRead(2);
  digitalWrite(12, b1 == LOW ? HIGH : LOW);
  if (b1 != lastBtn1) {
    Serial.println(b1 == LOW ? "BTN1 (D2) PRESSED -> Red LED ON" : "BTN1 (D2) RELEASED -> Red LED OFF");
    lastBtn1 = b1;
  }

  bool b2 = digitalRead(3);
  if (b2 == LOW && lastBtn2 == HIGH) {
    greenState = !greenState;
    digitalWrite(10, greenState);
    Serial.println("BTN2 (D3) PRESSED -> Green LED TOGGLED");
  }
  lastBtn2 = b2;

  if (Serial.available()) {
    char c = Serial.read();
    if (c == '1')      { digitalWrite(13, HIGH); Serial.println("CMD '1' -> D13 ON"); }
    else if (c == '0') { digitalWrite(13, LOW);  Serial.println("CMD '0' -> D13 OFF"); }
    else if (c != '\\r' && c != '\\n') { Serial.print("Serial RX Echo: "); Serial.println(c); }
  }
  delay(15);
}`,
  },
  {
    id: 'adcPwmServo',
    title: '示例 3：电位器 ADC + PWM 调光 + 舵机联动',
    shortTitle: '3. 电位器 + PWM + 舵机',
    description: '旋转电位器（A0），芯片通过真实 10-bit ADC 采样，同时用硬件 PWM 调节黄灯（D11）亮度、驱动舵机（D9）在 0°~180° 间转动，并串口打印实时读数。',
    usedPins: ['A0 (电位器)', 'D11 (黄LED PWM)', 'D9 (舵机)', 'D13 (心跳灯)', 'TX'],
    hex: DEMO_HEX.adcPwmServo,
    inoReference: `// 示例 3 等效 Arduino 代码（ADC + analogWrite PWM + Servo）
#include <Servo.h>
Servo myServo;

void setup() {
  Serial.begin(9600);
  pinMode(11, OUTPUT); // 硬件 PWM (OC2A)
  pinMode(13, OUTPUT);
  myServo.attach(9);   // 舵机接 D9 (50Hz 脉宽 544~2400us)
  Serial.println("[ADC+PWM+Servo] Rotate Potentiometer (A0)!");
}

void loop() {
  int adc = analogRead(A0);                // 0 ~ 1023
  int pwm = adc >> 2;                      // 0 ~ 255
  int pulseUs = map(adc, 0, 1023, 544, 2400);

  analogWrite(11, pwm);                    // 黄灯亮度
  myServo.writeMicroseconds(pulseUs);      // 舵机角度

  static int count = 0;
  if (++count >= 8) {
    count = 0;
    digitalWrite(13, !digitalRead(13));
    Serial.print("A0="); Serial.print(adc);
    Serial.print(" | D11 PWM="); Serial.print(pwm);
    Serial.print(" | D9 Servo="); Serial.print(pulseUs);
    Serial.println(" us");
  }
  delay(40);
}`,
  },
  {
    id: 'lcdBuzzer',
    title: '示例 4：I2C LCD1602 液晶屏 + 蜂鸣器音阶',
    shortTitle: '4. I2C LCD + 蜂鸣器',
    description: '通过硬件 TWI/I2C 总线（A4/A5，地址 0x27）驱动 PCF8574 + LCD1602 屏幕，并在 D8 蜂鸣器上依次演奏 C5~A5 音阶（点击页面可开启真实声音）。',
    usedPins: ['A4/A5 (I2C LCD 0x27)', 'D8 (蜂鸣器)', 'D13 (节拍灯)', 'TX'],
    hex: DEMO_HEX.lcdBuzzer,
    inoReference: `// 示例 4 等效 Arduino 代码（LiquidCrystal_I2C + tone 蜂鸣器）
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
const int notes[] = { 523, 587, 659, 698, 784, 880 };
const char* names[] = { "C5  523Hz", "D5  587Hz", "E5  659Hz", "F5  698Hz", "G5  784Hz", "A5  880Hz" };

void setup() {
  Serial.begin(9600);
  pinMode(13, OUTPUT);
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Arduino Uno Sim ");
}

void loop() {
  for (int i = 0; i < 6; i++) {
    lcd.setCursor(0, 1);
    lcd.print("Note: ");
    lcd.print(names[i]);
    Serial.print("Note: "); Serial.println(names[i]);
    digitalWrite(13, HIGH);
    tone(8, notes[i], 220);
    delay(220);
    digitalWrite(13, LOW);
    delay(140);
  }
}`,
  },
];
