import React, { useEffect, useState } from 'react';
import {
  Building2,
  ChevronRight,
  Heart,
  Lock,
  Stethoscope,
  UserRound,
} from 'lucide-react';
import { AuthUser, PatientRecord, PortalRole } from '../api';
import { BlurText } from './motion/MotionPrimitives';
import { FrostedBreathOrb3D } from './motion/FrostedBreathOrb3D';

interface HeroSlide {
  id: string;
  src: string;
  alt: string;
  objectPosition: string;
  /** 复刻济生会 copyWhiteArray 机制：深色/湛蓝天空底图自动平滑切换为白色标题，亮浅底图切换为深蓝标题 */
  copyTone: 'blue' | 'white';
}

const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'houdao-autumn',
    src: '/assets/hero_houdao_stone.jpg',
    alt: '北京大学医学部秋日银杏与厚道石',
    objectPosition: '62% 46%',
    copyTone: 'blue',
  },
  {
    id: 'pku-gate-stone',
    src: '/assets/hero_pku_gate_stone.jpg',
    alt: '晴空下的北京大学医学部校名石与主楼',
    objectPosition: '50% 42%',
    copyTone: 'white',
  },
  {
    id: 'pku-campus-dawn',
    src: '/assets/hero_pku_campus_dawn.jpg',
    alt: '晨光中的北京大学医学部校园全景',
    objectPosition: '50% 44%',
    copyTone: 'white',
  },
  {
    id: 'houdao-sunrise',
    src: '/assets/hero_pku_houdao_sunrise.jpg',
    alt: '日出晨曦中的北医厚道巨石',
    objectPosition: '54% 52%',
    copyTone: 'blue',
  },
];

interface SaiseikaiHeroProps {
  currentUser: AuthUser;
  role: PortalRole;
  activePatient: PatientRecord;
  onRequestSwitchRole: (targetRole: PortalRole) => void;
  onJumpB6: () => void;
  onOpenPatientProfile: () => void;
}

