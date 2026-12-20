import '@wokwi/elements';
import type {
  ArduinoUnoElement,
  BuzzerElement,
  LCD1602Element,
  LEDElement,
  PotentiometerElement,
  PushbuttonElement,
  ServoElement,
} from '@wokwi/elements';
import { PinState } from 'avr8js';
import { ArduinoUnoRunner, PinMetrics, RunnerStats } from './avr/arduinoRunner';
import { BuzzerAudio } from './avr/buzzerAudio';
import { LCD1602State } from './avr/i2cLcd1602';
import { ANALOG_PINS, AnalogChannelName, DIGITAL_GPIO_PINS, UNO_PINS, UnoPinName } from './avr/pinMap';
import { DEMO_FIRMWARES, DemoFirmware } from './demos/demoFirmwares';
import './ui/styles.css';

type OptionalPin = UnoPinName | 'NONE';
type ButtonMode = 'pullup' | 'pulldown';

interface PeripheralConfig {
  leds: [OptionalPin, OptionalPin, OptionalPin];
  buttons: [
    { pin: OptionalPin; mode: ButtonMode; pressed: boolean },
    { pin: OptionalPin; mode: ButtonMode; pressed: boolean }
  ];
  potPin: AnalogChannelName;
  potRaw: number; // 0..1023
  servoPin: OptionalPin;
  buzzerPin: OptionalPin;
}

const config: PeripheralConfig = {
  leds: ['D12', 'D11', 'D10'],
  buttons: [
    { pin: 'D2', mode: 'pullup', pressed: false },
    { pin: 'D3', mode: 'pullup', pressed: false },
  ],
  potPin: 'A0',
  potRaw: 512,
  servoPin: 'D9',
  buzzerPin: 'D8',
};

// ---- DOM References ----
const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
};

const unoEl = $<ArduinoUnoElement>('uno-board');
const ledEls = [
  $<LEDElement>('led-0'),
  $<LEDElement>('led-1'),
  $<LEDElement>('led-2'),
];
const ledSelects = [
  $<HTMLSelectElement>('pin-led-0'),
  $<HTMLSelectElement>('pin-led-1'),
  $<HTMLSelectElement>('pin-led-2'),
];
const ledValTags = [
  $<HTMLSpanElement>('val-led-0'),
  $<HTMLSpanElement>('val-led-1'),
  $<HTMLSpanElement>('val-led-2'),
];

const btnHwEls = [
  $<PushbuttonElement>('btn-hw-0'),
  $<PushbuttonElement>('btn-hw-1'),
];
const btnPinSelects = [
  $<HTMLSelectElement>('pin-btn-0'),
  $<HTMLSelectElement>('pin-btn-1'),
];
const btnModeSelects = [
  $<HTMLSelectElement>('mode-btn-0'),
  $<HTMLSelectElement>('mode-btn-1'),
];
const btnValTags = [
  $<HTMLSpanElement>('val-btn-0'),
  $<HTMLSpanElement>('val-btn-1'),
];

const potPinSelect = $<HTMLSelectElement>('pin-pot');
const potEl = $<PotentiometerElement>('pot-el');
const potSlider = $<HTMLInputElement>('pot-slider');
const potVoltEl = $<HTMLElement>('pot-volt');
const potAdcEl = $<HTMLElement>('pot-adc');

const servoPinSelect = $<HTMLSelectElement>('pin-servo');
const servoEl = $<ServoElement>('servo-el');
const servoAngleEl = $<HTMLElement>('servo-angle');
const servoPulseEl = $<HTMLElement>('servo-pulse');

const buzzerPinSelect = $<HTMLSelectElement>('pin-buzzer');
const buzzerEl = $<BuzzerElement>('buzzer-el');
const buzzerFreqEl = $<HTMLElement>('buzzer-freq');
const btnMute = $<HTMLButtonElement>('btn-mute');

const lcdEl = $<LCD1602Element>('lcd-el');
const lcdStatusEl = $<HTMLElement>('lcd-status');
const btnLcdTheme = $<HTMLButtonElement>('btn-lcd-theme');

