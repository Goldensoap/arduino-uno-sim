/**
 * Minimal, exact ATmega328P AVR assembler used to build the 4 built-in Intel HEX demo firmwares.
 * Every generated HEX file is real ATmega328P machine code executed natively by avr8js.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

class AvrAssembler {
  constructor() {
    /** @type {Array<{kind: 'word', val: number} | {kind: 'fixup', op: string, label: string, wordAddr: number, extra?: number}>} */
    this.items = [];
    /** @type {Map<string, number>} word address (PC) */
    this.labels = new Map();
    /** @type {Array<{label: string, bytes: number[]}>} */
    this.strings = [];
  }

  get pc() {
    return this.items.length;
  }

  label(name) {
    if (this.labels.has(name)) throw new Error(`Duplicate label: ${name}`);
    this.labels.set(name, this.pc);
    return this;
  }

  word(w) {
    this.items.push({ kind: 'word', val: w & 0xffff });
    return this;
  }

  addString(label, str) {
    const bytes = Array.from(Buffer.from(str, 'ascii'));
    bytes.push(0); // null terminator
    if (bytes.length % 2 === 1) bytes.push(0); // align to 16-bit word
    this.strings.push({ label, bytes });
    return this;
  }

  // ---- Instructions (ATmega328P Instruction Set Manual) ----
  nop() { return this.word(0x0000); }
  ret() { return this.word(0x9508); }
  reti() { return this.word(0x9518); }
  cli() { return this.word(0x94f8); }
  sei() { return this.word(0x9478); }

  ldi(r, k) {
    if (r < 16 || r > 31) throw new Error(`LDI requires r16..r31, got r${r}`);
    const d = r - 16;
    const K = k & 0xff;
    return this.word(0xe000 | ((K & 0xf0) << 4) | (d << 4) | (K & 0x0f));
  }

  mov(rd, rr) {
    return this.word(0x2c00 | ((rr & 0x10) << 5) | ((rd & 0x1f) << 4) | (rr & 0x0f));
  }

  movw(rd, rr) {
    return this.word(0x0100 | (((rd >> 1) & 0xf) << 4) | ((rr >> 1) & 0xf));
  }

  add(rd, rr) {
    return this.word(0x0c00 | ((rr & 0x10) << 5) | ((rd & 0x1f) << 4) | (rr & 0x0f));
  }

  adc(rd, rr) {
    return this.word(0x1c00 | ((rr & 0x10) << 5) | ((rd & 0x1f) << 4) | (rr & 0x0f));
  }

  sub(rd, rr) {
    return this.word(0x1800 | ((rr & 0x10) << 5) | ((rd & 0x1f) << 4) | (rr & 0x0f));
  }

  subi(r, k) {
    if (r < 16 || r > 31) throw new Error(`SUBI requires r16..r31`);
    const d = r - 16;
    const K = k & 0xff;
    return this.word(0x5000 | ((K & 0xf0) << 4) | (d << 4) | (K & 0x0f));
  }

  sbci(r, k) {
    if (r < 16 || r > 31) throw new Error(`SBCI requires r16..r31`);
    const d = r - 16;
    const K = k & 0xff;
    return this.word(0x4000 | ((K & 0xf0) << 4) | (d << 4) | (K & 0x0f));
  }

  andi(r, k) {
    if (r < 16 || r > 31) throw new Error(`ANDI requires r16..r31`);
    const d = r - 16;
    const K = k & 0xff;
    return this.word(0x7000 | ((K & 0xf0) << 4) | (d << 4) | (K & 0x0f));
  }

  ori(r, k) {
    if (r < 16 || r > 31) throw new Error(`ORI requires r16..r31`);
    const d = r - 16;
    const K = k & 0xff;
    return this.word(0x6000 | ((K & 0xf0) << 4) | (d << 4) | (K & 0x0f));
  }

  eor(rd, rr) {
    return this.word(0x2400 | ((rr & 0x10) << 5) | ((rd & 0x1f) << 4) | (rr & 0x0f));
  }

  and(rd, rr) {
    return this.word(0x2000 | ((rr & 0x10) << 5) | ((rd & 0x1f) << 4) | (rr & 0x0f));
  }

  or(rd, rr) {
    return this.word(0x2800 | ((rr & 0x10) << 5) | ((rd & 0x1f) << 4) | (rr & 0x0f));
  }

  cp(rd, rr) {
    return this.word(0x1400 | ((rr & 0x10) << 5) | ((rd & 0x1f) << 4) | (rr & 0x0f));
  }

  cpi(r, k) {
    if (r < 16 || r > 31) throw new Error(`CPI requires r16..r31`);
    const d = r - 16;
    const K = k & 0xff;
    return this.word(0x3000 | ((K & 0xf0) << 4) | (d << 4) | (K & 0x0f));
  }

  inc(r) { return this.word(0x9403 | ((r & 0x1f) << 4)); }
  dec(r) { return this.word(0x940a | ((r & 0x1f) << 4)); }
  lsr(r) { return this.word(0x9406 | ((r & 0x1f) << 4)); }
  ror(r) { return this.word(0x9407 | ((r & 0x1f) << 4)); }
  lsl(r) { return this.add(r, r); }
  rol(r) { return this.adc(r, r); }
  swap(r) { return this.word(0x9402 | ((r & 0x1f) << 4)); }
  tst(r) { return this.and(r, r); }
  clr(r) { return this.eor(r, r); }

  push(r) { return this.word(0x920f | ((r & 0x1f) << 4)); }
  pop(r) { return this.word(0x900f | ((r & 0x1f) << 4)); }

  sbiw(rPair, k) {
    // rPair in {24, 26, 28, 30}, k in 0..63
    const d = (rPair - 24) >> 1;
    if (d < 0 || d > 3 || k < 0 || k > 63) throw new Error(`Invalid SBIW r${rPair}, ${k}`);
    return this.word(0x9700 | ((k & 0x30) << 2) | (d << 4) | (k & 0x0f));
  }

  adiw(rPair, k) {
    const d = (rPair - 24) >> 1;
    if (d < 0 || d > 3 || k < 0 || k > 63) throw new Error(`Invalid ADIW r${rPair}, ${k}`);
    return this.word(0x9600 | ((k & 0x30) << 2) | (d << 4) | (k & 0x0f));
  }

  // IO address 0x00..0x3F (i.e. data space 0x20..0x5F)
  out(ioAddr, r) {
    const A = ioAddr & 0x3f;
    return this.word(0xb800 | ((A & 0x30) << 5) | ((r & 0x1f) << 4) | (A & 0x0f));
  }

  in_(r, ioAddr) {
    const A = ioAddr & 0x3f;
    return this.word(0xb000 | ((A & 0x30) << 5) | ((r & 0x1f) << 4) | (A & 0x0f));
  }

  sbi(ioAddr, bit) {
    if (ioAddr > 0x1f) throw new Error(`SBI ioAddr must be <= 0x1f, got 0x${ioAddr.toString(16)}`);
    return this.word(0x9a00 | ((ioAddr & 0x1f) << 3) | (bit & 7));
  }

  cbi(ioAddr, bit) {
    if (ioAddr > 0x1f) throw new Error(`CBI ioAddr must be <= 0x1f, got 0x${ioAddr.toString(16)}`);
    return this.word(0x9800 | ((ioAddr & 0x1f) << 3) | (bit & 7));
  }

  sbic(ioAddr, bit) {
    return this.word(0x9900 | ((ioAddr & 0x1f) << 3) | (bit & 7));
  }

  sbis(ioAddr, bit) {
    return this.word(0x9b00 | ((ioAddr & 0x1f) << 3) | (bit & 7));
  }

  sbrs(r, bit) {
    return this.word(0xfe00 | ((r & 0x1f) << 4) | (bit & 7));
  }

  sbrc(r, bit) {
    return this.word(0xfc00 | ((r & 0x1f) << 4) | (bit & 7));
  }

  // Extended data space (0x0000..0xFFFF)
  sts(addr, r) {
    this.word(0x9200 | ((r & 0x1f) << 4));
    this.word(addr & 0xffff);
    return this;
  }

  lds(r, addr) {
    this.word(0x9000 | ((r & 0x1f) << 4));
    this.word(addr & 0xffff);
    return this;
  }

  lpmZPlus(r) {
    return this.word(0x9005 | ((r & 0x1f) << 4));
  }

  rjmp(label) {
    this.items.push({ kind: 'fixup', op: 'rjmp', label, wordAddr: this.pc });
    return this;
  }

  rcall(label) {
    this.items.push({ kind: 'fixup', op: 'rcall', label, wordAddr: this.pc });
    return this;
  }

  brne(label) {
    this.items.push({ kind: 'fixup', op: 'brne', label, wordAddr: this.pc });
    return this;
  }

  breq(label) {
    this.items.push({ kind: 'fixup', op: 'breq', label, wordAddr: this.pc });
    return this;
  }

  brlo(label) {
    this.items.push({ kind: 'fixup', op: 'brlo', label, wordAddr: this.pc });
    return this;
  }

  brsh(label) {
    this.items.push({ kind: 'fixup', op: 'brsh', label, wordAddr: this.pc });
    return this;
  }

  // Load byte address of a flash string label into Z (r30:r31)
  loadZ(label) {
    this.items.push({ kind: 'fixup', op: 'ldi_lo', label, wordAddr: this.pc, extra: 30 });
    this.items.push({ kind: 'fixup', op: 'ldi_hi', label, wordAddr: this.pc, extra: 31 });
    return this;
  }

  // Emit common ATmega328P stack init (SP = 0x08FF)
  initStack() {
    this.ldi(16, 0x08).out(0x3e, 16); // SPH
    this.ldi(16, 0xff).out(0x3d, 16); // SPL
    return this;
  }

  // Emit USART0 9600 8N1 init (16MHz -> UBRR0 = 103)
  initUsart9600() {
    this.ldi(16, 0x00).sts(0xc5, 16); // UBRR0H = 0
    this.ldi(16, 103).sts(0xc4, 16);  // UBRR0L = 103 (9600 baud @ 16MHz)
    this.ldi(16, 0x18).sts(0xc1, 16); // UCSR0B = RXEN0 | TXEN0
    this.ldi(16, 0x06).sts(0xc2, 16); // UCSR0C = 8N1
    return this;
  }

  // Subroutine: uart_tx (sends r16)
  emitUartTx(labelName = 'uart_tx') {
    this.label(labelName);
    this.push(17);
    this.label(`${labelName}_wait`);
    this.lds(17, 0xc0); // UCSR0A
    this.sbrs(17, 5);   // UDRE0
    this.rjmp(`${labelName}_wait`);
    this.sts(0xc6, 16); // UDR0
    this.pop(17);
    this.ret();
    return this;
  }

  // Subroutine: uart_print_z (prints null-terminated flash string at Z)
  emitUartPrintZ(labelName = 'uart_print_z', txLabel = 'uart_tx') {
    this.label(labelName);
    this.push(16);
    this.label(`${labelName}_loop`);
    this.lpmZPlus(16);
    this.tst(16);
    this.breq(`${labelName}_done`);
    this.rcall(txLabel);
    this.rjmp(`${labelName}_loop`);
    this.label(`${labelName}_done`);
    this.pop(16);
    this.ret();
    return this;
  }

  // Subroutine: delay_ms (delay ~r24 milliseconds @ 16MHz; r24 preserved=0 on exit)
  // Inner loop: 4000 iterations * 4 cycles = 16000 cycles = 1.000 ms
  emitDelayMs(labelName = 'delay_ms') {
    this.label(labelName);
    this.push(24).push(25).push(26).push(27);
    this.label(`${labelName}_outer`);
    this.tst(24);
    this.breq(`${labelName}_done`);
    this.ldi(26, 0xa0); // 4000 = 0x0FA0
    this.ldi(27, 0x0f);
    this.label(`${labelName}_inner`);
    this.sbiw(26, 1);   // 2 cycles
    this.brne(`${labelName}_inner`); // 2 cycles
    this.dec(24);
    this.rjmp(`${labelName}_outer`);
    this.label(`${labelName}_done`);
    this.pop(27).pop(26).pop(25).pop(24);
    this.ret();
    return this;
  }

  // Subroutine: print_u16 (prints unsigned 16-bit number in r25:r24 in decimal via uart_tx)
  emitPrintU16(labelName = 'print_u16', txLabel = 'uart_tx') {
    this.label(labelName);
    this.push(16).push(17).push(18).push(19).push(20).push(24).push(25);
    // r20 = printedAnyFlag (0 = suppress leading zeros)
    this.clr(20);
    // Powers of 10: 1000, 100, 10, 1 (enough for 0..9999)
    const powers = [
      { name: '1000', lo: 1000 & 0xff, hi: (1000 >> 8) & 0xff },
      { name: '100', lo: 100, hi: 0 },
      { name: '10', lo: 10, hi: 0 },
    ];
    for (const p of powers) {
      const subLoop = `${labelName}_sub_${p.name}`;
      const subDone = `${labelName}_done_${p.name}`;
      const skipPrint = `${labelName}_skip_${p.name}`;
      this.clr(18); // digit count
      this.label(subLoop);
      // compare r25:r24 >= p
      this.mov(16, 24);
      this.mov(17, 25);
      this.subi(16, p.lo);
      this.sbci(17, p.hi);
      this.brlo(subDone);
      this.mov(24, 16);
      this.mov(25, 17);
      this.inc(18);
      this.rjmp(subLoop);
      this.label(subDone);
      this.tst(18);
      this.brne(`${labelName}_emit_${p.name}`);
      this.tst(20);
      this.breq(skipPrint);
      this.label(`${labelName}_emit_${p.name}`);
      this.ldi(20, 1);
      this.mov(16, 18);
      this.subi(16, -48 & 0xff); // +'0'
      this.rcall(txLabel);
      this.label(skipPrint);
    }
    // Always print units digit (r24)
    this.mov(16, 24);
    this.subi(16, -48 & 0xff);
    this.rcall(txLabel);
    this.pop(25).pop(24).pop(20).pop(19).pop(18).pop(17).pop(16);
    this.ret();
    return this;
  }

  buildBytes() {
    // Place string table at end of program memory
    for (const s of this.strings) {
      this.label(s.label);
      for (let i = 0; i < s.bytes.length; i += 2) {
        this.word(s.bytes[i] | (s.bytes[i + 1] << 8));
      }
    }

    const words = new Uint16Array(this.items.length);
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      if (item.kind === 'word') {
        words[i] = item.val;
        continue;
      }
      const targetWord = this.labels.get(item.label);
      if (targetWord === undefined) {
        throw new Error(`Undefined label: ${item.label}`);
      }
      const rel = targetWord - (item.wordAddr + 1);
      switch (item.op) {
        case 'rjmp':
          if (rel < -2048 || rel > 2047) throw new Error(`RJMP out of range: ${item.label} (${rel})`);
          words[i] = 0xc000 | (rel & 0x0fff);
          break;
        case 'rcall':
          if (rel < -2048 || rel > 2047) throw new Error(`RCALL out of range: ${item.label} (${rel})`);
          words[i] = 0xd000 | (rel & 0x0fff);
          break;
        case 'brne':
          if (rel < -64 || rel > 63) throw new Error(`BRNE out of range: ${item.label} (${rel})`);
          words[i] = 0xf401 | ((rel & 0x7f) << 3);
          break;
        case 'breq':
          if (rel < -64 || rel > 63) throw new Error(`BREQ out of range: ${item.label} (${rel})`);
          words[i] = 0xf001 | ((rel & 0x7f) << 3);
          break;
        case 'brlo':
          if (rel < -64 || rel > 63) throw new Error(`BRLO out of range: ${item.label} (${rel})`);
          words[i] = 0xf000 | ((rel & 0x7f) << 3);
          break;
        case 'brsh':
          if (rel < -64 || rel > 63) throw new Error(`BRSH out of range: ${item.label} (${rel})`);
          words[i] = 0xf400 | ((rel & 0x7f) << 3);
          break;
        case 'ldi_lo': {
          const byteAddr = targetWord * 2;
          const d = item.extra - 16;
          const K = byteAddr & 0xff;
          words[i] = 0xe000 | ((K & 0xf0) << 4) | (d << 4) | (K & 0x0f);
          break;
        }
        case 'ldi_hi': {
          const byteAddr = targetWord * 2;
          const d = item.extra - 16;
          const K = (byteAddr >> 8) & 0xff;
          words[i] = 0xe000 | ((K & 0xf0) << 4) | (d << 4) | (K & 0x0f);
          break;
        }
        default:
          throw new Error(`Unknown fixup op: ${item.op}`);
      }
    }

    return new Uint8Array(words.buffer);
  }

  toIntelHex() {
    const bytes = this.buildBytes();
    const lines = [];
    const chunkSize = 16;
    for (let addr = 0; addr < bytes.length; addr += chunkSize) {
      const len = Math.min(chunkSize, bytes.length - addr);
      let sum = len + ((addr >> 8) & 0xff) + (addr & 0xff);
      let hex = `:${hex2(len)}${hex4(addr)}00`;
      for (let i = 0; i < len; i++) {
        const b = bytes[addr + i];
        sum += b;
        hex += hex2(b);
      }
      const checksum = (-sum) & 0xff;
      hex += hex2(checksum);
      lines.push(hex);
    }
    lines.push(':00000001FF');
    return lines.join('\n');
  }
}

