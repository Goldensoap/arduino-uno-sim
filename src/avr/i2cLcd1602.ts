import { AVRTWI, type TWIEventHandler } from 'avr8js';

/**
 * Emulates an I2C PCF8574 backpack connected to an HD44780 16x2 character LCD.
 * Compatible with Arduino LiquidCrystal_I2C (addresses 0x27 and 0x3F).
 *
 * PCF8574 bit mapping (standard backpack):
 *  bit 0: RS (0 = command, 1 = data)
 *  bit 1: RW (0 = write, 1 = read)
 *  bit 2: E  (enable strobe on falling edge)
 *  bit 3: BL (backlight)
 *  bit 4..7: D4..D7 (4-bit data bus)
 */

export interface LCD1602State {
  characters: Uint8Array;
  backlight: boolean;
  displayOn: boolean;
  cursor: boolean;
  blink: boolean;
  cursorX: number;
  cursorY: number;
  cgram: Uint8Array;
  activeAddress: number | null;
}

const DDRAM_SIZE = 128;
const CGRAM_SIZE = 64;

export class I2CLcd1602Controller implements TWIEventHandler {
  private readonly twi: AVRTWI;
  private readonly supportedAddresses: Set<number>;

  private selectedAddr: number | null = null;
  private ddram = new Uint8Array(DDRAM_SIZE);
  private cgram = new Uint8Array(CGRAM_SIZE);
  private addressCounter = 0;
  private inCgram = false;
  private shiftOffset = 0;

  private displayOn = true;
  private cursorOn = false;
  private blinkOn = false;
  private backlightOn = true;
  private incrementMode = true;
  private fourBitMode = false;

  private lastByte = 0;
  private waitingLowNibble = false;
  private highNibble = 0;
  private activeAddress: number | null = null;

  public onUpdate: ((state: LCD1602State) => void) | null = null;

  constructor(twi: AVRTWI, addresses: number[] = [0x27, 0x3f]) {
    this.twi = twi;
    this.supportedAddresses = new Set(addresses);
    this.reset();
  }

  public reset(): void {
    this.selectedAddr = null;
    this.ddram.fill(0x20);
    this.cgram.fill(0);
    this.addressCounter = 0;
    this.inCgram = false;
    this.shiftOffset = 0;
    this.displayOn = true;
    this.cursorOn = false;
    this.blinkOn = false;
    this.backlightOn = true;
    this.incrementMode = true;
    this.fourBitMode = false;
    this.lastByte = 0;
    this.waitingLowNibble = false;
    this.highNibble = 0;
    this.activeAddress = null;
    this.notify();
  }

  public start(): void {
    this.twi.completeStart();
  }

  public stop(): void {
    this.selectedAddr = null;
    this.twi.completeStop();
  }

  public connectToSlave(addr: number, _write: boolean): void {
    if (this.supportedAddresses.has(addr)) {
      this.selectedAddr = addr;
      this.activeAddress = addr;
      this.twi.completeConnect(true);
    } else {
      this.selectedAddr = null;
      this.twi.completeConnect(false);
    }
  }

  public writeByte(value: number): void {
    if (this.selectedAddr === null) {
      this.twi.completeWrite(false);
      return;
    }

    const prevE = (this.lastByte & 0x04) !== 0;
    const currE = (value & 0x04) !== 0;
    const newBacklight = (value & 0x08) !== 0;
    const backlightChanged = newBacklight !== this.backlightOn;
    this.backlightOn = newBacklight;

    // HD44780 latches data on the falling edge of E (1 -> 0)
    if (prevE && !currE) {
      const rs = (this.lastByte & 0x01) !== 0;
      const rw = (this.lastByte & 0x02) !== 0;
      const nibble = (this.lastByte >> 4) & 0x0f;

      if (!rw) {
        this.processNibble(rs, nibble);
      }
    } else if (backlightChanged) {
      this.notify();
    }

    this.lastByte = value;
    this.twi.completeWrite(true);
  }

  public readByte(): void {
    if (this.selectedAddr === null) {
      this.twi.completeRead(0xff);
      return;
    }
    this.twi.completeRead(this.lastByte);
  }

