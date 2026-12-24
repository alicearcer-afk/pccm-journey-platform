import React, { useEffect, useState } from 'react';

interface BackToTopButtonProps {
  /** 向下滚动超过该像素阈值后显示按钮（对齐济生会官网 basic.js 的 200px 触发线） */
  threshold?: number;
}

/**
 * 济生会官网（https://www.saiseikai.gr.jp/）右下角圆形回到顶部悬浮按钮 1:1 复刻组件
 * 依据 REA 实测证据：
 * - CSS: common_css_main.css_261009 (.pagetop / .pagetop--show / .pagetop a / .ico_svg)
 * - JS:  common/js/basic.js?250711 (start: top top-=200 显隐控制)
 * - SVG: saiseikai.gr.jp 首页 .ico_angle-up 原生圆润向上箭头路径
 */
export const BackToTopButton: React.FC<BackToTopButtonProps> = ({ threshold = 200 }) => {
  const [visible, setVisible] = useState<boolean>(false);

  useEffect(() => {
    const syncVisibility = () => {
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      setVisible(y >= threshold);
    };

    syncVisibility();
    window.addEventListener('scroll', syncVisibility, { passive: true });
    window.addEventListener('resize', syncVisibility, { passive: true });
    return () => {
      window.removeEventListener('scroll', syncVisibility);
      window.removeEventListener('resize', syncVisibility);
    };
  }, [threshold]);

  const handleScrollToTop = () => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: 0,
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
  };

  return (
    <div className="sk-pagetop__wrp no-print">
      <div className={`sk-pagetop${visible ? ' sk-pagetop--show' : ''}`}>
        <button
          type="button"
          className="sk-pagetop-btn"
          onClick={handleScrollToTop}
          aria-label="回到页面顶部"
          title="回到顶部"
          tabIndex={visible ? 0 : -1}
          aria-hidden={!visible}
        >
          <svg
            className="sk-pagetop-ico"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <path
              className="sk-pagetop-svg-path"
              d="M11.0225 3.39054L4.39222 9.63533C4.26793 9.75143 4.1693 9.88957 4.10198 10.0418C4.03466 10.194 4 10.3572 4 10.5221C4 10.687 4.03466 10.8502 4.10198 11.0024C4.1693 11.1546 4.26793 11.2927 4.39222 11.4089C4.64067 11.6415 4.97679 11.772 5.32711 11.772C5.67744 11.772 6.01351 11.6415 6.26197 11.4089L10.6778 7.24983L10.6778 20.751C10.6778 21.0823 10.8175 21.4 11.0661 21.6342C11.3148 21.8684 11.6521 22 12.0038 22C12.3555 22 12.6928 21.8684 12.9415 21.6342C13.1902 21.4 13.3299 21.0823 13.3299 20.751L13.3299 7.28729L17.7324 11.4463C17.8557 11.5634 18.0023 11.6563 18.1639 11.7197C18.3255 11.7831 18.4989 11.8158 18.6739 11.8158C18.849 11.8158 19.0223 11.7831 19.1839 11.7197C19.3454 11.6563 19.4921 11.5634 19.6154 11.4463C19.7383 11.3296 19.8355 11.1912 19.9015 11.039C19.9675 10.8869 20.001 10.7239 20 10.5596C20.001 10.3952 19.9675 10.2322 19.9015 10.0801C19.8355 9.92791 19.7383 9.7895 19.6154 9.6728L12.9851 3.42801C12.8636 3.29681 12.7143 3.19099 12.5469 3.11733C12.3794 3.04366 12.1974 3.00378 12.0126 3.00026C11.8278 2.99673 11.6443 3.02963 11.4738 3.09684C11.3033 3.16405 11.1496 3.26409 11.0225 3.39054Z"
            />
          </svg>
        </button>
      </div>
    </div>
  );
};