function hex2(v) { return (v & 0xff).toString(16).toUpperCase().padStart(2, '0'); }
function hex4(v) { return (v & 0xffff).toString(16).toUpperCase().padStart(4, '0'); }

// ============================================================
// DEMO 1: Blink + 3-LED Chaser (D13, D12, D11, D10) + Serial
// ============================================================
function buildBlinkDemo() {
  const a = new AvrAssembler();
  // Reset vector -> main
  a.rjmp('main');
  a.label('main');
  a.initStack();
  a.initUsart9600();

  // DDRB |= 0b00111100 (PB2=D10, PB3=D11, PB4=D12, PB5=D13)
  a.ldi(16, 0x3c).out(0x04, 16);

  a.loadZ('str_boot').rcall('uart_print_z');

  a.label('loop');
  // Step 1: D13 (PB5) + D12 (PB4, Red)
  a.ldi(16, 0x30).out(0x05, 16);
  a.loadZ('str_step1').rcall('uart_print_z');
  a.ldi(24, 250).rcall('delay_ms');

  // Step 2: D11 (PB3, Yellow)
  a.ldi(16, 0x08).out(0x05, 16);
  a.loadZ('str_step2').rcall('uart_print_z');
  a.ldi(24, 250).rcall('delay_ms');

  // Step 3: D10 (PB2, Green)
  a.ldi(16, 0x04).out(0x05, 16);
  a.loadZ('str_step3').rcall('uart_print_z');
  a.ldi(24, 250).rcall('delay_ms');

  // Step 4: All 3 LEDs ON
  a.ldi(16, 0x1c).out(0x05, 16);
  a.loadZ('str_step4').rcall('uart_print_z');
  a.ldi(24, 250).rcall('delay_ms');

  a.rjmp('loop');

  a.emitUartTx();
  a.emitUartPrintZ();
  a.emitDelayMs();

  a.addString('str_boot', '[Arduino Uno] Blink & LED Chaser started!\r\n');
  a.addString('str_step1', 'LED -> D13 + D12 (Red)\r\n');
  a.addString('str_step2', 'LED -> D11 (Yellow)\r\n');
  a.addString('str_step3', 'LED -> D10 (Green)\r\n');
  a.addString('str_step4', 'LED -> ALL ON\r\n');

  return a.toIntelHex();
}

