import {
  AVRADC,
  AVRClock,
  AVREEPROM,
  AVRIOPort,
  AVRSPI,
  AVRTimer,
  AVRTWI,
  AVRUSART,
  AVRWatchdog,
  CPU,
  EEPROMMemoryBackend,
  PinState,
  adcConfig,
  avrInstruction,
  clockConfig,
  eepromConfig,
  portBConfig,
  portCConfig,
  portDConfig,
  spiConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  twiConfig,
  usart0Config,
  watchdogConfig,
} from 'avr8js';
import { I2CLcd1602Controller, type LCD1602State } from './i2cLcd1602.ts';
import { ATMEGA328P_FLASH_BYTES, type ParsedHexResult, parseIntelHex } from './intelHex.ts';
import { type AnalogChannelName, type PortId, UNO_PINS, UNO_PIN_MAP, type UnoPinName } from './pinMap.ts';

export const UNO_CLOCK_HZ = 16_000_000;
const ATMEGA328P_SRAM_BYTES = 2048;
const ATMEGA328P_EEPROM_BYTES = 1024;

export interface PinMetrics {
  name: UnoPinName;
  state: PinState;
  /** True if pin is logically high (either driven HIGH, InputPullUp without external pull-down, or external input HIGH) */
  level: boolean;
  /** 0.0 .. 1.0 duty cycle averaged over recent frame window */
  dutyCycle: number;
  /** Detected toggle frequency in Hz (0 if steady) */
  frequencyHz: number;
  /** Last valid servo pulse width in microseconds (null if no recent 400..2600us pulse) */
  servoPulseUs: number | null;
  /** Mapped servo angle 0..180 (null if no recent servo signal) */
  servoAngle: number | null;
  /** Analog channel voltage (0..5V) for A0..A5 */
  analogVoltage?: number;
}

export interface RunnerStats {
  running: boolean;
  cycles: number;
  simTimeMs: number;
  speedPercent: number;
  baudRate: number;
  txActive: boolean;
  rxActive: boolean;
}

interface InternalPinTracker {
  isHigh: boolean;
  lastTransitionCycle: number;
  highCyclesInWindow: number;
  windowStartCycle: number;
  lastRisingCycle: number | null;
  lastPulseHighUs: number | null;
  lastPulseCycle: number;
  periodCyclesAccum: number;
  periodCount: number;
  lastFreqHz: number;
  lastDutyCycle: number;
}

export interface ArduinoRunnerCallbacks {
  onSerialByte?: (byte: number) => void;
  onLcdUpdate?: (state: LCD1602State) => void;
  onFrame?: (pins: Record<UnoPinName, PinMetrics>, stats: RunnerStats) => void;
}

export class ArduinoUnoRunner {
  public cpu!: CPU;
  public clock!: AVRClock;
  public portB!: AVRIOPort;
  public portC!: AVRIOPort;
  public portD!: AVRIOPort;
  public timer0!: AVRTimer;
  public timer1!: AVRTimer;
  public timer2!: AVRTimer;
  public usart!: AVRUSART;
  public adc!: AVRADC;
  public twi!: AVRTWI;
  public spi!: AVRSPI;
  public eeprom!: AVREEPROM;
  public watchdog!: AVRWatchdog;
  public lcd!: I2CLcd1602Controller;

  private flashBytes: Uint8Array = new Uint8Array(ATMEGA328P_FLASH_BYTES);
  private eepromBackend = new EEPROMMemoryBackend(ATMEGA328P_EEPROM_BYTES);
  private callbacks: ArduinoRunnerCallbacks;

  private running = false;
  private rafId: number | null = null;
  private lastWallTimeMs = 0;
  private cycleBudget = 0;
  private speedPercent = 0;
  private speedSamplesCycles = 0;
  private speedSampleWallStart = 0;

  private txLastCycle = -1_000_000;
  private rxLastCycle = -1_000_000;
  private rxQueue: number[] = [];

  private externalInputs = new Map<UnoPinName, boolean>();
  private analogVoltages: Record<AnalogChannelName, number> = {
    A0: 2.5,
    A1: 0,
    A2: 0,
    A3: 0,
    A4: 0,
    A5: 0,
  };

  private trackers!: Record<UnoPinName, InternalPinTracker>;

  constructor(callbacks: ArduinoRunnerCallbacks = {}) {
    this.callbacks = callbacks;
    this.rebuildCpu();
  }

  public loadHex(hexContent: string): ParsedHexResult {
    const parsed = parseIntelHex(hexContent);
    this.flashBytes = parsed.flashBytes;
    const wasRunning = this.running;
    this.pause();
    this.rebuildCpu();
    if (wasRunning) {
      this.start();
    } else {
      this.emitFrame();
    }
    return parsed;
  }