const btnToggleRun = $<HTMLButtonElement>('btn-toggle-run');
const runIcon = $<HTMLElement>('run-icon');
const runLabel = $<HTMLElement>('run-label');
const btnReset = $<HTMLButtonElement>('btn-reset');
const statusDot = $<HTMLElement>('status-dot');
const statState = $<HTMLElement>('stat-state');
const statTime = $<HTMLElement>('stat-time');
const statSpeed = $<HTMLElement>('stat-speed');

const hexFileInput = $<HTMLInputElement>('hex-file-input');
const btnLoadFile = $<HTMLButtonElement>('btn-load-file');
const btnPasteHex = $<HTMLButtonElement>('btn-paste-hex');
const btnGuide = $<HTMLButtonElement>('btn-guide');

const firmwareNameEl = $<HTMLElement>('firmware-name');
const firmwareMetaEl = $<HTMLElement>('firmware-meta');
const btnViewIno = $<HTMLButtonElement>('btn-view-ino');
const demoButtonsWrap = $<HTMLElement>('demo-buttons');
const noticeBanner = $<HTMLElement>('notice-banner');
const wiringBadgesEl = $<HTMLElement>('wiring-badges');

const serialBaudEl = $<HTMLElement>('serial-baud');
const serialOutputEl = $<HTMLPreElement>('serial-output');
const serialForm = $<HTMLFormElement>('serial-form');
const serialInput = $<HTMLInputElement>('serial-input');
const serialEol = $<HTMLSelectElement>('serial-eol');
const chkAutoscroll = $<HTMLInputElement>('chk-autoscroll');
const chkTimestamp = $<HTMLInputElement>('chk-timestamp');
const btnClearSerial = $<HTMLButtonElement>('btn-clear-serial');
const pinTableEl = $<HTMLElement>('pin-table');

const dropOverlay = $<HTMLElement>('drop-overlay');
const pasteTextarea = $<HTMLTextAreaElement>('paste-hex-textarea');
const btnConfirmPaste = $<HTMLButtonElement>('btn-confirm-paste');
const modalInoTitle = $<HTMLElement>('modal-ino-title');
const modalInoCode = $<HTMLElement>('modal-ino-code');
const btnCopyIno = $<HTMLButtonElement>('btn-copy-ino');

const STANDARD_BAUDS = [300, 1200, 2400, 4800, 9600, 14400, 19200, 28800, 38400, 57600, 115200];

function formatBaudRate(actual: number): { label: string; title: string } {
  if (actual <= 0) return { label: '未启用', title: '尚未调用 Serial.begin()' };
  for (const std of STANDARD_BAUDS) {
    if (Math.abs(actual - std) / std < 0.025) {
      return { label: `${std} bps`, title: `硬件实际波特率：${actual} bps` };
    }
  }
  return { label: `${actual} bps`, title: `硬件实际波特率：${actual} bps` };
}
const buzzerAudio = new BuzzerAudio();
let activeDemo: DemoFirmware | null = null;
let serialBuffer = '';
let serialAtLineStart = true;
const MAX_SERIAL_CHARS = 24_000;
let lastSerialRender = '';
let pinRowElements = new Map<UnoPinName, { modeEl: HTMLElement; stateEl: HTMLElement }>();

// ---- Instantiate AVR Runner ----
const runner = new ArduinoUnoRunner({
  onSerialByte: (byte) => {
    const ch = String.fromCharCode(byte);
    if (ch === '\r') return;
    if (serialAtLineStart && chkTimestamp.checked) {
      const sec = (runner.getStats().simTimeMs / 1000).toFixed(3).padStart(7, ' ');
      serialBuffer += `[${sec}s] `;
      serialAtLineStart = false;
    }
    serialBuffer += ch;
    if (ch === '\n') {
      serialAtLineStart = true;
    }
    if (serialBuffer.length > MAX_SERIAL_CHARS) {
      serialBuffer = serialBuffer.slice(serialBuffer.length - MAX_SERIAL_CHARS);
    }
  },
  onLcdUpdate: (state) => {
    renderLcd(state);
  },
  onFrame: (pins, stats) => {
    renderFrame(pins, stats);
  },
});