export const SaiseikaiHero: React.FC<SaiseikaiHeroProps> = ({
  currentUser,
  role,
  activePatient,
  onRequestSwitchRole,
  onJumpB6,
  onOpenPatientProfile,
}) => {
  const [slideIndex, setSlideIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  // 1:1 复刻济生会官网 Splide 轮播节奏：4500ms 自动淡入淡出切换
  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  const currentSlide = HERO_SLIDES[slideIndex] ?? HERO_SLIDES[0];
  const isWhiteCopy = currentSlide.copyTone === 'white';
  const portals: Array<{
    id: PortalRole;
    title: string;
    desc: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'department',
      title: '科室管理',
      desc: '建档、警报处置与终审投放',
      icon: <Building2 size={26} strokeWidth={1.75} />,
    },
    {
      id: 'nurse',
      title: '责任护理',
      desc: `当前负责：${activePatient.assignedNurseName}`,
      icon: <Stethoscope size={26} strokeWidth={1.75} />,
    },
    {
      id: 'patient',
      title: '患者自述',
      desc: `${activePatient.nickname}记录心情与看图`,
      icon: <UserRound size={26} strokeWidth={1.75} />,
    },
    {
      id: 'family',
      title: '亲属陪伴',
      desc: `${activePatient.familyAccounts.length} 位实名家属协同祝福`,
      icon: <Heart size={26} strokeWidth={1.75} />,
    },
  ];

  return (
    <div className="no-print">
      <section className={`sk-hero ${isWhiteCopy ? 'sk-hero--white' : 'sk-hero--blue'}`} aria-label="北京大学医学部呼吸与危重症医学人文首屏">
        {/* 复刻济生会 .lcl-hero-bg 多图 1s 平滑淡入淡出全幅轮播 */}
        <div className="sk-hero-slides" aria-hidden="true">
          {HERO_SLIDES.map((slide, idx) => (
            <div
              key={slide.id}
              className={`sk-hero-slide ${idx === slideIndex ? 'is-active' : ''}`}
            >
              <img
                src={slide.src}
                alt={slide.alt}
                style={{ objectPosition: slide.objectPosition }}
              />
            </div>
          ))}
        </div>

        {/* 极轻空气感过渡层，随当前图片明暗平滑适配，不糊白实景大片 */}
        <div className="sk-hero-veil" aria-hidden="true" />

        <div className="sk-hero-content">
          <div className="sk-hero-tagline">
            <BlurText
              lines={['医护守护', '患者发声', '亲情与呼吸同行']}
              className={`sk-hero-motto ${isWhiteCopy ? 'is-white' : ''}`}
              delayStepMs={130}
            />
            <p className={`sk-hero-desc ${isWhiteCopy ? 'is-white' : ''}`}>
              以图形医学记录从住院每一天到出院后三周的真实历程，让诊疗、心声与家人陪伴汇聚在同一张地图上。
            </p>

            <button
              type="button"
              className="sk-hero-patient-bar sk-hero-patient-btn"
              onClick={onOpenPatientProfile}
              aria-label={`查看 ${activePatient.name} 个人档案信息`}
            >
              <img src={activePatient.avatar} alt={activePatient.name} />
              <div style={{ fontSize: 13, textAlign: 'left' }}>
                <strong style={{ color: '#222', fontSize: 14 }}>
                  {activePatient.name}
                  <span style={{ fontWeight: 500, color: '#5b6c7d', marginLeft: 8 }}>
                    {activePatient.gender} {activePatient.age}岁  {activePatient.bedNo}
                  </span>
                </strong>
                <div style={{ color: '#676767', fontSize: 12 }}>
                  主管医生 {activePatient.doctor} ／ 责任护士 {activePatient.assignedNurseName} ／{' '}
                  {activePatient.reviewState.status === 'published'
                    ? '地图已终审投放'
                    : activePatient.reviewState.status === 'nurse_reviewed'
                      ? '待科室终审'
                      : '待护士初审'}
                </div>
              </div>
              <span className="sk-hero-patient-cta">
                个人信息
                <ChevronRight size={15} />
              </span>
            </button>
          </div>

          <FrostedBreathOrb3D onClick={onJumpB6} />
        </div>

        {/* 1:1 复刻济生会官网底部居中圆点分页 + 白底蓝框暂停/播放按钮 */}
        <div className="sk-hero-controller" role="group" aria-label="首屏实景轮播控制">
          <ul className="sk-hero-dots">
            {HERO_SLIDES.map((slide, idx) => (
              <li key={slide.id}>
                <button
                  type="button"
                  className={`sk-hero-dot ${idx === slideIndex ? 'is-active' : ''}`}
                  aria-label={`切换到第 ${idx + 1} 张实景：${slide.alt}`}
                  aria-current={idx === slideIndex ? 'true' : undefined}
                  onClick={() => setSlideIndex(idx)}
                />
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="sk-hero-toggle"
            onClick={() => setIsPaused((p) => !p)}
            aria-label={isPaused ? '继续自动轮播' : '暂停自动轮播'}
            title={isPaused ? '继续轮播' : '暂停轮播'}
          >
            {isPaused ? (
              <span className="sk-hero-toggle-play" aria-hidden="true" />
            ) : (
              <span className="sk-hero-toggle-pause" aria-hidden="true" />
            )}
          </button>
        </div>
      </section>

      {/* 济生会标志性跨界浮起四方实名入口坞（居家随访已收归至各端工作台下） */}
      <div className="sk-portal-dock-band">
        <div className="sk-portal-dock" role="tablist" aria-label="四方实名角色入口">
          {portals.map((p) => {
            const isCurrent = role === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                className={`sk-portal-card ${isCurrent ? 'active' : 'sk-portal-card--locked'}`}
                onClick={() => onRequestSwitchRole(p.id)}
              >
                <div className="sk-portal-icon-ring">{p.icon}</div>
                <h2 className="sk-portal-card-title">
                  {p.title}
                  {!isCurrent && <Lock size={13} style={{ marginLeft: 5, opacity: 0.55 }} />}
                </h2>
                <p className="sk-portal-card-desc">
                  {isCurrent ? `当前实名登录：${currentUser.displayName}` : `${p.desc}（需切换账号登录）`}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
