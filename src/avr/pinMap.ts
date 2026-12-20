export type PortId = 'B' | 'C' | 'D';

export type UnoPinName =
  | 'D0' | 'D1' | 'D2' | 'D3' | 'D4' | 'D5' | 'D6' | 'D7'
  | 'D8' | 'D9' | 'D10' | 'D11' | 'D12' | 'D13'
  | 'A0' | 'A1' | 'A2' | 'A3' | 'A4' | 'A5';

export type AnalogChannelName = 'A0' | 'A1' | 'A2' | 'A3' | 'A4' | 'A5';

export interface UnoPinSpec {
  name: UnoPinName;
  /** Numeric Arduino pin index (0..19) */
  arduinoNumber: number;
  port: PortId;
  bit: number;
  pwm: boolean;
  analogChannel?: number;
  special?: string;
}

export const UNO_PINS: readonly UnoPinSpec[] = [
  { name: 'D0', arduinoNumber: 0, port: 'D', bit: 0, pwm: false, special: 'RX' },
  { name: 'D1', arduinoNumber: 1, port: 'D', bit: 1, pwm: false, special: 'TX' },
  { name: 'D2', arduinoNumber: 2, port: 'D', bit: 2, pwm: false, special: 'INT0' },
  { name: 'D3', arduinoNumber: 3, port: 'D', bit: 3, pwm: true, special: 'INT1/PWM' },
  { name: 'D4', arduinoNumber: 4, port: 'D', bit: 4, pwm: false },
  { name: 'D5', arduinoNumber: 5, port: 'D', bit: 5, pwm: true, special: 'PWM' },
  { name: 'D6', arduinoNumber: 6, port: 'D', bit: 6, pwm: true, special: 'PWM' },
  { name: 'D7', arduinoNumber: 7, port: 'D', bit: 7, pwm: false },
  { name: 'D8', arduinoNumber: 8, port: 'B', bit: 0, pwm: false },
  { name: 'D9', arduinoNumber: 9, port: 'B', bit: 1, pwm: true, special: 'PWM' },
  { name: 'D10', arduinoNumber: 10, port: 'B', bit: 2, pwm: true, special: 'PWM/SS' },
  { name: 'D11', arduinoNumber: 11, port: 'B', bit: 3, pwm: true, special: 'PWM/MOSI' },
  { name: 'D12', arduinoNumber: 12, port: 'B', bit: 4, pwm: false, special: 'MISO' },
  { name: 'D13', arduinoNumber: 13, port: 'B', bit: 5, pwm: false, special: 'LED/SCK' },
  { name: 'A0', arduinoNumber: 14, port: 'C', bit: 0, pwm: false, analogChannel: 0 },
  { name: 'A1', arduinoNumber: 15, port: 'C', bit: 1, pwm: false, analogChannel: 1 },
  { name: 'A2', arduinoNumber: 16, port: 'C', bit: 2, pwm: false, analogChannel: 2 },
  { name: 'A3', arduinoNumber: 17, port: 'C', bit: 3, pwm: false, analogChannel: 3 },
  { name: 'A4', arduinoNumber: 18, port: 'C', bit: 4, pwm: false, analogChannel: 4, special: 'SDA' },
  { name: 'A5', arduinoNumber: 19, port: 'C', bit: 5, pwm: false, analogChannel: 5, special: 'SCL' },
] as const;

export const UNO_PIN_MAP: Record<UnoPinName, UnoPinSpec> = Object.fromEntries(
  UNO_PINS.map((pin) => [pin.name, pin])
) as Record<UnoPinName, UnoPinSpec>;

export const DIGITAL_GPIO_PINS: readonly UnoPinName[] = [
  'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13',
  'A0', 'A1', 'A2', 'A3',
];

export const ANALOG_PINS: readonly AnalogChannelName[] = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