  public reset(): void {
    const wasRunning = this.running;
    this.pause();
    this.rebuildCpu();
    if (wasRunning) {
      this.start();
    } else {
      this.emitFrame();
    }
  }

  private rebuildCpu(): void {
    const flashCopy = new Uint8Array(this.flashBytes);
    const progMem = new Uint16Array(flashCopy.buffer);

    this.cpu = new CPU(progMem, ATMEGA328P_SRAM_BYTES);
    this.clock = new AVRClock(this.cpu, UNO_CLOCK_HZ, clockConfig);
    this.portB = new AVRIOPort(this.cpu, portBConfig);
    this.portC = new AVRIOPort(this.cpu, portCConfig);
    this.portD = new AVRIOPort(this.cpu, portDConfig);
    this.timer0 = new AVRTimer(this.cpu, timer0Config);
    this.timer1 = new AVRTimer(this.cpu, timer1Config);
    this.timer2 = new AVRTimer(this.cpu, timer2Config);
    this.usart = new AVRUSART(this.cpu, usart0Config, UNO_CLOCK_HZ);
    this.adc = new AVRADC(this.cpu, adcConfig);
    this.twi = new AVRTWI(this.cpu, twiConfig, UNO_CLOCK_HZ);
    this.spi = new AVRSPI(this.cpu, spiConfig, UNO_CLOCK_HZ);
    this.eeprom = new AVREEPROM(this.cpu, this.eepromBackend, eepromConfig);
    this.watchdog = new AVRWatchdog(this.cpu, watchdogConfig, this.clock);

    this.lcd = new I2CLcd1602Controller(this.twi, [0x27, 0x3f]);
    this.lcd.onUpdate = (state) => {
      this.callbacks.onLcdUpdate?.(state);
    };
    this.twi.eventHandler = this.lcd;

    this.rxQueue = [];
    this.txLastCycle = -1_000_000;
    this.rxLastCycle = -1_000_000;
    this.cycleBudget = 0;
    this.speedPercent = 0;
    this.speedSamplesCycles = 0;
    this.speedSampleWallStart = typeof performance !== 'undefined' ? performance.now() : 0;

    this.usart.onByteTransmit = (byte: number) => {
      this.txLastCycle = this.cpu.cycles;
      this.callbacks.onSerialByte?.(byte);
    };

    // Reapply analog channel voltages
    for (let ch = 0; ch < 6; ch++) {
      const name = `A${ch}` as AnalogChannelName;
      this.adc.channelValues[ch] = this.analogVoltages[name];
    }

    // Initialize pin trackers
    this.trackers = {} as Record<UnoPinName, InternalPinTracker>;
    for (const spec of UNO_PINS) {
      this.trackers[spec.name] = {
        isHigh: false,
        lastTransitionCycle: 0,
        highCyclesInWindow: 0,
        windowStartCycle: 0,
        lastRisingCycle: null,
        lastPulseHighUs: null,
        lastPulseCycle: -1_000_000,
        periodCyclesAccum: 0,
        periodCount: 0,
        lastFreqHz: 0,
        lastDutyCycle: 0,
      };
    }

    // Attach GPIO listeners for accurate cycle-level edge tracking & internal pull-up reflection
    const attachPort = (portId: PortId, port: AVRIOPort) => {
      const pinsOnPort = UNO_PINS.filter((p) => p.port === portId);
      port.addListener(() => {
        const now = this.cpu.cycles;
        for (const pin of pinsOnPort) {
          const st = port.pinState(pin.bit);
          // If no external circuit is driving this pin, reflect ATmega328P internal pull-up to PINx
          if (!this.externalInputs.has(pin.name)) {
            if (st === PinState.InputPullUp) {
              port.setPin(pin.bit, true);
            } else if (st === PinState.Input) {
              port.setPin(pin.bit, false);
            }
          }
          const nextHigh = this.resolveLogicalLevel(pin.name, st);
          this.recordPinEdge(pin.name, nextHigh, now);
        }
      });
    };

    attachPort('B', this.portB);
    attachPort('C', this.portC);
    attachPort('D', this.portD);

    // Reapply any external digital inputs (e.g., buttons currently held or pull-up state)
    for (const [pinName, value] of this.externalInputs.entries()) {
      this.applyExternalPin(pinName, value);
    }

    this.callbacks.onLcdUpdate?.(this.lcd.getState());
  }

  private getPort(portId: PortId): AVRIOPort {
    if (portId === 'B') return this.portB;
    if (portId === 'C') return this.portC;
    return this.portD;
  }

  private resolveLogicalLevel(pinName: UnoPinName, state: PinState): boolean {
    if (state === PinState.High) return true;
    if (state === PinState.Low) return false;
    if (this.externalInputs.has(pinName)) {
      return this.externalInputs.get(pinName)!;
    }
    return state === PinState.InputPullUp;
  }

