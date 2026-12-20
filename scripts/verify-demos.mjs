import assert from 'node:assert/strict';
import { PinState } from 'avr8js';
import { ArduinoUnoRunner } from '../src/avr/arduinoRunner.ts';
import { parseIntelHex } from '../src/avr/intelHex.ts';
import { DEMO_HEX } from '../src/demos/generatedHex.ts';

const ONE_MS = 16_000;

function runWithSerial(hex) {
  let serial = '';
  let latestLcd = null;
  const runner = new ArduinoUnoRunner({
    onSerialByte: (b) => {
      serial += String.fromCharCode(b);
    },
    onLcdUpdate: (st) => {
      latestLcd = st;
    },
  });
  runner.loadHex(hex);
  return {
    runner,
    getSerial: () => serial,
    clearSerial: () => { serial = ''; },
    getLcd: () => latestLcd,
  };
}

// 1. Intel HEX parser edge cases
console.log('Testing Intel HEX parser...');
assert.throws(() => parseIntelHex('not hex'), /必须以冒号/);
assert.throws(() => parseIntelHex(':02000000123400\n:00000001FF'), /校验和/);
{
  const parsed = parseIntelHex(DEMO_HEX.blink);
  assert.ok(parsed.bytesLoaded > 50, 'blink hex should load >50 bytes');
  assert.equal(parsed.warnings.length, 0);
}
console.log('  PASS: Intel HEX parser');

// 2. Demo 1: Blink & LED Chaser + Serial
console.log('Testing Demo 1 (Blink + Serial)...');
{
  const { runner, getSerial } = runWithSerial(DEMO_HEX.blink);
  // Boot banner is 43 chars @ 9600bps (~45ms), so at 60ms Step 1 (D13+D12) is active
  runner.stepCycles(60 * ONE_MS);
  let pins = runner.snapshotPins();
  assert.equal(pins.D13.state, PinState.High, 'Step 1 D13 should be HIGH');
  assert.equal(pins.D12.state, PinState.High, 'Step 1 D12 should be HIGH');
  assert.equal(pins.D11.state, PinState.Low, 'Step 1 D11 should be LOW');

  // Step 1 prints ~24 chars (~25ms) + 250ms delay = ~275ms -> Step 2 (D11)
  runner.stepCycles(280 * ONE_MS);
  pins = runner.snapshotPins();
  assert.equal(pins.D11.state, PinState.High, 'Step 2 D11 should be HIGH');
  assert.equal(pins.D12.state, PinState.Low, 'Step 2 D12 should be LOW');

  // Step 2 -> Step 3 (D10)
  runner.stepCycles(280 * ONE_MS);
  pins = runner.snapshotPins();
  assert.equal(pins.D10.state, PinState.High, 'Step 3 D10 should be HIGH');

  // Step 3 -> Step 4 (D12, D11, D10 ALL HIGH)
  runner.stepCycles(280 * ONE_MS);
  pins = runner.snapshotPins();
  assert.equal(pins.D12.state, PinState.High, 'Step 4 D12 should be HIGH');
  assert.equal(pins.D11.state, PinState.High, 'Step 4 D11 should be HIGH');
  assert.equal(pins.D10.state, PinState.High, 'Step 4 D10 should be HIGH');

  const log = getSerial();
  assert.match(log, /Blink & LED Chaser started/);
  assert.match(log, /LED -> D13 \+ D12/);
  assert.match(log, /LED -> D11/);
  assert.match(log, /LED -> D10/);
  assert.match(log, /LED -> ALL ON/);
}
console.log('  PASS: Demo 1');

// 3. Demo 2: Pushbuttons + Serial TX/RX
console.log('Testing Demo 2 (Buttons + Serial RX/TX)...');
{
  const { runner, getSerial } = runWithSerial(DEMO_HEX.buttonSerial);
  // Simulate pullup released state on D2 and D3
  runner.setExternalPin('D2', true);
  runner.setExternalPin('D3', true);
  runner.stepCycles(80 * ONE_MS);

  let pins = runner.snapshotPins();
  assert.equal(pins.D2.state, PinState.InputPullUp, 'D2 should be INPUT_PULLUP');
  assert.equal(pins.D3.state, PinState.InputPullUp, 'D3 should be INPUT_PULLUP');
  assert.equal(pins.D12.state, PinState.Low, 'D12 should start LOW');
  assert.match(getSerial(), /\[Ready\]/);

  // Press BTN1 (D2 LOW)
  runner.setExternalPin('D2', false);
  runner.stepCycles(60 * ONE_MS);
  pins = runner.snapshotPins();
  assert.equal(pins.D12.state, PinState.High, 'D12 should go HIGH when BTN1 pressed');
  assert.match(getSerial(), /BTN1 \(D2\) PRESSED/);

  // Release BTN1 (D2 HIGH)
  runner.setExternalPin('D2', true);
  runner.stepCycles(60 * ONE_MS);
  pins = runner.snapshotPins();
  assert.equal(pins.D12.state, PinState.Low, 'D12 should go LOW when BTN1 released');
  assert.match(getSerial(), /BTN1 \(D2\) RELEASED/);

  // Press BTN2 (D3 LOW) -> toggle D10 ON
  runner.setExternalPin('D3', false);
  runner.stepCycles(60 * ONE_MS);
  pins = runner.snapshotPins();
  assert.equal(pins.D10.state, PinState.High, 'D10 should toggle HIGH on BTN2 press');
  assert.match(getSerial(), /BTN2 \(D3\) PRESSED/);

  // Serial RX command '1' -> D13 ON
  runner.sendSerialText('1\r\n');
  runner.stepCycles(120 * ONE_MS);
  pins = runner.snapshotPins();
  assert.equal(pins.D13.state, PinState.High, 'D13 should turn ON on Serial "1"');
  assert.match(getSerial(), /CMD "1" -> Onboard LED \(D13\) ON/);

  // Serial RX command '0' -> D13 OFF
  runner.sendSerialText('0\r\n');
  runner.stepCycles(120 * ONE_MS);
  pins = runner.snapshotPins();
  assert.equal(pins.D13.state, PinState.Low, 'D13 should turn OFF on Serial "0"');

  // Serial RX echo 'X'
  runner.sendSerialText('X\r\n');
  runner.stepCycles(120 * ONE_MS);
  assert.match(getSerial(), /Serial RX Echo: X/);
}
console.log('  PASS: Demo 2');

