export const isWebSerialSupported = () =>
  typeof navigator !== 'undefined' && 'serial' in navigator;

export const parseScaleWeight = (rawText = '') => {
  const match = String(rawText).match(/([+-]?\d+(?:\.\d+)?)/);
  if (!match) return null;
  const num = parseFloat(match[1]);
  return Number.isFinite(num) ? Math.abs(num) : null;
};

export async function readScaleWeightOnce({ baudRate = 9600, currentValue = '' } = {}) {
  if (isWebSerialSupported()) {
    try {
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate });
      const decoder = new TextDecoderStream();
      const inputDone = port.readable.pipeTo(decoder.writable);
      const reader = decoder.readable.getReader();

      let buffer = '';
      const timeoutAt = Date.now() + 3500;
      try {
        while (Date.now() < timeoutAt) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) {
            buffer += value;
            if (buffer.includes('\n') || buffer.includes('\r')) {
              const parsed = parseScaleWeight(buffer);
              if (parsed !== null) {
                return { weight: parsed, source: 'WEB_SERIAL' };
              }
            }
          }
        }
        const fallbackParsed = parseScaleWeight(buffer);
        if (fallbackParsed !== null) {
          return { weight: fallbackParsed, source: 'WEB_SERIAL' };
        }
      } finally {
        await reader.cancel().catch(() => {});
        await inputDone.catch(() => {});
        await port.close().catch(() => {});
      }
    } catch (_err) {
      // User cancelled or no serial scale connected — fall back to manual input
    }
  }

  const manual = window.prompt(
    'Weighing Scale (Manual Fallback): Enter weight reading',
    currentValue !== undefined && currentValue !== null ? String(currentValue) : ''
  );
  if (manual === null) return null;
  const parsed = parseScaleWeight(manual);
  if (parsed === null) {
    throw new Error('Invalid weight reading.');
  }
  return { weight: parsed, source: 'MANUAL' };
}
