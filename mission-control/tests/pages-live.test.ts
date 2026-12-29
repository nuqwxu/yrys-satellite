import { describe, expect, it } from 'vitest';
import { initialReceiverState, receiverExport, testPacketLines, updateReceiver } from '../src/components/LivePage';
import { encodeFrame, parseLine } from '../src/telemetry/protocol';

const raw = (seq: number) => encodeFrame({
  seq, t: 12, lat: null, lon: null, alt: null, tempExt: null, pressure: null, humidity: null,
  tempInt: null, vbat: null, flags: 0,
});

describe('Потоки приёмника и ручной проверки', () => {
  it('разделяет пакеты, журнал, ошибки и CSV даже при чередовании входов', () => {
    const live = raw(1);
    const test = raw(2);
    const received = updateReceiver(initialReceiverState, { source: 'LIVE', lines: [{ raw: live, result: parseLine(live) }] });
    const checked = updateReceiver(received, { source: 'TEST', lines: testPacketLines(` ${test}\r\n\nошибка`) });
    const final = updateReceiver(checked, { source: 'LIVE', lines: [{ raw: 'bad USB', result: parseLine('bad USB') }] });
    expect(checked.LIVE).toBe(received.LIVE);
    expect(final.TEST).toBe(checked.TEST);
    expect(final.LIVE.frames.map((frame) => frame.seq)).toEqual([1]);
    expect(final.TEST.frames.map((frame) => frame.seq)).toEqual([2]);
    expect(final.LIVE.lines.map((line) => line.raw)).toEqual(['bad USB', live]);
    expect(final.TEST.lines.map((line) => line.raw)).toEqual(['ошибка', test]);
    expect(final.LIVE.bad).toBe(1);
    expect(final.TEST.bad).toBe(1);
    expect(receiverExport(final, 'LIVE')).toEqual({
      name: 'yrys_LIVE_packets.csv', csv: expect.stringMatching(/^data_source[^\r]+\r\nLIVE,1,[^\r]+\r\n$/),
    });
    expect(receiverExport(final, 'TEST')).toEqual({
      name: 'yrys_TEST_packets.csv', csv: expect.stringMatching(/^data_source[^\r]+\r\nTEST,2,[^\r]+\r\n$/),
    });
  });

  it('очищает только выбранный источник', () => {
    const incoming = testPacketLines(raw(8));
    const received = updateReceiver(initialReceiverState, { source: 'LIVE', lines: incoming });
    const checked = updateReceiver(received, { source: 'TEST', lines: incoming });
    for (const [source, other] of [['LIVE', 'TEST'], ['TEST', 'LIVE']] as const) {
      const cleared = updateReceiver(checked, { source, clear: true });
      expect(cleared[source]).toEqual(initialReceiverState[source]);
      expect(cleared[other]).toBe(checked[other]);
    }
  });
});