  private recordPinEdge(pinName: UnoPinName, nextHigh: boolean, nowCycle: number): void {
    const tr = this.trackers[pinName];
    if (nextHigh === tr.isHigh) return;

    const delta = Math.max(0, nowCycle - tr.lastTransitionCycle);
    if (tr.isHigh) {
      tr.highCyclesInWindow += delta;
    }

    if (nextHigh) {
      // Rising edge
      if (tr.lastRisingCycle !== null) {
        const period = nowCycle - tr.lastRisingCycle;
        if (period > 0 && period < UNO_CLOCK_HZ) {
          tr.periodCyclesAccum += period;
          tr.periodCount++;
        }
      }
      tr.lastRisingCycle = nowCycle;
    } else if (tr.lastRisingCycle !== null) {
      // Falling edge: measure HIGH pulse width in microseconds
      const pulseUs = (nowCycle - tr.lastRisingCycle) / (UNO_CLOCK_HZ / 1_000_000);
      if (pulseUs >= 400 && pulseUs <= 2600) {
        tr.lastPulseHighUs = pulseUs;
        tr.lastPulseCycle = nowCycle;
      }
    }

    tr.isHigh = nextHigh;
    tr.lastTransitionCycle = nowCycle;
  }

  public setExternalPin(pinName: UnoPinName, value: boolean | null): void {
    const spec = UNO_PIN_MAP[pinName];
    const port = this.getPort(spec.port);
    if (value === null) {
      this.externalInputs.delete(pinName);
      const st = port.pinState(spec.bit);
      this.applyExternalPin(pinName, st === PinState.InputPullUp);
    } else {
      this.externalInputs.set(pinName, value);
      this.applyExternalPin(pinName, value);
    }
    const st = port.pinState(spec.bit);
    this.recordPinEdge(pinName, this.resolveLogicalLevel(pinName, st), this.cpu.cycles);
  }

  private applyExternalPin(pinName: UnoPinName, value: boolean): void {
    const spec = UNO_PIN_MAP[pinName];
    const port = this.getPort(spec.port);
    port.setPin(spec.bit, value);
  }

  public setAnalogVoltage(channel: AnalogChannelName, voltage: number): void {
    const clamped = Math.max(0, Math.min(5, voltage));
    this.analogVoltages[channel] = clamped;
    const spec = UNO_PIN_MAP[channel];
    if (spec.analogChannel !== undefined) {
      this.adc.channelValues[spec.analogChannel] = clamped;
    }
  }

  public getAnalogVoltage(channel: AnalogChannelName): number {
    return this.analogVoltages[channel];
  }

  public sendSerialText(text: string): void {
    const encoder = new TextEncoder();
    const bytes = encoder.encode(text);
    for (const b of bytes) {
      this.rxQueue.push(b);
    }
  }

  /** Step simulation synchronously by a target number of CPU cycles (useful for tests & headless stepping) */
  public stepCycles(cyclesToRun: number): void {
    const targetCycle = this.cpu.cycles + cyclesToRun;
    while (this.cpu.cycles < targetCycle) {
      this.pumpSerialRx();
      avrInstruction(this.cpu);
      this.cpu.tick();
    }
  }

  private pumpSerialRx(): void {
    if (this.rxQueue.length === 0) return;
    if (!this.usart.rxEnable || this.usart.rxBusy) return;
    // Wait until firmware has read any pending byte (RXC bit 7 in UCSR0A cleared)
    const rxcPending = (this.cpu.data[usart0Config.UCSRA] & 0x80) !== 0;
    if (rxcPending) return;

    const nextByte = this.rxQueue.shift()!;
    if (this.usart.writeByte(nextByte)) {
      this.rxLastCycle = this.cpu.cycles;
    } else {
      this.rxQueue.unshift(nextByte);
    }
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastWallTimeMs = performance.now();
    this.speedSampleWallStart = this.lastWallTimeMs;
    this.speedSamplesCycles = 0;
    this.cycleBudget = 0;
    this.scheduleFrame();
  }

  public pause(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.emitFrame();
  }

  public isRunning(): boolean {
    return this.running;
  }

