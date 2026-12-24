import React, { useCallback, useEffect, useRef, useState } from 'react';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  return reduced;
}

/* ============================================================================
   1. React Bits 风格：BlurText（柔和去模糊聚焦文字入场）
============================================================================ */
interface BlurTextProps {
  lines: string[];
  className?: string;
  delayStepMs?: number;
}

export const BlurText: React.FC<BlurTextProps> = ({
  lines,
  className,
  delayStepMs = 110,
}) => {
  const reduced = usePrefersReducedMotion();
  const [visible, setVisible] = useState(reduced);

  useEffect(() => {
    if (reduced) {
      setVisible(true);
      return;
    }
    const raf = window.requestAnimationFrame(() => setVisible(true));
    return () => window.cancelAnimationFrame(raf);
  }, [reduced]);

  return (
    <h1 className={className}>
      {lines.map((line, idx) => (
        <span
          key={idx}
          style={{
            display: 'block',
            opacity: visible ? 1 : 0,
            filter: visible ? 'blur(0px)' : 'blur(6px)',
            transform: visible ? 'translateY(0)' : 'translateY(10px)',
            transition: reduced
              ? 'none'
              : `opacity 380ms cubic-bezier(0.23, 1, 0.32, 1) ${idx * delayStepMs}ms, transform 380ms cubic-bezier(0.23, 1, 0.32, 1) ${idx * delayStepMs}ms, filter 420ms cubic-bezier(0.23, 1, 0.32, 1) ${idx * delayStepMs}ms`,
            willChange: visible ? 'auto' : 'transform, opacity, filter',
          }}
        >
          {line}
        </span>
      ))}
    </h1>
  );
};

