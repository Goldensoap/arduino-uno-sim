/**
 * Standard Intel HEX parser for ATmega328P (Arduino Uno, 32 KB Flash).
 * Supports record types:
 *  - 00: Data
 *  - 01: End Of File
 *  - 02: Extended Segment Address
 *  - 04: Extended Linear Address
 *  - 03 / 05: Start Segment / Linear Address (ignored safely)
 */

export const ATMEGA328P_FLASH_BYTES = 0x8000; // 32 KB

export interface ParsedHexResult {
  /** 32 KB flash image (little-endian bytes) */
  flashBytes: Uint8Array;
  /** Number of actual firmware bytes written */
  bytesLoaded: number;
  /** Highest address written + 1 */
  maxAddress: number;
  /** Whether firmware includes bootloader region (>= 0x7800) */
  hasBootloader: boolean;
  /** Non-fatal warnings (e.g., bootloader bytes detected) */
  warnings: string[];
}

export function parseIntelHex(source: string): ParsedHexResult {
  const flashBytes = new Uint8Array(ATMEGA328P_FLASH_BYTES);
  const warnings: string[] = [];
  const lines = source.split(/\r?\n/);

  let baseAddress = 0;
  let bytesLoaded = 0;
  let maxAddress = 0;
  let sawEof = false;
  let hasBootloader = false;
  let dataRecords = 0;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const rawLine = lines[lineIdx].trim();
    if (!rawLine) {
      continue;
    }
    if (!rawLine.startsWith(':')) {
      throw new Error(`第 ${lineIdx + 1} 行格式错误：Intel HEX 每行必须以冒号 ":" 开头`);
    }
    if (rawLine.length < 11) {
      throw new Error(`第 ${lineIdx + 1} 行长度不足，不是合法的 Intel HEX 记录`);
    }

    const byteCount = parseHexByte(rawLine, 1, lineIdx);
    const addrHigh = parseHexByte(rawLine, 3, lineIdx);
    const addrLow = parseHexByte(rawLine, 5, lineIdx);
    const recordType = parseHexByte(rawLine, 7, lineIdx);

    const expectedLen = 11 + byteCount * 2;
    if (rawLine.length < expectedLen) {
      throw new Error(`第 ${lineIdx + 1} 行数据不完整（期望 ${expectedLen} 字符，实际 ${rawLine.length} 字符）`);
    }

    let checksumSum = byteCount + addrHigh + addrLow + recordType;
    const payload = new Uint8Array(byteCount);
    for (let i = 0; i < byteCount; i++) {
      const value = parseHexByte(rawLine, 9 + i * 2, lineIdx);
      payload[i] = value;
      checksumSum += value;
    }
    const checksum = parseHexByte(rawLine, 9 + byteCount * 2, lineIdx);
    if (((checksumSum + checksum) & 0xff) !== 0) {
      throw new Error(`第 ${lineIdx + 1} 行校验和（Checksum）失败，请确认 .hex 文件未损坏`);
    }

    const offset = (addrHigh << 8) | addrLow;

    switch (recordType) {
      case 0x00: {
        dataRecords++;
        for (let i = 0; i < byteCount; i++) {
          const absAddr = baseAddress + offset + i;
          if (absAddr >= ATMEGA328P_FLASH_BYTES) {
            throw new Error(
              `固件地址 0x${absAddr.toString(16).toUpperCase()} 超出 Arduino Uno (ATmega328P) 32KB Flash 上限，请确认在 Arduino IDE 中选择的开发板是 "Arduino Uno"`
            );
          }
          if (absAddr >= 0x7800) {
            hasBootloader = true;
          }
          flashBytes[absAddr] = payload[i];
          bytesLoaded++;
          if (absAddr + 1 > maxAddress) {
            maxAddress = absAddr + 1;
          }
        }
        break;
      }
      case 0x01:
        sawEof = true;
        break;
      case 0x02:
        if (byteCount !== 2) {
          throw new Error(`第 ${lineIdx + 1} 行扩展段地址记录长度无效`);
        }
        baseAddress = ((payload[0] << 8) | payload[1]) << 4;
        break;
      case 0x04:
        if (byteCount !== 2) {
          throw new Error(`第 ${lineIdx + 1} 行扩展线性地址记录长度无效`);
        }
        baseAddress = ((payload[0] << 8) | payload[1]) << 16;
        break;
      case 0x03:
      case 0x05:
        // Start address records — not needed for AVR reset vector 0x0000
        break;
      default:
        warnings.push(`第 ${lineIdx + 1} 行包含未使用的记录类型 0x${recordType.toString(16).padStart(2, '0')}，已忽略`);
    }

    if (sawEof) {
      break;
    }
  }

  if (dataRecords === 0 || bytesLoaded === 0) {
    throw new Error('未在文件中解析到任何有效程序数据');
  }

  if (!sawEof) {
    warnings.push('文件末尾缺少标准 EOF 记录 (:00000001FF)，仍已尝试加载数据');
  }

  if (hasBootloader) {
    warnings.push('检测到包含 Bootloader 区段（with_bootloader.hex），仿真器会从 0x0000 复位向量正常启动程序');
  }

  return {
    flashBytes,
    bytesLoaded,
    maxAddress,
    hasBootloader,
    warnings,
  };
}

function parseHexByte(line: string, pos: number, lineIdx: number): number {
  const slice = line.slice(pos, pos + 2);
  if (!/^[0-9a-fA-F]{2}$/.test(slice)) {
    throw new Error(`第 ${lineIdx + 1} 行包含非法十六进制字符 "${slice}"`);
  }
  return parseInt(slice, 16);
}