  private scheduleFrame(): void {
    this.rafId = requestAnimationFrame((now) => {
      if (!this.running) return;

      const dtMs = Math.min(50, Math.max(1, now - this.lastWallTimeMs));
      this.lastWallTimeMs = now;

      // Target cycles for real-time 16 MHz execution
      this.cycleBudget += (dtMs / 1000) * UNO_CLOCK_HZ;
      // Cap catch-up budget to avoid browser freeze on background tab return
      const maxBudget = UNO_CLOCK_HZ * 0.06;
      if (this.cycleBudget > maxBudget) {
        this.cycleBudget = maxBudget;
      }

      const startCycles = this.cpu.cycles;
      const frameDeadlineMs = performance.now() + 12; // keep UI responsive at 60fps
      const targetCycles = startCycles + Math.floor(this.cycleBudget);

      // Run in chunks of 4096 instructions before checking wall-clock deadline
      while (this.cpu.cycles < targetCycles) {
        const chunkEnd = Math.min(targetCycles, this.cpu.cycles + 4096);
        while (this.cpu.cycles < chunkEnd) {
          this.pumpSerialRx();
          avrInstruction(this.cpu);
          this.cpu.tick();
        }
        if (performance.now() >= frameDeadlineMs) {
          break;
        }
      }

      const executed = this.cpu.cycles - startCycles;
      this.cycleBudget = Math.max(0, this.cycleBudget - executed);
      this.speedSamplesCycles += executed;

      const sampleElapsedMs = now - this.speedSampleWallStart;
      if (sampleElapsedMs >= 250) {
        const expectedCycles = (sampleElapsedMs / 1000) * UNO_CLOCK_HZ;
        this.speedPercent = Math.min(100, Math.round((this.speedSamplesCycles / expectedCycles) * 100));
        this.speedSamplesCycles = 0;
        this.speedSampleWallStart = now;
      }

      this.emitFrame();
      this.scheduleFrame();
    });
  }

  public snapshotPins(): Record<UnoPinName, PinMetrics> {
    const now = this.cpu.cycles;
    const result = {} as Record<UnoPinName, PinMetrics>;

    for (const spec of UNO_PINS) {
      const port = this.getPort(spec.port);
      const state = port.pinState(spec.bit);
      const level = this.resolveLogicalLevel(spec.name, state);
      const tr = this.trackers[spec.name];

      // Close out current window interval
      const windowElapsed = now - tr.windowStartCycle;
      if (windowElapsed > 0) {
        const tailCycles = Math.max(0, now - tr.lastTransitionCycle);
        const totalHigh = tr.highCyclesInWindow + (tr.isHigh ? tailCycles : 0);
        tr.lastDutyCycle = Math.max(0, Math.min(1, totalHigh / windowElapsed));

        if (tr.periodCount > 0) {
          const avgPeriod = tr.periodCyclesAccum / tr.periodCount;
          tr.lastFreqHz = avgPeriod > 0 ? Math.round(UNO_CLOCK_HZ / avgPeriod) : 0;
        } else if (now - tr.lastTransitionCycle > UNO_CLOCK_HZ * 0.08) {
          tr.lastFreqHz = 0;
        }

        // Reset sliding measurement window
        tr.windowStartCycle = now;
        tr.lastTransitionCycle = now;
        tr.highCyclesInWindow = 0;
        tr.periodCyclesAccum = 0;
        tr.periodCount = 0;
      } else {
        tr.lastDutyCycle = level ? 1 : 0;
      }

      // Servo pulse validity window: 120ms (standard servo refresh is 20ms)
      const servoFresh = tr.lastPulseHighUs !== null && now - tr.lastPulseCycle <= UNO_CLOCK_HZ * 0.12;
      let servoPulseUs: number | null = null;
      let servoAngle: number | null = null;
      if (servoFresh && tr.lastPulseHighUs !== null) {
        servoPulseUs = Math.round(tr.lastPulseHighUs);
        // Standard Arduino Servo library maps 544..2400us to 0..180 deg
        const norm = (tr.lastPulseHighUs - 544) / (2400 - 544);
        servoAngle = Math.round(Math.max(0, Math.min(180, norm * 180)));
      }

      const metrics: PinMetrics = {
        name: spec.name,
        state,
        level,
        dutyCycle: tr.lastDutyCycle,
        frequencyHz: tr.lastFreqHz,
        servoPulseUs,
        servoAngle,
      };
      if (spec.analogChannel !== undefined) {
        metrics.analogVoltage = this.analogVoltages[spec.name as AnalogChannelName];
      }
      result[spec.name] = metrics;
    }

    return result;
  }

  public getStats(): RunnerStats {
    const now = this.cpu.cycles;
    const activityWindow = UNO_CLOCK_HZ * 0.08; // 80ms LED persistence
    return {
      running: this.running,
      cycles: now,
      simTimeMs: (now / UNO_CLOCK_HZ) * 1000,
      speedPercent: this.running ? this.speedPercent : 0,
      baudRate: this.usart.txEnable || this.usart.rxEnable ? this.usart.baudRate : 0,
      txActive: now - this.txLastCycle < activityWindow,
      rxActive: now - this.rxLastCycle < activityWindow,
    };
  }

  private emitFrame(): void {
    this.callbacks.onFrame?.(this.snapshotPins(), this.getStats());
  }
}