/* ============================================================================
   2. React Bits 风格：FadeContent（滚动触发柔和去模糊浮现）
============================================================================ */
interface FadeContentProps {
  children: React.ReactNode;
  delayMs?: number;
  blur?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const FadeContent: React.FC<FadeContentProps> = ({
  children,
  delayMs = 0,
  blur = true,
  className,
  style,
}) => {
  const reduced = usePrefersReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(reduced);

  useEffect(() => {
    if (reduced) {
      setInView(true);
      return;
    }
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: '80px 0px -24px 0px', threshold: 0.05 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduced]);

  return (
    <div
      ref={ref}
      className={className}
      style={{
        ...style,
        opacity: inView ? 1 : 0,
        transform: inView ? 'translateY(0)' : 'translateY(14px)',
        filter: blur ? (inView ? 'blur(0px)' : 'blur(4px)') : undefined,
        transition: reduced
          ? 'none'
          : `opacity 420ms cubic-bezier(0.23, 1, 0.32, 1) ${delayMs}ms, transform 420ms cubic-bezier(0.23, 1, 0.32, 1) ${delayMs}ms, filter 440ms cubic-bezier(0.23, 1, 0.32, 1) ${delayMs}ms`,
      }}
    >
      {children}
    </div>
  );
};

/* ============================================================================
   3. React Bits 风格：SpringStepper（丝滑弹簧指示滑轨步骤条）
============================================================================ */
interface SpringStepperItem {
  id: string;
  label: string;
  sub?: string;
}

interface SpringStepperProps {
  items: SpringStepperItem[];
  activeIndex: number;
  accentColor?: string;
  onChange: (index: number) => void;
}

export const SpringStepper: React.FC<SpringStepperProps> = ({
  items,
  activeIndex,
  accentColor = '#B8483E',
  onChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [pillStyle, setPillStyle] = useState<{ left: number; width: number }>({ left: 0, width: 0 });

  const updateIndicator = useCallback(() => {
    const btn = btnRefs.current[activeIndex];
    const container = containerRef.current;
    if (!btn || !container) return;
    setPillStyle({
      left: btn.offsetLeft,
      width: btn.offsetWidth,
    });
  }, [activeIndex]);

  useEffect(() => {
    updateIndicator();
    window.addEventListener('resize', updateIndicator);
    return () => window.removeEventListener('resize', updateIndicator);
  }, [updateIndicator, items.length]);

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label="住院天数步骤切换"
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 4,
        padding: 4,
        borderRadius: 12,
        background: '#f5f8fa',
        border: '1px solid #e2e8f0',
      }}
    >
      {pillStyle.width > 0 && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 4,
            bottom: 4,
            left: 0,
            width: pillStyle.width,
            transform: `translateX(${pillStyle.left}px)`,
            borderRadius: 8,
            background: accentColor,
            transition:
              'transform 260ms cubic-bezier(0.23, 1, 0.32, 1), width 260ms cubic-bezier(0.23, 1, 0.32, 1)',
            pointerEvents: 'none',
          }}
        />
      )}
      {items.map((item, idx) => {
        const isActive = idx === activeIndex;
        return (
          <button
            key={item.id}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(idx)}
            style={{
              position: 'relative',
              zIndex: 1,
              border: 'none',
              background: 'transparent',
              padding: '7px 14px',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              color: isActive ? '#ffffff' : '#455565',
              transition: 'color 180ms ease',
            }}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
};

/* ============================================================================
   4. React Bits 风格：AnimatedList（支持键盘 ↑/↓ 聚焦与错峰柔和入场）
============================================================================ */
interface AnimatedListProps<T> {
  items: T[];
  keyExtractor: (item: T) => string;
  renderItem: (item: T, index: number, isFocused: boolean) => React.ReactNode;
  onSelect: (item: T) => void;
  ariaLabel?: string;
}

export function AnimatedList<T>({
  items,
  keyExtractor,
  renderItem,
  onSelect,
  ariaLabel,
}: AnimatedListProps<T>) {
  const [focusedIdx, setFocusedIdx] = useState<number>(-1);
  const reduced = usePrefersReducedMotion();

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (items.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setFocusedIdx((prev) => (prev + 1) % items.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setFocusedIdx((prev) => (prev <= 0 ? items.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && focusedIdx >= 0 && focusedIdx < items.length) {
      e.preventDefault();
      onSelect(items[focusedIdx]);
    }
  };

  return (
    <div
      role="listbox"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      style={{ outline: 'none' }}
    >
      {items.map((item, idx) => (
        <div
          key={keyExtractor(item)}
          role="option"
          aria-selected={focusedIdx === idx}
          onMouseEnter={() => setFocusedIdx(idx)}
          style={{
            borderRadius: 8,
            outline: focusedIdx === idx ? '1.5px solid rgba(2, 120, 199, 0.25)' : 'none',
            animation: reduced ? 'none' : `rbListIn 280ms cubic-bezier(0.23, 1, 0.32, 1) ${Math.min(idx * 45, 220)}ms both`,
          }}
        >
          {renderItem(item, idx, focusedIdx === idx)}
        </div>
      ))}
    </div>
  );
}

/* ============================================================================
   5. Codrops 风格：ScrollJourneyPath（随滚动自绘 SVG 生命呼吸轨迹 + 呼吸光点）
============================================================================ */
interface ScrollJourneyPathProps {
  targetRef: React.RefObject<HTMLDivElement | null>;
}

export const ScrollJourneyPath: React.FC<ScrollJourneyPathProps> = ({ targetRef }) => {
  const reduced = usePrefersReducedMotion();
  const pathRef = useRef<SVGPathElement | null>(null);
  const [progress, setProgress] = useState(reduced ? 1 : 0.14);
  const [pathLength, setPathLength] = useState(1400);
  const [beadPos, setBeadPos] = useState<{ x: number; y: number }>({ x: 80, y: 12 });

  useEffect(() => {
    if (pathRef.current) {
      setPathLength(pathRef.current.getTotalLength());
    }
  }, []);

  useEffect(() => {
    if (reduced) {
      setProgress(1);
      return;
    }
    let rafId = 0;
    const update = () => {
      const el = targetRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      // 当浮岛顶部进入视口 75% 开始绘制，直到浮岛底部滚过视口 45% 完成绘制
      const total = Math.max(rect.height - vh * 0.25, 320);
      const passed = vh * 0.72 - rect.top;
      const raw = Math.max(0.06, Math.min(1, passed / total));
      setProgress(raw);
      if (pathRef.current) {
        const len = pathRef.current.getTotalLength();
        const pt = pathRef.current.getPointAtLength(len * raw);
        setBeadPos({ x: pt.x, y: pt.y });
      }
    };

    const onScroll = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [reduced, targetRef]);

  // 一条贯穿 Iwatsuki 浮岛的柔和 S 形呼吸曲线
  const d =
    'M 90 24 C 310 24, 960 40, 1080 185 C 1150 280, 180 340, 120 480 C 70 600, 1060 660, 1090 820 C 1110 930, 260 950, 140 1075';

  return (
    <svg
      className="jm-scroll-path-svg no-print"
      viewBox="0 0 1200 1100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {/* 底层极淡虚线预轨 */}
      <path
        d={d}
        fill="none"
        stroke="#e2e8f0"
        strokeWidth="2.4"
        strokeDasharray="7 9"
        strokeLinecap="round"
      />
      {/* 随滚动实时绘制的医疗蓝呼吸主轨迹 */}
      <path
        ref={pathRef}
        d={d}
        fill="none"
        stroke="url(#jmBreathGrad)"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeDasharray={pathLength}
        strokeDashoffset={Math.max(0, pathLength * (1 - progress))}
      />
      {/* 轨迹前端呼吸光点 */}
      <circle cx={beadPos.x} cy={beadPos.y} r="9" fill="rgba(2, 120, 199, 0.16)" />
      <circle cx={beadPos.x} cy={beadPos.y} r="4.5" fill="#0278C7" stroke="#ffffff" strokeWidth="2" />
      <defs>
        <linearGradient id="jmBreathGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#0278C7" stopOpacity="0.62" />
          <stop offset="52%" stopColor="#D46458" stopOpacity="0.58" />
          <stop offset="100%" stopColor="#1E876C" stopOpacity="0.72" />
        </linearGradient>
      </defs>
    </svg>
  );
};