// ---- Populate Pin Selectors & GPIO Monitor Table ----
function populateDigitalSelect(select: HTMLSelectElement, selected: OptionalPin): void {
  select.innerHTML = '';
  const noneOpt = document.createElement('option');
  noneOpt.value = 'NONE';
  noneOpt.textContent = '禁用';
  select.appendChild(noneOpt);

  for (const pin of DIGITAL_GPIO_PINS) {
    const opt = document.createElement('option');
    opt.value = pin;
    opt.textContent = pin;
    select.appendChild(opt);
  }
  select.value = selected;
}

function populateAnalogSelect(select: HTMLSelectElement, selected: AnalogChannelName): void {
  select.innerHTML = '';
  for (const pin of ANALOG_PINS) {
    const opt = document.createElement('option');
    opt.value = pin;
    opt.textContent = pin;
    select.appendChild(opt);
  }
  select.value = selected;
}

function initPinMonitorTable(): void {
  pinTableEl.innerHTML = '';
  pinRowElements.clear();
  for (const spec of UNO_PINS) {
    const row = document.createElement('div');
    row.className = 'pin-row';

    const nameEl = document.createElement('span');
    nameEl.className = 'pin-name';
    nameEl.textContent = spec.name;
    if (spec.special) {
      nameEl.title = spec.special;
    }

    const modeEl = document.createElement('span');
    modeEl.className = 'pin-mode';
    modeEl.textContent = 'IN';

    const stateEl = document.createElement('span');
    stateEl.className = 'pin-state low';
    stateEl.textContent = 'LOW';

    row.append(nameEl, modeEl, stateEl);
    pinTableEl.appendChild(row);
    pinRowElements.set(spec.name, { modeEl, stateEl });
  }
}

// ---- Wiring Sync & Legend ----
function syncButtonHardwareToRunner(): void {
  // First clear previously driven button pins
  for (const pin of DIGITAL_GPIO_PINS) {
    runner.setExternalPin(pin, null);
  }
  config.buttons.forEach((btn, idx) => {
    if (btn.pin === 'NONE') {
      btnValTags[idx].textContent = '已禁用';
      btnValTags[idx].classList.remove('active');
      return;
    }
    const level = btn.mode === 'pullup' ? !btn.pressed : btn.pressed;
    runner.setExternalPin(btn.pin, level);
    btnValTags[idx].textContent = `${btn.pressed ? '按下' : '松开'} · ${level ? 'HIGH' : 'LOW'}`;
    btnValTags[idx].classList.toggle('active', btn.pressed);
  });
}

function syncPotentiometer(rawVal: number): void {
  const clamped = Math.max(0, Math.min(1023, Math.round(rawVal)));
  config.potRaw = clamped;
  const voltage = (clamped / 1023) * 5.0;
  potEl.value = clamped;
  potSlider.value = String(clamped);
  potVoltEl.textContent = `${voltage.toFixed(2)} V`;
  potAdcEl.textContent = String(clamped);
  runner.setAnalogVoltage(config.potPin, voltage);
}

function renderWiringLegend(): void {
  const items: Array<{ label: string; color: string }> = [
    { label: 'D13→板载L', color: '#f59e0b' },
  ];
  const ledColors = ['#ef4444', '#eab308', '#22c55e'];
  const ledNames = ['红LED', '黄LED', '绿LED'];
  config.leds.forEach((p, i) => {
    if (p !== 'NONE') items.push({ label: `${p}→${ledNames[i]}`, color: ledColors[i] });
  });
  config.buttons.forEach((b, i) => {
    if (b.pin !== 'NONE') items.push({ label: `${b.pin}→按键${i + 1}`, color: i === 0 ? '#dc2626' : '#2563eb' });
  });
  items.push({ label: `${config.potPin}→电位器`, color: '#0284c7' });
  if (config.servoPin !== 'NONE') items.push({ label: `${config.servoPin}→舵机`, color: '#7c3aed' });
  if (config.buzzerPin !== 'NONE') items.push({ label: `${config.buzzerPin}→蜂鸣器`, color: '#ea580c' });
  items.push({ label: 'A4/A5→LCD(0x27)', color: '#15803d' });

  wiringBadgesEl.innerHTML = '';
  for (const item of items) {
    const pill = document.createElement('span');
    pill.className = 'wire-pill';
    const dot = document.createElement('span');
    dot.className = 'wire-dot';
    dot.style.backgroundColor = item.color;
    pill.append(dot, document.createTextNode(item.label));
    wiringBadgesEl.appendChild(pill);
  }
}

