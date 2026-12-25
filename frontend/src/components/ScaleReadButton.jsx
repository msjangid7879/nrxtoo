import React, { useState } from 'react';
import { Scale } from 'lucide-react';
import { readScaleWeightOnce } from '../utils/scaleBridge.js';

export const ScaleReadButton = ({ onWeight, currentValue = '', className = '' }) => {
  const [reading, setReading] = useState(false);

  const handleRead = async () => {
    setReading(true);
    try {
      const res = await readScaleWeightOnce({ currentValue });
      if (res && res.weight !== undefined && onWeight) {
        onWeight(String(res.weight));
      }
    } catch (err) {
      alert(err.message || 'Could not read weight.');
    } finally {
      setReading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleRead}
      disabled={reading}
      title="Read from Weighing Scale (Web Serial / Manual)"
      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-[10px] font-medium text-neutral-700 cursor-pointer shrink-0 ${className}`}
    >
      <Scale className="w-3 h-3 text-amber-700" />
      <span>{reading ? '...' : 'Scale'}</span>
    </button>
  );
};