// ============================================================
// DEMO 2: Pushbuttons (D2, D3 INPUT_PULLUP) + LEDs + Serial Echo/Cmd
// ============================================================
function buildButtonSerialDemo() {
  const a = new AvrAssembler();
  a.rjmp('main');
  a.label('main');
  a.initStack();
  a.initUsart9600();

  // DDRB |= PB2(D10), PB4(D12), PB5(D13) = 0x34
  a.ldi(16, 0x34).out(0x04, 16);
  // DDRD &= ~(PD2 | PD3), PORTD |= (PD2 | PD3) -> D2, D3 INPUT_PULLUP
  a.ldi(16, 0x00).out(0x0a, 16);
  a.ldi(16, 0x0c).out(0x0b, 16);

  // Track previous button states: r21 = prevD2 (1=released), r22 = prevD3 (1=released)
  a.ldi(21, 1);
  a.ldi(22, 1);

  a.loadZ('str_banner').rcall('uart_print_z');

  a.label('loop');
  // --- Check Button 1 on D2 (PIND bit 2, IO 0x09) ---
  a.in_(16, 0x09);
  a.andi(16, 0x04);
  a.breq('btn1_is_low');
  // Button 1 released -> D12 OFF
  a.cbi(0x05, 4);
  a.tst(21);
  a.brne('check_btn2');
  a.ldi(21, 1);
  a.loadZ('str_b1_up').rcall('uart_print_z');
  a.rjmp('check_btn2');

  a.label('btn1_is_low');
  // Button 1 pressed -> D12 ON
  a.sbi(0x05, 4);
  a.tst(21);
  a.breq('check_btn2');
  a.ldi(21, 0);
  a.loadZ('str_b1_dn').rcall('uart_print_z');

  // --- Check Button 2 on D3 (PIND bit 3) ---
  a.label('check_btn2');
  a.in_(16, 0x09);
  a.andi(16, 0x08);
  a.breq('btn2_is_low');
  a.ldi(22, 1);
  a.rjmp('check_uart');

  a.label('btn2_is_low');
  a.tst(22);
  a.breq('check_uart');
  a.ldi(22, 0);
  // Toggle D10 (PB2)
  a.in_(16, 0x05);
  a.ldi(17, 0x04);
  a.eor(16, 17);
  a.out(0x05, 16);
  a.loadZ('str_b2_dn').rcall('uart_print_z');

  // --- Check Serial RX ---
  a.label('check_uart');
  a.lds(17, 0xc0); // UCSR0A
  a.sbrs(17, 7);   // RXC0
  a.rjmp('loop_delay');
  a.lds(16, 0xc6); // UDR0 -> r16
  a.mov(23, 16);   // save char
  // If '1', turn D13 ON
  a.cpi(23, 0x31);
  a.brne('chk_cmd0');
  a.sbi(0x05, 5);
  a.loadZ('str_led13_on').rcall('uart_print_z');
  a.rjmp('loop_delay');

  a.label('chk_cmd0');
  a.cpi(23, 0x30);
  a.brne('chk_crlf');
  a.cbi(0x05, 5);
  a.loadZ('str_led13_off').rcall('uart_print_z');
  a.rjmp('loop_delay');

  a.label('chk_crlf');
  a.cpi(23, 0x0d);
  a.breq('loop_delay');
  a.cpi(23, 0x0a);
  a.breq('loop_delay');
  a.loadZ('str_echo').rcall('uart_print_z');
  a.mov(16, 23).rcall('uart_tx');
  a.loadZ('str_crlf').rcall('uart_print_z');

  a.label('loop_delay');
  a.ldi(24, 15).rcall('delay_ms');
  a.rjmp('loop');

  a.emitUartTx();
  a.emitUartPrintZ();
  a.emitDelayMs();

  a.addString('str_banner', '[Ready] Press BTN1(D2) / BTN2(D3), or send 1/0 via Serial!\r\n');
  a.addString('str_b1_dn', 'BTN1 (D2) PRESSED  -> Red LED (D12) ON\r\n');
  a.addString('str_b1_up', 'BTN1 (D2) RELEASED -> Red LED (D12) OFF\r\n');
  a.addString('str_b2_dn', 'BTN2 (D3) PRESSED  -> Green LED (D10) TOGGLED\r\n');
  a.addString('str_led13_on', 'CMD "1" -> Onboard LED (D13) ON\r\n');
  a.addString('str_led13_off', 'CMD "0" -> Onboard LED (D13) OFF\r\n');
  a.addString('str_echo', 'Serial RX Echo: ');
  a.addString('str_crlf', '\r\n');

  return a.toIntelHex();
}