// ---- Render Frame Updates ----
function renderLcd(state: LCD1602State): void {
  lcdEl.characters = state.characters;
  lcdEl.backlight = state.backlight;
  lcdEl.cursor = state.cursor;
  lcdEl.blink = state.blink;
  lcdEl.cursorX = state.cursorX;
  lcdEl.cursorY = state.cursorY;

  if (state.activeAddress !== null) {
    const hexAddr = `0x${state.activeAddress.toString(16).toUpperCase()}`;
    lcdStatusEl.textContent = `I2C 已连接 (${hexAddr}) · 背光 ${state.backlight ? '开' : '关'}`;
  } else {
    lcdStatusEl.textContent = '等待 I2C 数据（支持 LiquidCrystal_I2C 0x27/0x3F）';
  }
}

function renderFrame(pins: Record<UnoPinName, PinMetrics>, stats: RunnerStats): void {
  // 1. Telemetry & Run button
  statusDot.className = stats.running ? 'dot dot-running' : 'dot dot-paused';
  statState.textContent = stats.running ? '运行中' : '已暂停';
  statTime.textContent = `${(stats.simTimeMs / 1000).toFixed(2)} s`;
  statSpeed.textContent = `${stats.speedPercent}%`;
  runIcon.textContent = stats.running ? '⏸' : '▶';
  runLabel.textContent = stats.running ? '暂停' : '运行';

  // 2. Arduino Uno Onboard LEDs
  unoEl.ledPower = true;
  const d13 = pins.D13;
  unoEl.led13 = d13.state === PinState.High || d13.dutyCycle > 0.15;
  unoEl.ledTX = stats.txActive;
  unoEl.ledRX = stats.rxActive;

  // 3. External LEDs (with PWM brightness)
  config.leds.forEach((pinName, i) => {
    const led = ledEls[i];
    const tag = ledValTags[i];
    if (pinName === 'NONE') {
      led.value = false;
      led.brightness = 0;
      tag.textContent = '禁用';
      tag.classList.remove('active');
      return;
    }
    const m = pins[pinName];
    const isOutput = m.state === PinState.High || m.state === PinState.Low;
    const duty = isOutput ? m.dutyCycle : 0;
    led.value = duty > 0.015;
    led.brightness = duty;

    if (!isOutput) {
      tag.textContent = '高阻(IN)';
      tag.classList.remove('active');
    } else if (duty > 0.02 && duty < 0.98) {
      tag.textContent = `PWM ${Math.round(duty * 100)}%`;
      tag.classList.add('active');
    } else if (duty >= 0.98) {
      tag.textContent = 'HIGH';
      tag.classList.add('active');
    } else {
      tag.textContent = 'LOW';
      tag.classList.remove('active');
    }
  });

  // 4. Servo
  if (config.servoPin === 'NONE') {
    servoPulseEl.textContent = '已禁用';
  } else {
    const sm = pins[config.servoPin];
    if (sm.servoAngle !== null && sm.servoPulseUs !== null) {
      servoEl.angle = sm.servoAngle;
      servoAngleEl.textContent = String(sm.servoAngle);
      servoPulseEl.textContent = `脉宽 ${sm.servoPulseUs} µs`;
    } else if (!stats.running) {
      servoPulseEl.textContent = '仿真已暂停';
    } else {
      servoPulseEl.textContent = '等待 50Hz 脉宽信号...';
    }
  }

  // 5. Buzzer
  if (config.buzzerPin === 'NONE' || !stats.running) {
    buzzerEl.hasSignal = false;
    buzzerAudio.stop();
    buzzerFreqEl.textContent = config.buzzerPin === 'NONE' ? '已禁用' : '静音';
  } else {
    const bm = pins[config.buzzerPin];
    const freq = bm.frequencyHz;
    if (freq >= 30 && freq <= 12000) {
      buzzerEl.hasSignal = true;
      buzzerAudio.setFrequency(freq);
      buzzerFreqEl.textContent = `${freq} Hz`;
    } else {
      buzzerEl.hasSignal = false;
      buzzerAudio.stop();
      buzzerFreqEl.textContent = '静音';
    }
  }

  // 6. Serial Monitor Output & Baud Rate
  const baudInfo = formatBaudRate(stats.baudRate);
  serialBaudEl.textContent = baudInfo.label;
  serialBaudEl.title = baudInfo.title;
  if (serialBuffer !== lastSerialRender) {
    lastSerialRender = serialBuffer;
    serialOutputEl.textContent = serialBuffer;
    if (chkAutoscroll.checked) {
      serialOutputEl.scrollTop = serialOutputEl.scrollHeight;
    }
  }

  // 7. Full GPIO Pin Table
  for (const spec of UNO_PINS) {
    const row = pinRowElements.get(spec.name);
    if (!row) continue;
    const m = pins[spec.name];

    if (m.state === PinState.High || m.state === PinState.Low) {
      row.modeEl.textContent = 'OUT';
      row.modeEl.className = 'pin-mode out';
      if (m.dutyCycle > 0.02 && m.dutyCycle < 0.98) {
        row.stateEl.textContent = `PWM ${Math.round(m.dutyCycle * 100)}%`;
        row.stateEl.className = 'pin-state pwm';
      } else if (m.dutyCycle >= 0.98) {
        row.stateEl.textContent = 'HIGH';
        row.stateEl.className = 'pin-state high';
      } else {
        row.stateEl.textContent = 'LOW';
        row.stateEl.className = 'pin-state low';
      }
    } else {
      const isPu = m.state === PinState.InputPullUp;
      row.modeEl.textContent = isPu ? 'IN_PU' : 'IN';
      row.modeEl.className = isPu ? 'pin-mode pu' : 'pin-mode';
      if (m.analogVoltage !== undefined && spec.name === config.potPin) {
        row.stateEl.textContent = `${m.analogVoltage.toFixed(2)}V`;
        row.stateEl.className = 'pin-state pwm';
      } else {
        row.stateEl.textContent = m.level ? 'HIGH' : 'LOW';
        row.stateEl.className = m.level ? 'pin-state high' : 'pin-state low';
      }
    }
  }
}

