# Arduino Uno 本地浏览器仿真器 (`arduino-uno-sim`)

基于 MIT 开源库 [`avr8js`](https://github.com/wokwi/avr8js)（ATmega328P 指令级仿真内核）与 [`@wokwi/elements`](https://github.com/wokwi/wokwi-elements)（硬件元器件 Web Components）构建的纯本地浏览器 Arduino Uno 仿真器。

学生用本机 **Arduino IDE** 编写代码并导出 `.hex` 文件后，直接拖入网页即可在浏览器里离线运行和调试——**无需联网、无需上传云端、不依赖学生端安装 Node.js**。

## 快速开始

### 方式一：下载单文件离线版直接打开（推荐课堂分发）
前往本仓库的 **Releases** 页面下载 `arduino-uno-sim-standalone.html`（单个 HTML 文件，已内联全部仿真内核、元器件图形和内置示例），双击用 Chrome / Edge / Firefox 打开即可离线使用。

### 方式二：本地开发与自行构建单文件离线版
```bash
npm install
npm run dev      # 启动本地开发服务器
npm run verify   # 运行 5 组 ATmega328P 自动化仿真验证
npm run build    # 构建单文件离线版 dist/index.html
```

## 学生如何从 Arduino IDE 导出 `.hex`
1. 在 Arduino IDE 中选择开发板：**Arduino Uno**（无需连接实体开发板）。
2. 点击菜单 **项目（Sketch）→ 导出已编译的二进制文件（Export Compiled Binary）**（快捷键 `Ctrl + Alt + S`）。
3. 在项目目录的 `build/arduino.avr.uno/`（IDE 2.x）或项目根目录（IDE 1.8.x）找到 `*.ino.hex`。
4. 将 `.hex` 文件直接拖拽到仿真器页面即可烧录运行。

> 仓库内置综合测试草图 [`test-sketch/test-sketch.ino`](test-sketch/test-sketch.ino)，可直接用 Arduino IDE 编译导出 `.hex` 并拖入仿真器验证全部外设联动。

## 支持的外设与仿真特性
- **Arduino Uno R3 开发板**：ATmega328P @ 16 MHz 指令级仿真，支持板载 `L (D13)`、`TX`、`RX`、`ON` 指示灯及可点击复位键
- **LED 指示灯组（红/黄/绿）**：支持自由切换引脚，支持硬件/软件 PWM 亮度显示（`analogWrite`）
- **轻触按键 ×2**：支持自由切换引脚、支持 `INPUT_PULLUP`（上拉 / 按下=LOW）与下拉模式切换、支持 `Ctrl+点击` 锁定按住
- **模拟电位器（0~5V）**：支持 `A0~A5`，实时驱动 10-bit `analogRead()`
- **舵机 Servo**：基于 CPU 周期精准测量脉宽（544~2400 µs → 0°~180°），完整兼容官方 `Servo.h`
- **无源蜂鸣器**：通过 Web Audio API 真实还原 `tone()` 音调，带静音开关
- **I2C LCD1602 液晶屏**：完整模拟 PCF8574 + HD44780（支持地址 `0x27` / `0x3F`），兼容 `LiquidCrystal_I2C`，支持黄绿屏/蓝屏切换
- **双向串口监视器（UART0）**：支持 `Serial.print/println` 输出与 `Serial.read()` 文本发送
- **全引脚实时监视表（D0~D13 / A0~A5）**：实时显示 `OUT` / `IN` / `IN_PU`、`HIGH` / `LOW` / `PWM%` / 模拟电压，方便排查常见接线与 `pinMode` 错误
- **4 个内置真实机器码示例**：流水灯与串口、按键与串口双向交互、电位器 PWM + 舵机联动、I2C LCD1602 + 蜂鸣器音阶（附等效 `.ino` 参考源码）

## 开源协议
本项目及所依赖的核心仿真库均采用 **MIT License**：
- [avr8js](https://github.com/wokwi/avr8js) — MIT
- [@wokwi/elements](https://github.com/wokwi/wokwi-elements) — MIT
