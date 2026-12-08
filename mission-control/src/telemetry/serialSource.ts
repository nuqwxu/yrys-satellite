/**
 * Подключение настоящего наземного приёмника (ESP32 + LoRa) по USB через Web Serial API.
 * Работает в Chrome / Edge на http://localhost. Приёмник должен печатать строки
 * формата protocol.ts со скоростью 115200 бод.
 */
import { parseLine, type ParseResult } from './protocol';

interface SerialPortLike {
  open(opts: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
}

export const serialSupported = () => typeof navigator !== 'undefined' && 'serial' in navigator;

export class SerialSource {
  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private running = false;

  constructor(private onLine: (raw: string, result: ParseResult) => void) {}

  async connect(baudRate = 115200): Promise<void> {
    const serial = (navigator as unknown as { serial: { requestPort(): Promise<SerialPortLike> } }).serial;
    this.port = await serial.requestPort();
    await this.port.open({ baudRate });
    this.running = true;
    void this.readLoop();
  }

  private async readLoop(): Promise<void> {
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (this.running && this.port?.readable) {
        this.reader = this.port.readable.getReader();
        try {
          for (;;) {
            const { value, done } = await this.reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let idx: number;
            while ((idx = buffer.indexOf('\n')) >= 0) {
              const line = buffer.slice(0, idx).trim();
              buffer = buffer.slice(idx + 1);
              if (line) this.onLine(line, parseLine(line));
            }
          }
        } finally {
          this.reader.releaseLock();
        }
      }
    } catch {
      /* порт отключён */
    }
  }

  async disconnect(): Promise<void> {
    this.running = false;
    try {
      await this.reader?.cancel();
      await this.port?.close();
    } catch {
      /* уже закрыт */
    }
    this.port = null;
  }
}