// ============================================================
// DEMO 3: Potentiometer (A0) -> PWM LED (D11) + Servo (D9) + Serial
// ============================================================
function buildAdcPwmServoDemo() {
  const a = new AvrAssembler();
  a.rjmp('main');
  a.label('main');
  a.initStack();
  a.initUsart9600();

  // DDRB |= PB1(D9=OC1A Servo) | PB3(D11=OC2A PWM LED) | PB5(D13) = 0x2A
  a.ldi(16, 0x2a).out(0x04, 16);

  // --- ADC Setup: AVCC ref (REFS0=1 -> 0x40), Channel 0 (A0) ---
  a.ldi(16, 0x40).sts(0x7c, 16); // ADMUX
  // ADCSRA = ADEN (0x80) | prescaler 128 (0x07) = 0x87
  a.ldi(16, 0x87).sts(0x7a, 16);

  // --- Timer2 Fast PWM on OC2A (D11): WGM21|WGM20=0x03, COM2A1=0x80 => 0x83 ---
  a.ldi(16, 0x83).sts(0xb0, 16); // TCCR2A
  a.ldi(16, 0x04).sts(0xb1, 16); // TCCR2B: prescaler /64 (~976 Hz PWM)
  a.ldi(16, 128).sts(0xb3, 16);  // OCR2A = 128 initial

  // --- Timer1 Fast PWM Mode 14 (TOP=ICR1) on OC1A (D9) for 50 Hz Servo ---
  // 16MHz / 8 = 2MHz (0.5us/tick). 20ms period -> ICR1 = 39999 = 0x9C3F
  a.ldi(16, 0x9c).sts(0x87, 16); // ICR1H
  a.ldi(16, 0x3f).sts(0x86, 16); // ICR1L
  // Initial OCR1A = 3000 (1500us = 90 deg) = 0x0BB8
  a.ldi(16, 0x0b).sts(0x89, 16); // OCR1AH
  a.ldi(16, 0xb8).sts(0x88, 16); // OCR1AL
  // TCCR1A = COM1A1 (0x80) | WGM11 (0x02) = 0x82
  a.ldi(16, 0x82).sts(0x80, 16);
  // TCCR1B = WGM13 (0x10) | WGM12 (0x08) | CS11 (0x02, /8) = 0x1A
  a.ldi(16, 0x1a).sts(0x81, 16);

  a.loadZ('str_boot').rcall('uart_print_z');
  a.clr(23); // print divider counter

  a.label('loop');
  // Start ADC conversion (ADSC = bit 6)
  a.ldi(16, 0xc7).sts(0x7a, 16);
  a.label('adc_wait');
  a.lds(16, 0x7a);
  a.sbrc(16, 6);
  a.rjmp('adc_wait');

  // Read ADCL (0x78) then ADCH (0x79) -> r24:r25 (0..1023)
  a.lds(24, 0x78);
  a.lds(25, 0x79);

  // Compute PWM = adc >> 2 -> r18 (0..255)
  a.mov(18, 24);
  a.mov(19, 25);
  a.lsr(19).ror(18);
  a.lsr(19).ror(18);
  // Match Arduino analogWrite(11, val): disconnect OC2A when val == 0 to avoid Fast-PWM 0-glitch
  a.tst(18);
  a.brne('pwm_nonzero');
  a.ldi(16, 0x03).sts(0xb0, 16); // disconnect COM2A1
  a.cbi(0x05, 3);                // D11 LOW
  a.rjmp('pwm_done');
  a.label('pwm_nonzero');
  a.ldi(16, 0x83).sts(0xb0, 16); // connect COM2A1 Fast PWM
  a.sts(0xb3, 18);               // OCR2A = PWM brightness on D11
  a.label('pwm_done');

  // Compute Servo ticks = 1088 + (adc * 3.625)
  // = 1088 + adc*3 + (adc>>1) + (adc>>3) -> range 1088..4796 (544us..2398us -> 0..180 deg!)
  // Start with r20:r21 = adc * 2
  a.mov(20, 24).mov(21, 25);
  a.lsl(20).rol(21); // adc * 2
  a.add(20, 24).adc(21, 25); // adc * 3
  // + (adc >> 1)
  a.mov(16, 24).mov(17, 25);
  a.lsr(17).ror(16);
  a.add(20, 16).adc(21, 17); // adc * 3.5
  // + (adc >> 3)
  a.lsr(17).ror(16);
  a.lsr(17).ror(16);
  a.add(20, 16).adc(21, 17); // adc * 3.625
  // + 1088 (0x0440)
  a.ldi(16, 0x40).ldi(17, 0x04);
  a.add(20, 16).adc(21, 17);
  // Write OCR1AH then OCR1AL
  a.sts(0x89, 21);
  a.sts(0x88, 20);

  // Print every 8 loops (~320ms)
  a.inc(23);
  a.cpi(23, 8);
  a.brne('skip_print');
  a.clr(23);

  // Toggle D13 heartbeat
  a.in_(16, 0x05);
  a.ldi(17, 0x20);
  a.eor(16, 17);
  a.out(0x05, 16);

  a.loadZ('str_adc').rcall('uart_print_z');
  a.rcall('print_u16'); // r25:r24 is still adc
  a.loadZ('str_pwm').rcall('uart_print_z');
  a.mov(24, 18).clr(25).rcall('print_u16');
  a.loadZ('str_us').rcall('uart_print_z');
  // pulseUs = ticks >> 1
  a.mov(24, 20).mov(25, 21);
  a.lsr(25).ror(24);
  a.rcall('print_u16');
  a.loadZ('str_end').rcall('uart_print_z');

  a.label('skip_print');
  a.ldi(24, 40).rcall('delay_ms');
  a.rjmp('loop');

  a.emitUartTx();
  a.emitUartPrintZ();
  a.emitPrintU16();
  a.emitDelayMs();

  a.addString('str_boot', '[ADC+PWM+Servo] Rotate Potentiometer (A0) to control D11 LED & D9 Servo!\r\n');
  a.addString('str_adc', 'A0=');
  a.addString('str_pwm', ' | D11 PWM=');
  a.addString('str_us', ' | D9 Servo=');
  a.addString('str_end', ' us\r\n');

  return a.toIntelHex();
}