// ---- Firmware Loading ----
function showNotice(kind: 'error' | 'warning' | 'info' | null, message = ''): void {
  if (!kind || !message) {
    noticeBanner.hidden = true;
    return;
  }
  noticeBanner.className = `notice-banner ${kind}`;
  noticeBanner.textContent = message;
  noticeBanner.hidden = false;
}

function clearSerial(): void {
  serialBuffer = '';
  lastSerialRender = '';
  serialAtLineStart = true;
  serialOutputEl.textContent = '';
}

function loadFirmwareHex(name: string, hexContent: string, demo: DemoFirmware | null = null, autoStart = true): void {
  try {
    buzzerAudio.stop();
    const parsed = runner.loadHex(hexContent);
    activeDemo = demo;
    clearSerial();
    syncButtonHardwareToRunner();
    syncPotentiometer(config.potRaw);

    firmwareNameEl.textContent = name;
    const pct = ((parsed.bytesLoaded / 32768) * 100).toFixed(1);
    firmwareMetaEl.textContent = `(${parsed.bytesLoaded} 字节 · Flash 占用 ${pct}%)`;
    btnViewIno.hidden = !demo;

    // Highlight active demo button
    for (const btn of demoButtonsWrap.querySelectorAll<HTMLButtonElement>('.demo-chip')) {
      btn.classList.toggle('active', demo !== null && btn.dataset.demoId === demo.id);
    }

    if (parsed.warnings.length > 0) {
      showNotice('warning', `提示：${parsed.warnings.join('；')}`);
    } else if (!demo) {
      showNotice('info', `已成功烧录 ${name}（${parsed.bytesLoaded} 字节），开始执行 ATmega328P 指令仿真。`);
    } else {
      showNotice(null);
    }

    if (autoStart) {
      runner.start();
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showNotice('error', `无法加载 .hex 文件：${msg}`);
  }
}

// ---- Bind Events ----
function bindEvents(): void {
  // Unlock WebAudio on first user interaction
  const unlockAudio = () => buzzerAudio.unlock();
  window.addEventListener('pointerdown', unlockAudio, { once: true });
  window.addEventListener('keydown', unlockAudio, { once: true });

  // Run / Pause / Reset
  btnToggleRun.addEventListener('click', () => {
    buzzerAudio.unlock();
    if (runner.isRunning()) {
      runner.pause();
      buzzerAudio.stop();
    } else {
      runner.start();
    }
  });

  btnReset.addEventListener('click', () => {
    buzzerAudio.stop();
    clearSerial();
    runner.reset();
    syncButtonHardwareToRunner();
    syncPotentiometer(config.potRaw);
  });

  // Onboard Arduino Uno Reset Button
  unoEl.addEventListener('button-press', (e) => {
    const ce = e as CustomEvent;
    if (ce.detail === 'reset') {
      buzzerAudio.stop();
      clearSerial();
      runner.reset();
      syncButtonHardwareToRunner();
      syncPotentiometer(config.potRaw);
    }
  });

  // File Picker
  btnLoadFile.addEventListener('click', () => hexFileInput.click());
  hexFileInput.addEventListener('change', async () => {
    const file = hexFileInput.files?.[0];
    if (!file) return;
    const text = await file.text();
    loadFirmwareHex(file.name, text, null, true);
    hexFileInput.value = '';
  });

  // Drag & Drop anywhere
  let dragCounter = 0;
  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragCounter++;
    dropOverlay.hidden = false;
  });
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    dragCounter = Math.max(0, dragCounter - 1);
    if (dragCounter === 0) dropOverlay.hidden = true;
  });
  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    dragCounter = 0;
    dropOverlay.hidden = true;
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    const text = await file.text();
    loadFirmwareHex(file.name, text, null, true);
  });

  // LED Pin Selectors
  ledSelects.forEach((sel, idx) => {
    sel.addEventListener('change', () => {
      config.leds[idx] = sel.value as OptionalPin;
      renderWiringLegend();
    });
  });

  // Pushbuttons (with minimum 45ms pulse floor so ultra-fast taps are never missed by firmware loops)
  const btnPressTimes = [0, 0];
  const btnReleaseTimers: Array<number | null> = [null, null];

  btnHwEls.forEach((btnEl, idx) => {
    btnEl.addEventListener('button-press', () => {
      if (btnReleaseTimers[idx] !== null) {
        window.clearTimeout(btnReleaseTimers[idx]!);
        btnReleaseTimers[idx] = null;
      }
      btnPressTimes[idx] = performance.now();
      config.buttons[idx].pressed = true;
      syncButtonHardwareToRunner();
    });
    btnEl.addEventListener('button-release', () => {
      const elapsed = performance.now() - btnPressTimes[idx];
      const remaining = Math.max(0, 45 - elapsed);
      if (remaining === 0) {
        config.buttons[idx].pressed = false;
        syncButtonHardwareToRunner();
      } else {
        btnReleaseTimers[idx] = window.setTimeout(() => {
          btnReleaseTimers[idx] = null;
          config.buttons[idx].pressed = false;
          syncButtonHardwareToRunner();
        }, remaining);
      }
    });
  });

  btnPinSelects.forEach((sel, idx) => {
    sel.addEventListener('change', () => {
      config.buttons[idx].pin = sel.value as OptionalPin;
      syncButtonHardwareToRunner();
      renderWiringLegend();
    });
  });

  btnModeSelects.forEach((sel, idx) => {
    sel.addEventListener('change', () => {
      config.buttons[idx].mode = sel.value as ButtonMode;
      syncButtonHardwareToRunner();
    });
  });

  // Potentiometer
  potEl.addEventListener('input', () => {
    syncPotentiometer(Number(potEl.value));
  });
  potSlider.addEventListener('input', () => {
    syncPotentiometer(Number(potSlider.value));
  });
  potPinSelect.addEventListener('change', () => {
    // Reset old channel to 0V, move voltage to new channel
    runner.setAnalogVoltage(config.potPin, 0);
    config.potPin = potPinSelect.value as AnalogChannelName;
    syncPotentiometer(config.potRaw);
    renderWiringLegend();
  });

  // Servo
  servoPinSelect.addEventListener('change', () => {
    config.servoPin = servoPinSelect.value as OptionalPin;
    renderWiringLegend();
  });

  // Buzzer
  buzzerPinSelect.addEventListener('change', () => {
    config.buzzerPin = buzzerPinSelect.value as OptionalPin;
    buzzerAudio.stop();
    renderWiringLegend();
  });

  btnMute.addEventListener('click', () => {
    const nextMuted = !buzzerAudio.isMuted();
    buzzerAudio.setMuted(nextMuted);
    btnMute.textContent = nextMuted ? '🔇 已静音' : '🔊 有声';
  });

  // LCD theme toggle
  let lcdBlue = false;
  btnLcdTheme.addEventListener('click', () => {
    lcdBlue = !lcdBlue;
    lcdEl.background = lcdBlue ? 'blue' : 'green';
    lcdEl.color = lcdBlue ? 'white' : 'black';
    btnLcdTheme.textContent = lcdBlue ? '切换绿屏' : '切换蓝屏';
  });

  // Serial Monitor Send & Clear
  serialForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = serialInput.value;
    if (!raw && serialEol.value === 'none') return;
    let payload = raw;
    if (serialEol.value === 'lf') payload += '\n';
    else if (serialEol.value === 'crlf') payload += '\r\n';
    runner.sendSerialText(payload);
    serialInput.value = '';
  });

  btnClearSerial.addEventListener('click', clearSerial);

  // Modals
  const openModal = (id: string) => {
    $(id).hidden = false;
  };
  const closeModal = (id: string) => {
    $(id).hidden = true;
  };

  btnGuide.addEventListener('click', () => openModal('modal-guide'));
  btnPasteHex.addEventListener('click', () => {
    openModal('modal-paste');
    pasteTextarea.focus();
  });

  btnConfirmPaste.addEventListener('click', () => {
    const hex = pasteTextarea.value.trim();
    if (!hex) return;
    closeModal('modal-paste');
    loadFirmwareHex('粘贴的固件.hex', hex, null, true);
  });

  btnViewIno.addEventListener('click', () => {
    if (!activeDemo) return;
    modalInoTitle.textContent = `${activeDemo.title} — 参考 Arduino 代码 (.ino)`;
    modalInoCode.textContent = activeDemo.inoReference;
    openModal('modal-ino');
  });

  btnCopyIno.addEventListener('click', async () => {
    if (!activeDemo) return;
    try {
      await navigator.clipboard.writeText(activeDemo.inoReference);
      btnCopyIno.textContent = '已复制 ✓';
      setTimeout(() => {
        btnCopyIno.textContent = '复制代码';
      }, 1500);
    } catch {
      btnCopyIno.textContent = '请手动选中复制';
    }
  });

  document.querySelectorAll<HTMLElement>('[data-close]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = el.dataset.close;
      if (target) closeModal(target);
    });
  });

  document.querySelectorAll<HTMLElement>('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.hidden = true;
    });
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll<HTMLElement>('.modal-backdrop').forEach((m) => (m.hidden = true));
    }
  });
}

