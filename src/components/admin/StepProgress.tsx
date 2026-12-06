import React from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";

export interface StepItem<T extends number = number> {
  step: T;
  title: string;
}

export interface StepProgressProps<T extends number = number> {
  steps: readonly StepItem<T>[];
  currentStep: T;
  onStepClick?: (step: T) => void;
  className?: string;
}

function AnimatedCheckIcon({ reduced }: { reduced: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className="w-4 h-4 text-white"
      aria-hidden="true"
    >
      <motion.path
        d="M5 13l4 4L19 7"
        stroke="currentColor"
        strokeWidth={2.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reduced ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={reduced ? { duration: 0 } : { duration: 0.32, ease: "easeOut", delay: 0.06 }}
      />
    </svg>
  );
}

/**
 * Thanh tiến độ nhiều bước nằm bên trên, căn giữa, không khung bọc ngoài.
 * Có hiệu ứng vẽ nét tick (✓) và chạy thanh nối mượt khi hoàn thành bước.
 */
export function StepProgress<T extends number = number>({
  steps,
  currentStep,
  onStepClick,
  className = "",
}: StepProgressProps<T>) {
  const reduced = Boolean(useReducedMotion());

  const containerWidth = className || (steps.length >= 3 ? "max-w-3xl" : "max-w-lg");

  return (
    <div className={`w-full mx-auto py-2 px-2 ${containerWidth}`}>
      <div className="flex items-start justify-center">
        {steps.map((s, idx) => {
          const isDone = currentStep > s.step;
          const isCurrent = currentStep === s.step;
          const isLast = idx === steps.length - 1;

          return (
            <React.Fragment key={s.step}>
              <button
                type="button"
                disabled={!isDone || !onStepClick}
                onClick={() => {
                  if (isDone && onStepClick) onStepClick(s.step);
                }}
                className={`flex flex-col items-center shrink-0 w-28 sm:w-36 group ${
                  isDone && onStepClick ? "cursor-pointer" : "cursor-default"
                }`}
              >
                <motion.span
                  key={isDone ? `done-${s.step}` : isCurrent ? `cur-${s.step}` : `todo-${s.step}`}
                  initial={
                    reduced
                      ? false
                      : isDone
                        ? { scale: 0.82 }
                        : isCurrent
                          ? { scale: 0.92 }
                          : false
                  }
                  animate={{ scale: 1 }}
                  transition={
                    reduced
                      ? { duration: 0 }
                      : { type: "spring", stiffness: 420, damping: 20 }
                  }
                  className={`w-8 h-8 rounded-full text-xs font-bold flex items-center justify-center transition-colors ${
                    isCurrent
                      ? "bg-primary text-white ring-2 ring-primary ring-offset-2 ring-offset-background"
                      : isDone
                        ? "bg-primary text-white group-hover:bg-primary-dark shadow-xs"
                        : "bg-surface border border-border text-muted"
                  }`}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {isDone ? (
                      <motion.span
                        key="check"
                        className="flex items-center justify-center"
                        initial={reduced ? false : { opacity: 0, scale: 0.7 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={reduced ? undefined : { opacity: 0, scale: 0.7 }}
                        transition={{ duration: 0.16 }}
                      >
                        <AnimatedCheckIcon reduced={reduced} />
                      </motion.span>
                    ) : (
                      <motion.span
                        key="num"
                        initial={reduced ? false : { opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={reduced ? undefined : { opacity: 0, scale: 0.8 }}
                        transition={{ duration: 0.14 }}
                      >
                        {s.step}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </motion.span>

                <span
                  className={`mt-2 text-xs font-semibold text-center leading-tight transition-colors ${
                    isCurrent || isDone ? "text-primary-dark" : "text-muted"
                  }`}
                >
                  {s.title}
                </span>
              </button>

              {!isLast && (
                <div className="flex-1 flex items-center h-8 -mx-4 sm:-mx-5">
                  <div className="relative h-0.5 w-full rounded-full bg-border overflow-hidden">
                    <motion.div
                      className="absolute inset-0 bg-primary rounded-full origin-left"
                      initial={false}
                      animate={{ scaleX: currentStep > s.step ? 1 : 0 }}
                      transition={reduced ? { duration: 0 } : { duration: 0.35, ease: "easeOut" }}
                    />
                  </div>
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
