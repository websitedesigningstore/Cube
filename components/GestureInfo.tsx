import React from 'react';
import { GestureType } from '../types';
import { Hand, BoxSelect, Maximize2, RotateCw, Ban, Users } from 'lucide-react';

interface GestureInfoProps {
  currentGesture: GestureType;
}

const GestureInfo: React.FC<GestureInfoProps> = ({ currentGesture }) => {
  const gestures = [
    {
      type: GestureType.GRAB,
      label: 'Grab & Move',
      desc: 'Pinch Thumb + Index',
      icon: <Hand className="w-5 h-5" />,
      color: 'text-pink-400',
    },
    {
      type: GestureType.TWO_HANDED,
      label: 'Dual Control',
      desc: 'Pinch Both Hands',
      icon: <Users className="w-5 h-5" />,
      color: 'text-green-400',
    },
    {
      type: GestureType.SCALE,
      label: 'Scale',
      desc: 'Pinch & Move In/Out',
      icon: <Maximize2 className="w-5 h-5" />,
      color: 'text-blue-400',
    },
    {
      type: GestureType.ROTATE,
      label: 'Rotate',
      desc: 'Index Pointing',
      icon: <RotateCw className="w-5 h-5" />,
      color: 'text-yellow-400',
    },
    {
      type: GestureType.RELEASE,
      label: 'Release',
      desc: 'Open Palm',
      icon: <Ban className="w-5 h-5" />,
      color: 'text-gray-400',
    },
  ];

  return (
    <div className="absolute top-4 left-4 z-10 bg-slate-800/80 backdrop-blur-md p-4 rounded-xl border border-slate-700 shadow-xl max-w-xs text-white">
      <h2 className="text-lg font-bold mb-3 flex items-center gap-2">
        <BoxSelect className="text-indigo-400" />
        Gesture Controls
      </h2>
      
      <div className="space-y-2">
        {gestures.map((g) => (
          <div
            key={g.type}
            className={`flex items-center justify-between p-2 rounded-lg transition-all ${
              currentGesture === g.type
                ? 'bg-slate-700/80 border-l-4 border-indigo-500'
                : 'opacity-60'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className={g.color}>{g.icon}</span>
              <div className="flex flex-col">
                <span className="text-sm font-semibold">{g.label}</span>
                <span className="text-xs text-slate-400">{g.desc}</span>
              </div>
            </div>
            {currentGesture === g.type && (
              <span className="flex h-2 w-2 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
              </span>
            )}
          </div>
        ))}
      </div>
      
      <div className="mt-4 pt-3 border-t border-slate-700 text-xs text-slate-500">
        Status: <span className="text-slate-300 font-mono">{currentGesture}</span>
      </div>
    </div>
  );
};

export default GestureInfo;