// ---- Initialize Built-in Demo Buttons ----
function initDemoButtons(): void {
  demoButtonsWrap.innerHTML = '';
  for (const demo of DEMO_FIRMWARES) {
    const btn = document.createElement('button');
    btn.className = 'demo-chip';
    btn.dataset.demoId = demo.id;
    btn.textContent = demo.shortTitle;
    btn.title = demo.description;
    btn.addEventListener('click', () => {
      buzzerAudio.unlock();
      loadFirmwareHex(demo.title, demo.hex, demo, true);
    });
    demoButtonsWrap.appendChild(btn);
  }
}

// ---- Bootstrap ----
function init(): void {
  ledSelects.forEach((sel, i) => populateDigitalSelect(sel, config.leds[i]));
  btnPinSelects.forEach((sel, i) => populateDigitalSelect(sel, config.buttons[i].pin));
  populateAnalogSelect(potPinSelect, config.potPin);
  populateDigitalSelect(servoPinSelect, config.servoPin);
  populateDigitalSelect(buzzerPinSelect, config.buzzerPin);

  initPinMonitorTable();
  initDemoButtons();
  bindEvents();
  renderWiringLegend();
  syncPotentiometer(config.potRaw);

  // Load Demo 1 on startup and begin running immediately so students see live hardware right away
  const firstDemo = DEMO_FIRMWARES[0];
  loadFirmwareHex(firstDemo.title, firstDemo.hex, firstDemo, true);
}

init();