// 4. Demo 3: Potentiometer ADC + Timer2 PWM (D11) + Timer1 Servo (D9)
console.log('Testing Demo 3 (ADC + PWM + Servo)...');
{
  const { runner, getSerial } = runWithSerial(DEMO_HEX.adcPwmServo);

  // Midpoint: 2.5V -> ADC ~512, PWM ~50%, Servo ~1472us (~90 deg)
  runner.setAnalogVoltage('A0', 2.5);
  runner.stepCycles(380 * ONE_MS);
  let pins = runner.snapshotPins();
  // Step 40ms cleanly to measure steady PWM & Servo window
  runner.stepCycles(40 * ONE_MS);
  pins = runner.snapshotPins();
  assert.ok(pins.D11.dutyCycle > 0.45 && pins.D11.dutyCycle < 0.55, `Expected ~0.50 PWM duty, got ${pins.D11.dutyCycle}`);
  assert.ok(pins.D9.servoAngle !== null && Math.abs(pins.D9.servoAngle - 90) <= 5, `Expected ~90 deg servo, got ${pins.D9.servoAngle} (${pins.D9.servoPulseUs}us)`);
  assert.match(getSerial(), /A0=51[12]/);

  // High end: 5.0V -> ADC 1023, PWM ~100%, Servo ~180 deg
  runner.setAnalogVoltage('A0', 5.0);
  runner.stepCycles(100 * ONE_MS);
  runner.snapshotPins();
  runner.stepCycles(40 * ONE_MS);
  pins = runner.snapshotPins();
  assert.ok(pins.D11.dutyCycle > 0.96, `Expected >0.96 PWM duty at 5V, got ${pins.D11.dutyCycle}`);
  assert.ok(pins.D9.servoAngle !== null && pins.D9.servoAngle >= 176, `Expected ~180 deg servo at 5V, got ${pins.D9.servoAngle} (${pins.D9.servoPulseUs}us)`);

  // Low end: 0.0V -> ADC 0, PWM ~0%, Servo ~0 deg
  runner.setAnalogVoltage('A0', 0.0);
  runner.stepCycles(100 * ONE_MS);
  runner.snapshotPins();
  runner.stepCycles(40 * ONE_MS);
  pins = runner.snapshotPins();
  assert.ok(pins.D11.dutyCycle < 0.05, `Expected <0.05 PWM duty at 0V, got ${pins.D11.dutyCycle}`);
  assert.ok(pins.D9.servoAngle !== null && pins.D9.servoAngle <= 3, `Expected ~0 deg servo at 0V, got ${pins.D9.servoAngle} (${pins.D9.servoPulseUs}us)`);
}
console.log('  PASS: Demo 3');

// 5. Demo 4: I2C LCD1602 (0x27) + Buzzer Melody (D8)
console.log('Testing Demo 4 (I2C LCD1602 + Buzzer)...');
{
  const { runner, getSerial, getLcd } = runWithSerial(DEMO_HEX.lcdBuzzer);
  // Step 80ms: LCD initialized + Line 1 & first note (C5 523Hz) printed + buzzer playing C5!
  runner.stepCycles(80 * ONE_MS);
  runner.snapshotPins();
  runner.stepCycles(30 * ONE_MS);
  const pins = runner.snapshotPins();
  const lcd = getLcd();

  assert.ok(lcd !== null, 'LCD state should be updated');
  assert.equal(lcd.activeAddress, 0x27, 'LCD I2C address should be 0x27');
  assert.equal(lcd.backlight, true, 'LCD backlight should be ON');
  const line0 = Buffer.from(lcd.characters.slice(0, 16)).toString('ascii');
  const line1 = Buffer.from(lcd.characters.slice(16, 32)).toString('ascii');
  assert.equal(line0, 'Arduino Uno Sim ', `Unexpected LCD line 0: "${line0}"`);
  assert.equal(line1, 'Note: C5  523Hz ', `Unexpected LCD line 1: "${line1}"`);
  assert.ok(Math.abs(pins.D8.frequencyHz - 523) <= 10, `Expected ~523Hz on D8 buzzer, got ${pins.D8.frequencyHz}Hz`);
  assert.match(getSerial(), /I2C LCD1602 \+ Buzzer/);
  assert.match(getSerial(), /Note: C5  523Hz/);
}
console.log('  PASS: Demo 4');

console.log('\nALL 5 VERIFICATION SUITES PASSED 100%!');