  private processNibble(rs: boolean, nibble: number): void {
    if (!this.fourBitMode) {
      // Standard HD44780 4-bit entry sequence:
      // 0x3, 0x3, 0x3 (stay 8-bit) -> 0x2 (switch to 4-bit)
      if (!rs && nibble === 0x02) {
        this.fourBitMode = true;
        this.waitingLowNibble = false;
      }
      return;
    }

    if (!this.waitingLowNibble) {
      this.highNibble = nibble;
      this.waitingLowNibble = true;
    } else {
      const byte = ((this.highNibble & 0x0f) << 4) | (nibble & 0x0f);
      this.waitingLowNibble = false;
      if (rs) {
        this.writeData(byte);
      } else {
        this.executeCommand(byte);
      }
      this.notify();
    }
  }

  private executeCommand(cmd: number): void {
    if (cmd === 0x01) {
      // Clear display
      this.ddram.fill(0x20);
      this.addressCounter = 0;
      this.inCgram = false;
      this.shiftOffset = 0;
      return;
    }
    if ((cmd & 0xfe) === 0x02) {
      // Return home
      this.addressCounter = 0;
      this.inCgram = false;
      this.shiftOffset = 0;
      return;
    }
    if ((cmd & 0xfc) === 0x04) {
      // Entry mode set
      this.incrementMode = (cmd & 0x02) !== 0;
      return;
    }
    if ((cmd & 0xf8) === 0x08) {
      // Display on/off control
      this.displayOn = (cmd & 0x04) !== 0;
      this.cursorOn = (cmd & 0x02) !== 0;
      this.blinkOn = (cmd & 0x01) !== 0;
      return;
    }
    if ((cmd & 0xf0) === 0x10) {
      // Cursor or display shift
      const shiftDisplay = (cmd & 0x08) !== 0;
      const shiftRight = (cmd & 0x04) !== 0;
      if (shiftDisplay) {
        this.shiftOffset = (this.shiftOffset + (shiftRight ? -1 : 1) + 40) % 40;
      } else {
        this.addressCounter = (this.addressCounter + (shiftRight ? 1 : -1) + DDRAM_SIZE) % DDRAM_SIZE;
      }
      return;
    }
    if ((cmd & 0xe0) === 0x20) {
      // Function set
      this.fourBitMode = (cmd & 0x10) === 0;
      return;
    }
    if ((cmd & 0xc0) === 0x40) {
      // Set CGRAM address
      this.inCgram = true;
      this.addressCounter = cmd & 0x3f;
      return;
    }
    if ((cmd & 0x80) === 0x80) {
      // Set DDRAM address
      this.inCgram = false;
      this.addressCounter = cmd & 0x7f;
    }
  }

  private writeData(byte: number): void {
    if (this.inCgram) {
      this.cgram[this.addressCounter & 0x3f] = byte;
      this.addressCounter = (this.addressCounter + (this.incrementMode ? 1 : -1) + CGRAM_SIZE) % CGRAM_SIZE;
    } else {
      this.ddram[this.addressCounter & 0x7f] = byte;
      this.addressCounter = (this.addressCounter + (this.incrementMode ? 1 : -1) + DDRAM_SIZE) % DDRAM_SIZE;
    }
  }

  public getState(): LCD1602State {
    const characters = new Uint8Array(32);
    if (this.displayOn) {
      for (let col = 0; col < 16; col++) {
        const line0Idx = (col + this.shiftOffset) % 40;
        const line1Idx = 0x40 + ((col + this.shiftOffset) % 40);
        characters[col] = this.ddram[line0Idx];
        characters[16 + col] = this.ddram[line1Idx];
      }
    } else {
      characters.fill(0x20);
    }

    let cursorX = 0;
    let cursorY = 0;
    if (!this.inCgram) {
      if (this.addressCounter >= 0x40) {
        cursorY = 1;
        cursorX = (this.addressCounter - 0x40 - this.shiftOffset + 40) % 40;
      } else {
        cursorY = 0;
        cursorX = (this.addressCounter - this.shiftOffset + 40) % 40;
      }
    }

    return {
      characters,
      backlight: this.backlightOn,
      displayOn: this.displayOn,
      cursor: this.displayOn && this.cursorOn,
      blink: this.displayOn && this.blinkOn,
      cursorX,
      cursorY,
      cgram: this.cgram,
      activeAddress: this.activeAddress,
    };
  }

  private notify(): void {
    if (this.onUpdate) {
      this.onUpdate(this.getState());
    }
  }
}
