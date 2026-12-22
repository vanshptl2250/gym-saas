import NumberFlow from '@number-flow/react';
import confetti from 'canvas-confetti';
import { motion } from 'framer-motion';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { BillingCycle } from '../types/platform';

function useIsDesktop(query = '(min-width: 768px)'): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia(query);
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches);
    setMatches(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

interface PricingBillingSwitchProps {
  billingCycle: BillingCycle;
  onChange: (next: BillingCycle) => void;
  saveLabel?: string;
}

export function PricingBillingSwitch({
  billingCycle,
  onChange,
  saveLabel = 'Save',
}: PricingBillingSwitchProps) {
  const switchRef = useRef<HTMLButtonElement>(null);
  const isYearly = billingCycle === 'yearly';

  function fireConfetti() {
    const el = switchRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    confetti({
      particleCount: 50,
      spread: 60,
      origin: {
        x: x / window.innerWidth,
        y: y / window.innerHeight,
      },
      colors: ['#2563eb', '#3b82f6', '#60a5fa', '#22c55e', '#f8fafc'],
      ticks: 200,
      gravity: 1.2,
      decay: 0.94,
      startVelocity: 30,
      shapes: ['circle'],
    });
  }

  function handleToggle() {
    const nextYearly = !isYearly;
    onChange(nextYearly ? 'yearly' : 'monthly');
    if (nextYearly) {
      fireConfetti();
    }
  }

  function handleSelectMonthly() {
    if (isYearly) onChange('monthly');
  }

  function handleSelectYearly() {
    if (!isYearly) {
      onChange('yearly');
      fireConfetti();
    }
  }

  return (
    <div className="lp-switch-wrap" role="group" aria-label="Billing interval">
      <button
        type="button"
        className={`lp-switch-label${!isYearly ? ' is-active' : ''}`}
        onClick={handleSelectMonthly}
      >
        Monthly
      </button>

      <button
        ref={switchRef}
        type="button"
        role="switch"
        aria-checked={isYearly}
        aria-label="Toggle annual billing"
        className={`lp-switch-track${isYearly ? ' is-checked' : ''}`}
        onClick={handleToggle}
      >
        <motion.span
          className="lp-switch-thumb"
          layout
          transition={{ type: 'spring', stiffness: 500, damping: 32 }}
        />
      </button>

      <button
        type="button"
        className={`lp-switch-label${isYearly ? ' is-active' : ''}`}
        onClick={handleSelectYearly}
      >
        <span>Annual billing</span>
        <span className="lp-switch-save">({saveLabel})</span>
      </button>
    </div>
  );
}

interface AnimatedInrPriceProps {
  paise: number;
}

export function AnimatedInrPrice({ paise }: AnimatedInrPriceProps) {
  const safePaise = Number.isFinite(paise) ? paise : 0;
  const rupees = safePaise / 100;
  const hasDecimals = safePaise % 100 !== 0;

  return (
    <strong className="tabular-nums lp-price-flow">
      <NumberFlow
        value={rupees}
        locales="en-IN"
        format={{
          style: 'currency',
          currency: 'INR',
          minimumFractionDigits: hasDecimals ? 2 : 0,
          maximumFractionDigits: hasDecimals ? 2 : 0,
        }}
        transformTiming={{
          duration: 500,
          easing: 'ease-out',
        }}
        willChange
      />
    </strong>
  );
}

interface MotionPlanCardProps {
  index: number;
  total: number;
  highlighted: boolean;
  className: string;
  style?: CSSProperties;
  children: ReactNode;
}

export function MotionPlanCard({
  index,
  total,
  highlighted,
  className,
  style,
  children,
}: MotionPlanCardProps) {
  const isDesktop = useIsDesktop('(min-width: 768px)');
  const applySpread = isDesktop && total === 3;
  const isLeft = applySpread && index === 0;
  const isRight = applySpread && index === 2;
  const isSide = isLeft || isRight;

  return (
    <motion.article
      initial={isDesktop ? { y: 50, opacity: 1 } : false}
      whileInView={
        applySpread
          ? {
              y: highlighted ? -20 : 0,
              opacity: 1,
              x: isRight ? -24 : isLeft ? 24 : 0,
              scale: isSide ? 0.94 : 1.0,
              rotateY: isLeft ? 8 : isRight ? -8 : 0,
            }
          : isDesktop
            ? {
                y: highlighted ? -12 : 0,
                opacity: 1,
                scale: 1,
              }
            : { y: 0, opacity: 1 }
      }
      whileHover={
        isDesktop
          ? {
              y: highlighted ? -26 : -6,
              scale: isSide ? 0.97 : 1.02,
              rotateY: 0,
            }
          : undefined
      }
      viewport={{ once: true, amount: 0.2 }}
      transition={{
        duration: 1.2,
        type: 'spring',
        stiffness: 100,
        damping: 30,
        delay: 0.15,
        opacity: { duration: 0.45 },
      }}
      className={`${className}${isSide ? ' lp-plan-side' : ''}${highlighted ? ' lp-plan-center' : ''}`}
      style={{
        ...style,
        transformOrigin: isLeft ? 'right center' : isRight ? 'left center' : 'center center',
        zIndex: highlighted ? 10 : isSide ? 1 : 2,
      }}
    >
      {children}
    </motion.article>
  );
}