// ============================================================
// DEMO 4: I2C LCD1602 (0x27) + Piezo Buzzer Melody (D8)
// ============================================================
function buildLcdBuzzerDemo() {
  const a = new AvrAssembler();
  a.rjmp('main');
  a.label('main');
  a.initStack();
  a.initUsart9600();

  // DDRB |= PB0(D8 Buzzer) | PB5(D13 LED) = 0x21
  a.ldi(16, 0x21).out(0x04, 16);

  // TWI Init: 100kHz @ 16MHz -> TWBR = 72 (0x48), TWSR prescaler = 0
  a.ldi(16, 0x00).sts(0xb9, 16); // TWSR
  a.ldi(16, 0x48).sts(0xb8, 16); // TWBR

  // --- HD44780 4-bit initialization via PCF8574 (addr 0x27) ---
  a.ldi(24, 20).rcall('delay_ms');
  // Send high nibble 0x30 three times, then 0x20 (4-bit mode)
  a.ldi(16, 0x30).rcall('lcd_write4');
  a.ldi(24, 5).rcall('delay_ms');
  a.ldi(16, 0x30).rcall('lcd_write4');
  a.ldi(24, 2).rcall('delay_ms');
  a.ldi(16, 0x30).rcall('lcd_write4');
  a.ldi(16, 0x20).rcall('lcd_write4');

  // Function set: 4-bit, 2-line, 5x8 (0x28)
  a.ldi(16, 0x28).rcall('lcd_cmd');
  // Display ON, Cursor OFF (0x0C)
  a.ldi(16, 0x0c).rcall('lcd_cmd');
  // Entry mode: increment (0x06)
  a.ldi(16, 0x06).rcall('lcd_cmd');
  // Clear display (0x01)
  a.ldi(16, 0x01).rcall('lcd_cmd');
  a.ldi(24, 5).rcall('delay_ms');

  // Line 1: "Arduino Uno Sim"
  a.ldi(16, 0x80).rcall('lcd_cmd');
  a.loadZ('str_line1').rcall('lcd_print_z');
  a.loadZ('str_serial_boot').rcall('uart_print_z');

  // Melody loop: C5, C5, G5, G5, A5, A5, G5 (Twinkle Twinkle Little Star)
  // Half-period loop counts for play_tone (inner loop = 16 cycles = 1.0 us per unit)
  // C5 (523Hz) -> half period 956us -> r24=0xBC, r25=0x03; duration cycles: ~260 half-cycles (~250ms)
  // G5 (784Hz) -> half period 638us -> 0x027E
  // A5 (880Hz) -> half period 568us -> 0x0238
  // F5 (698Hz) -> half period 716us -> 0x02CC
  // E5 (659Hz) -> half period 759us -> 0x02F7
  // D5 (587Hz) -> half period 852us -> 0x0354
  const notes = [
    { label: 'str_c5', halfUs: 956, halfCycles: 220 },
    { label: 'str_d5', halfUs: 852, halfCycles: 246 },
    { label: 'str_e5', halfUs: 759, halfCycles: 255 },
    { label: 'str_f5', halfUs: 716, halfCycles: 255 },
    { label: 'str_g5', halfUs: 638, halfCycles: 255 },
    { label: 'str_a5', halfUs: 568, halfCycles: 255 },
  ];

  a.label('melody_loop');
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    // Move LCD cursor to row 1 col 0 (0xC0)
    a.ldi(16, 0xc0).rcall('lcd_cmd');
    a.loadZ(n.label).rcall('lcd_print_z');
    // Also log to serial
    a.loadZ(n.label).rcall('uart_print_z');
    a.loadZ('str_crlf').rcall('uart_print_z');
    // LED D13 ON during note
    a.sbi(0x05, 5);
    // Play tone: r25:r24 = halfUs, r22 = halfCycles
    a.ldi(24, n.halfUs & 0xff);
    a.ldi(25, (n.halfUs >> 8) & 0xff);
    a.ldi(22, n.halfCycles);
    a.rcall('play_tone');
    a.cbi(0x05, 5);
    a.ldi(24, 140).rcall('delay_ms');
  }
  a.rjmp('melody_loop');

  // --- play_tone: toggles PB0 (D8) r22 times with half-period r25:r24 microseconds ---
  a.label('play_tone');
  a.push(16).push(22).push(26).push(27);
  a.label('tone_toggle');
  a.in_(16, 0x05);
  a.ldi(17, 0x01);
  a.eor(16, 17);
  a.out(0x05, 16);
  // Delay r25:r24 microseconds (each iteration = 16 cycles = 1.0 us @ 16MHz)
  a.movw(26, 24);
  a.label('tone_us');
  a.nop().nop().nop().nop();
  a.nop().nop().nop().nop();
  a.nop().nop().nop().nop(); // 12 cycles
  a.sbiw(26, 1);             // 2 cycles
  a.brne('tone_us');         // 2 cycles -> 16 cycles total = 1 us!
  a.dec(22);
  a.brne('tone_toggle');
  a.cbi(0x05, 0); // leave buzzer LOW
  a.pop(27).pop(26).pop(22).pop(16);
  a.ret();

  // --- I2C low-level helpers (address 0x27 -> SLA+W = 0x4E) ---
  // Sends single PCF8574 byte in r16
  a.label('i2c_send_pcf');
  a.push(17);
  // START: TWCR = TWINT(0x80) | TWSTA(0x20) | TWEN(0x04) = 0xA4
  a.ldi(17, 0xa4).sts(0xbc, 17);
  a.label('i2c_w1');
  a.lds(17, 0xbc).sbrs(17, 7).rjmp('i2c_w1');
  // SLA+W = (0x27 << 1) = 0x4E
  a.ldi(17, 0x4e).sts(0xbb, 17); // TWDR
  a.ldi(17, 0x84).sts(0xbc, 17); // TWINT | TWEN
  a.label('i2c_w2');
  a.lds(17, 0xbc).sbrs(17, 7).rjmp('i2c_w2');
  // DATA = r16
  a.sts(0xbb, 16);
  a.ldi(17, 0x84).sts(0xbc, 17);
  a.label('i2c_w3');
  a.lds(17, 0xbc).sbrs(17, 7).rjmp('i2c_w3');
  // STOP: TWINT(0x80) | TWSTO(0x10) | TWEN(0x04) = 0x94
  a.ldi(17, 0x94).sts(0xbc, 17);
  a.pop(17);
  a.ret();

  // lcd_write4: sends upper nibble of r16 + RS bit (bit 0) with backlight (0x08) and E pulse (0x04)
  a.label('lcd_write4');
  a.push(16).push(18);
  a.mov(18, 16);
  a.ori(18, 0x08); // Backlight ON
  // E = 1
  a.mov(16, 18).ori(16, 0x04).rcall('i2c_send_pcf');
  // E = 0 (falling edge latches into HD44780)
  a.mov(16, 18).rcall('i2c_send_pcf');
  a.pop(18).pop(16);
  a.ret();

  // lcd_cmd: sends command byte in r16 (RS = 0)
  a.label('lcd_cmd');
  a.push(16).push(19);
  a.mov(19, 16);
  a.andi(16, 0xf0).rcall('lcd_write4');
  a.mov(16, 19).swap(16).andi(16, 0xf0).rcall('lcd_write4');
  a.pop(19).pop(16);
  a.ret();

  // lcd_data: sends char byte in r16 (RS = 1)
  a.label('lcd_data');
  a.push(16).push(19);
  a.mov(19, 16);
  a.andi(16, 0xf0).ori(16, 0x01).rcall('lcd_write4');
  a.mov(16, 19).swap(16).andi(16, 0xf0).ori(16, 0x01).rcall('lcd_write4');
  a.pop(19).pop(16);
  a.ret();

  // lcd_print_z: prints flash string at Z to LCD
  a.label('lcd_print_z');
  a.push(16);
  a.label('lcd_pz_loop');
  a.lpmZPlus(16);
  a.tst(16);
  a.breq('lcd_pz_done');
  a.rcall('lcd_data');
  a.rjmp('lcd_pz_loop');
  a.label('lcd_pz_done');
  a.pop(16);
  a.ret();

  a.emitUartTx();
  a.emitUartPrintZ();
  a.emitDelayMs();

  a.addString('str_line1', 'Arduino Uno Sim ');
  a.addString('str_serial_boot', '[I2C LCD1602 + Buzzer] Playing scale on D8 & LCD 0x27\r\n');
  a.addString('str_c5', 'Note: C5  523Hz ');
  a.addString('str_d5', 'Note: D5  587Hz ');
  a.addString('str_e5', 'Note: E5  659Hz ');
  a.addString('str_f5', 'Note: F5  698Hz ');
  a.addString('str_g5', 'Note: G5  784Hz ');
  a.addString('str_a5', 'Note: A5  880Hz ');
  a.addString('str_crlf', '\r\n');

  return a.toIntelHex();
}

const demos = {
  blink: buildBlinkDemo(),
  buttonSerial: buildButtonSerialDemo(),
  adcPwmServo: buildAdcPwmServoDemo(),
  lcdBuzzer: buildLcdBuzzerDemo(),
};

const outPath = path.join(__dirname, '..', 'src', 'demos', 'generatedHex.ts');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
const tsContent = `// Auto-generated by scripts/gen-demos.mjs — genuine ATmega328P Intel HEX machine code.\n` +
  `export const DEMO_HEX = ${JSON.stringify(demos, null, 2)} as const;\n`;
fs.writeFileSync(outPath, tsContent, 'utf8');
console.log('Generated demo HEX files successfully:', Object.keys(demos).map((k) => `${k} (${demos[k].length} chars)`).join(', '));
