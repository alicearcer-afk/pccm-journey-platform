import React from 'react';
import {
  AlertTriangle,
  Bell,
  Bot,
  LogOut,
  Menu,
  PhoneCall,
  ShieldCheck,
  Type,
} from 'lucide-react';
import { AuthUser, NavSection, PatientRecord, PortalRole } from '../api';

interface SaiseikaiHeaderProps {
  currentUser: AuthUser;
  role: PortalRole;
  activeSection: NavSection;
  activePatient: PatientRecord | null;
  openAlertsCount: number;
  redAlertsCount: number;
  elderMode: boolean;
  onSelectSection: (s: NavSection) => void;
  onJumpFollowup: () => void;
  onToggleElderMode: () => void;
  onOpenEmergencyCard: () => void;
  onOpenAgent: () => void;
  onOpenDrawerMenu: () => void;
  onLogout: () => void;
}

const ROLE_LABELS: Record<PortalRole, string> = {
  department: '科室端',
  nurse: '护士端',
  patient: '患者端',
  family: '家属端',
};

export const SaiseikaiHeader: React.FC<SaiseikaiHeaderProps> = ({
  currentUser,
  role,
  activeSection,
  activePatient,
  openAlertsCount,
  redAlertsCount,
  elderMode,
  onSelectSection,
  onJumpFollowup,
  onToggleElderMode,
  onOpenEmergencyCard,
  onOpenAgent,
  onOpenDrawerMenu,
  onLogout,
}) => {
  const isClinician = role === 'department' || role === 'nurse';
  const pendingBriefsCount = activePatient
    ? activePatient.dailyBriefs.filter((b) => b.status === 'pending').length
    : 0;

  const navItems: Array<{ id: NavSection; label: string; badge?: string }> = [
    { id: 'workbench', label: `${ROLE_LABELS[role]}工作台` },
    ...(activePatient ? [{ id: 'map' as NavSection, label: '旅程地图' }] : []),
    ...(isClinician && activePatient ? [{ id: 'swimlane' as NavSection, label: '泳道矩阵' }] : []),
    ...(isClinician && activePatient
      ? [
          {
            id: 'briefs' as NavSection,
            label: '每日简报',
            badge: String(pendingBriefsCount || ''),
          },
        ]
      : []),
    ...(activePatient ? [{ id: 'b6' as NavSection, label: '数字孪生' }] : []),
    ...(role === 'department' ? [{ id: 'accounts' as NavSection, label: '账号与权限' }] : []),
  ];

  return (
    <header className="sk-header no-print">
      <div className="sk-header-inner">
        <div className="sk-brand">
          <div className="sk-crest" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <defs>
                <linearGradient id="crestGlass" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#3EADC4" />
                  <stop offset="100%" stopColor="#004098" />
                </linearGradient>
              </defs>
              <circle cx="12" cy="12" r="9.5" stroke="url(#crestGlass)" strokeWidth="1.6" fill="rgba(2, 120, 199, 0.08)" />
              <path
                d="M12 6.5V12.5M12 10.5C9.8 10.5 7.5 11.8 7.5 14.3C7.5 16.1 8.8 17 10.1 17C11.2 17 12 16 12 14.8M12 10.5C14.2 10.5 16.5 11.8 16.5 14.3C16.5 16.1 15.2 17 13.9 17C12.8 17 12 16 12 14.8"
                stroke="url(#crestGlass)"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div className="sk-brand-text">
            <div className="sk-brand-sub">北京大学医学部 医学人文学院 呼吸与危重症医学科</div>
            <div className="sk-brand-title">患者全周期生命旅程共创平台</div>
          </div>
        </div>

        <div className="sk-header-right">
          <div className="sk-utility-row">
            <button
              type="button"
              className={`sk-pill sk-pill-alert ${redAlertsCount > 0 ? 'urgent' : 'sk-mobile-drawer-only'}`}
              onClick={() => (isClinician ? onSelectSection('workbench') : onJumpFollowup())}
              aria-label="查看实时异常预警"
            >
              {redAlertsCount > 0 ? <AlertTriangle size={15} /> : <Bell size={15} />}
              <span className="num-tabular">
                {redAlertsCount > 0
                  ? `红线警报 ${redAlertsCount} 条`
                  : openAlertsCount > 0
                    ? `待处理提醒 ${openAlertsCount} 条`
                    : '全科监测平稳'}
              </span>
            </button>

            {activePatient && (
              <button type="button" className="sk-pill sk-pill-teal sk-mobile-compact-pill" onClick={onOpenAgent}>
                <Bot size={15} />
                <span className="sk-pill-label-full">呼吸守护助手</span>
                <span className="sk-pill-label-short">助手</span>
              </button>
            )}

            <button
              type="button"
              className={`sk-pill sk-pill-sand sk-mobile-compact-pill ${elderMode ? 'active' : ''}`}
              onClick={onToggleElderMode}
            >
              <Type size={15} />
              <span className="sk-pill-label-full">{elderMode ? '已开大字' : '适老大字'}</span>
              <span className="sk-pill-label-short">大字</span>
            </button>

            {activePatient && (
              <button type="button" className="sk-pill sk-pill-outline sk-mobile-drawer-only" onClick={onOpenEmergencyCard}>
                <PhoneCall size={14} color="#DE4E31" />
                急救速查
              </button>
            )}

            <button
              type="button"
              className="sk-pill sk-pill-identity sk-mobile-drawer-only"
              onClick={onOpenDrawerMenu}
              title="查看当前登录身份、修改密码与系统设置"
            >
              <ShieldCheck size={14} color="#0278C7" />
              <span>
                {currentUser.displayName}（{ROLE_LABELS[role]}）
              </span>
            </button>

            <button
              type="button"
              className="sk-pill sk-pill-logout sk-mobile-drawer-only"
              onClick={onLogout}
              title="安全退出登录并切换账号"
            >
              <LogOut size={14} />
              退出
            </button>

            <button
              type="button"
              className="sk-menu-fab"
              onClick={onOpenDrawerMenu}
              aria-label="打开患者档案与系统设置菜单"
              title="患者档案 / 密码与安全设置 / Gemini 配置"
            >
              <Menu size={20} />
            </button>
          </div>

          <nav className="sk-nav-row" aria-label="主导航">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`sk-nav-tab ${activeSection === item.id ? 'active' : ''}`}
                onClick={() => onSelectSection(item.id)}
              >
                <span>{item.label}</span>
                {item.badge && item.badge !== '0' && (
                  <span
                    className="num-tabular"
                    style={{
                      background: '#DE4E31',
                      color: '#fff',
                      fontSize: 11,
                      padding: '1px 6px',
                      borderRadius: 999,
                      lineHeight: 1.3,
                    }}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>
      </div>
    </header>
  );
};
