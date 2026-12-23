import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles, Trophy } from 'lucide-react';

const CONFETTI_PIECES = [
  { x: -110, y: -70, color: 'bg-amber-400', delay: 0 },
  { x: -75, y: -105, color: 'bg-indigo-500', delay: 0.05 },
  { x: -35, y: -120, color: 'bg-emerald-400', delay: 0.08 },
  { x: 0, y: -130, color: 'bg-rose-500', delay: 0.03 },
  { x: 40, y: -118, color: 'bg-cyan-400', delay: 0.07 },
  { x: 80, y: -100, color: 'bg-violet-500', delay: 0.04 },
  { x: 115, y: -65, color: 'bg-yellow-400', delay: 0.09 },
  { x: -95, y: 20, color: 'bg-pink-400', delay: 0.06 },
  { x: 95, y: 15, color: 'bg-emerald-500', delay: 0.02 },
];

export default function PointsCelebration({ event }) {
  return (
    <AnimatePresence>
      {event && (
        <div
          data-testid="points-celebration"
          className="fixed inset-x-0 top-24 z-50 flex flex-col items-center justify-center pointer-events-none px-4"
        >
          <div className="relative flex items-center justify-center">
            {CONFETTI_PIECES.map((piece, idx) => (
              <motion.span
                key={idx}
                initial={{ opacity: 1, x: 0, y: 0, scale: 0.4, rotate: 0 }}
                animate={{
                  opacity: [1, 1, 0],
                  x: piece.x,
                  y: piece.y,
                  scale: [0.6, 1.2, 0.8],
                  rotate: (idx % 2 === 0 ? 1 : -1) * 180,
                }}
                transition={{ duration: 1.5, delay: piece.delay, ease: 'easeOut' }}
                className={`absolute w-2.5 h-2.5 rounded-sm ${piece.color}`}
              />
            ))}

            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.85 }}
              animate={{ opacity: 1, y: -10, scale: 1 }}
              exit={{ opacity: 0, y: -42, scale: 0.9 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              className="inline-flex items-center gap-2.5 px-5 py-3 rounded-2xl bg-gradient-to-r from-indigo-600 via-violet-600 to-amber-500 text-white font-extrabold text-sm shadow-2xl border border-white/25"
            >
              {event.type === 'milestone' ? (
                <Trophy className="w-5 h-5 text-amber-200 shrink-0" />
              ) : (
                <Sparkles className="w-5 h-5 text-amber-200 shrink-0" />
              )}
              <span>{event.label}</span>
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
}
