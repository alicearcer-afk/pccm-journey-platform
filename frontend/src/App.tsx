import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AppState,
  AuthUser,
  NavSection,
  PortalRole,
  apiRequest,
  setUnauthorizedHandler,
  speakChinese,
  stopChineseSpeech,
  subscribeSpeechState,
} from './api';
import { LoginPortal } from './components/LoginPortal';
import { SaiseikaiHeader } from './components/SaiseikaiHeader';
import { SaiseikaiHero } from './components/SaiseikaiHero';
import { RoleWorkbench } from './components/RoleWorkbench';
import { JourneyMapCanvas } from './components/JourneyMapCanvas';
import { SwimlaneMatrixView } from './components/SwimlaneMatrixView';
import { B6ReplaySection } from './components/B6ReplaySection';
import { MedicalAgentDrawer } from './components/MedicalAgentDrawer';
import { PatientProfileModal } from './components/PatientProfileModal';
import { DepartmentAccountsPanel } from './components/DepartmentAccountsPanel';
import { BackToTopButton } from './components/BackToTopButton';

const ROLE_NAMES: Record<PortalRole, string> = {
  department: '科室管理员',
  nurse: '责任护士',
  patient: '患者本人',
  family: '实名家属',
};

export const App: React.FC = () => {
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authNotice, setAuthNotice] = useState<string>('');

  const [appState, setAppState] = useState<AppState | null>(null);
  const [loadError, setLoadError] = useState<string>('');
  const [activeSection, setActiveSection] = useState<NavSection>('workbench');
  const [activePatientId, setActivePatientId] = useState<string>('D40826');
  const [elderMode, setElderMode] = useState<boolean>(
    () => localStorage.getItem('pccm_elder_mode') === '1'
  );
  const [geminiKey, setGeminiKey] = useState<string>(() => localStorage.getItem('pccm_gemini_key') ?? '');

  // 双向锚定高亮节点
  const [highlightedNodeId, setHighlightedNodeId] = useState<string | null>(null);
  const [workbenchPageJump, setWorkbenchPageJump] = useState<{ target: 'followup'; seq: number } | null>(null);

  // 弹窗与抽屉
  const [agentOpen, setAgentOpen] = useState<boolean>(false);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [emergencyOpen, setEmergencyOpen] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);

  useEffect(() => subscribeSpeechState(setIsSpeaking), []);

  useEffect(() => {
    if (!emergencyOpen) stopChineseSpeech();
  }, [emergencyOpen]);
  const [patientProfileOpen, setPatientProfileOpen] = useState<boolean>(false);
  const [changePwdOpen, setChangePwdOpen] = useState<boolean>(false);
  const [oldPwd, setOldPwd] = useState<string>('');
  const [newPwd, setNewPwd] = useState<string>('');
  const [pwdError, setPwdError] = useState<string>('');
  const [dismissedAlertSig, setDismissedAlertSig] = useState<string>('');
  const [alertModal, setAlertModal] = useState<{
    title: string;
    guidance: string;
    signals: string[];
  } | null>(null);
  const [toast, setToast] = useState<string>('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3800);
  }, []);

  const jumpToRoleFollowup = useCallback(() => {
    setDismissedAlertSig('');
    setActiveSection('workbench');
    setWorkbenchPageJump({ target: 'followup', seq: Date.now() });
    window.setTimeout(() => {
      const el = document.querySelector('.rea-wb-section');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }, []);

  const fetchScopedState = useCallback(async () => {
    try {
      setLoadError('');
      const data = await apiRequest<AppState>('/api/state');
      setAppState(data);
      if (data.patients.length > 0) {
        setActivePatientId((prev) =>
          data.patients.some((p) => p.id === prev) ? prev : data.patients[0].id
        );
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : '无法连接后端服务');
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setCurrentUser(null);
      setAppState(null);
      setAuthNotice('登录状态已过期或账号权限已变更，请重新登录。');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    apiRequest<{ ok: boolean; user: AuthUser }>('/api/auth/me', { skipAuthRedirect: true })
      .then((res) => {
        if (res.ok && res.user) {
          setCurrentUser(res.user);
        }
      })
      .catch(() => {
        setCurrentUser(null);
      })
      .finally(() => {
        setAuthChecked(true);
      });
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    setActiveSection('workbench');
    fetchScopedState();
  }, [currentUser, fetchScopedState]);

  // 跨设备实时协同：手机或电脑从后台切回前台时自动静默同步最新云端数据
  useEffect(() => {
    if (!currentUser) return;
    let lastSyncMs = Date.now();
    const syncIfStale = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastSyncMs < 4000) return;
      lastSyncMs = now;
      void fetchScopedState();
    };
    document.addEventListener('visibilitychange', syncIfStale);
    window.addEventListener('focus', syncIfStale);
    return () => {
      document.removeEventListener('visibilitychange', syncIfStale);
      window.removeEventListener('focus', syncIfStale);
    };
  }, [currentUser, fetchScopedState]);

  useEffect(() => {
    document.documentElement.classList.toggle('elder-mode', elderMode);
    localStorage.setItem('pccm_elder_mode', elderMode ? '1' : '0');
  }, [elderMode]);

  useEffect(() => {
    if (!emergencyOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEmergencyOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [emergencyOpen]);

  const role: PortalRole = currentUser?.role ?? 'patient';
  const activeNurseId =
    currentUser?.role === 'nurse'
      ? currentUser.linkedEntityId
      : appState?.patients.find((p) => p.id === activePatientId)?.assignedNurseId ?? 'nurse_zhang';
  const activeFamilyId = currentUser?.role === 'family' ? currentUser.linkedEntityId : 'fam_daughter';

  const activePatient = useMemo(() => {
    if (!appState || appState.patients.length === 0) return null;
    return appState.patients.find((p) => p.id === activePatientId) ?? appState.patients[0];
  }, [appState, activePatientId]);

  const handleAuthenticated = (user: AuthUser, notice?: string) => {
    setAuthNotice('');
    setCurrentUser(user);
    setActiveSection('workbench');
    if (notice) showToast(notice);
    if (window.location.search.includes('quick=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const handleLogout = async (notice?: string) => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', skipAuthRedirect: true });
    } catch {
      // ignore network error on logout
    }
    setCurrentUser(null);
    setAppState(null);
    setMenuOpen(false);
    setAgentOpen(false);
    setEmergencyOpen(false);
    setAuthNotice(notice || '');
    if (!notice) showToast('已安全退出登录');
  };

  const handleRequestSwitchRole = (targetRole: PortalRole) => {
    if (targetRole === role) {
      setActiveSection('workbench');
      return;
    }
    if (
      window.confirm(
        `当前已实名登录为「${currentUser?.displayName}（${ROLE_NAMES[role]}）」。\n为确保四端接口与患者数据严格隔离，切换至「${ROLE_NAMES[targetRole]}」需先安全退出并使用对应实名账号登录。现在返回登录页吗？`
      )
    ) {
      handleLogout(`已退出原账号，请使用「${ROLE_NAMES[targetRole]}」实名账号登录。`);
    }
  };

  const handleStateUpdated = (next: AppState, msg?: string) => {
    setAppState(next);
    if (next.patients.length > 0 && !next.patients.some((p) => p.id === activePatientId)) {
      setActivePatientId(next.patients[0].id);
    }
    if (msg) showToast(msg);
  };

  const handleJumpSwimlane = (nodeId: string) => {
    setHighlightedNodeId(nodeId);
    setActiveSection('swimlane');
    window.scrollTo({ top: 460, behavior: 'smooth' });
  };

  const handleJumpMapNode = (nodeId: string) => {
    setHighlightedNodeId(nodeId);
    setActiveSection('map');
    window.scrollTo({ top: 460, behavior: 'smooth' });
  };

  const handleSaveGeminiKey = (val: string) => {
    setGeminiKey(val);
    localStorage.setItem('pccm_gemini_key', val);
  };

  const handleResetDemo = async () => {
    if (role !== 'department') return;
    if (!window.confirm('确认重置所有演示病例与初始体验账号（陈建国 + 郭艳华）吗？')) return;
    try {
      const res = await apiRequest<{ ok: boolean; state: AppState }>('/api/reset-demo', { method: 'POST' });
      setAppState(res.state);
      setActivePatientId('D40826');
      setMenuOpen(false);
      showToast('演示数据库与初始体验账号已重置');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '重置失败');
    }
  };

  const handleSubmitChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError('');
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: { oldPassword: oldPwd, newPassword: newPwd },
      });
      setOldPwd('');
      setNewPwd('');
      setChangePwdOpen(false);
      showToast('密码已修改，其他设备会话已自动注销');
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : '修改密码失败');
    }
  };

  if (!authChecked) {
    return (
      <div style={{ padding: 64, textAlign: 'center', color: '#0278C7', fontWeight: 700 }}>
        正在校验安全登录会话...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LoginPortal
        elderMode={elderMode}
        onToggleElderMode={() => setElderMode((v) => !v)}
        onAuthenticated={handleAuthenticated}
        initialNotice={authNotice}
      />
    );
  }

  if (loadError) {
    return (
      <div style={{ padding: 48, textAlign: 'center', fontFamily: 'sans-serif' }}>
        <h2 style={{ color: '#DE4E31' }}>后端服务连接异常</h2>
        <p style={{ color: '#556575' }}>{loadError}</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <button type="button" className="sk-btn-primary" onClick={fetchScopedState}>
            重试连接
          </button>
          <button type="button" className="sk-btn-ghost" onClick={() => handleLogout()}>
            返回登录页
          </button>
        </div>
      </div>
    );
  }

  if (!appState) {
    return (
      <div style={{ padding: 64, textAlign: 'center', color: '#0278C7', fontWeight: 700 }}>
        正在加载您的专属患者旅程数据...
      </div>
    );
  }

  const allOpenAlerts = appState.patients.flatMap((p) => p.alerts).filter((a) => a.status === 'open');
  const redAlertsCount = allOpenAlerts.filter((a) => a.severity === 'red').length;
  const activeOpenRedAlert =
    activePatient?.alerts.find((a) => a.status === 'open' && a.severity === 'red') ??
    allOpenAlerts.find((a) => a.severity === 'red');
  const activeOpenYellowAlert =
    activePatient?.alerts.find((a) => a.status === 'open' && a.severity === 'yellow') ??
    allOpenAlerts.find((a) => a.severity === 'yellow');
  const topBannerAlert = activeOpenRedAlert ?? activeOpenYellowAlert ?? null;
  const topBannerSig = topBannerAlert ? `${topBannerAlert.id}:${topBannerAlert.severity}` : '';
  const showTopAlertBanner = Boolean(topBannerAlert && dismissedAlertSig !== topBannerSig);
  const isClinician = role === 'department' || role === 'nurse';

  const currentSenderName =
    role === 'family'
      ? `${currentUser.titleOrRelation || '家属'}（${currentUser.displayName}）`
      : role === 'patient'
        ? activePatient?.nickname || currentUser.displayName
        : currentUser.displayName;

  return (
    <div>
      {/* 1. 济生会风格双行白色粘性顶栏（含实名身份与安全退出） */}
      <SaiseikaiHeader
        currentUser={currentUser}
        role={role}
        activeSection={activeSection}
        activePatient={activePatient}
        openAlertsCount={allOpenAlerts.length}
        redAlertsCount={redAlertsCount}
        elderMode={elderMode}
        onSelectSection={(s) => {
          if (s === 'workbench') setDismissedAlertSig('');
          setActiveSection(s);
        }}
        onJumpFollowup={jumpToRoleFollowup}
        onToggleElderMode={() =>
          setElderMode((v) => {
            const next = !v;
            showToast(
              next
                ? '已开启适老大字模式（全站字号放大、对比度增强、按钮加大）'
                : '已恢复标准字号模式'
            );
            return next;
          })
        }
        onOpenEmergencyCard={() => setEmergencyOpen(true)}
        onOpenAgent={() => setAgentOpen(true)}
        onOpenDrawerMenu={() => setMenuOpen(true)}
        onLogout={() => handleLogout()}
      />

      {/* 1.5 菜单栏正下方：可点击关闭的实色红底/琥珀底实时预警横幅 */}
      {showTopAlertBanner && topBannerAlert && (
        <div
          className={`sk-top-alert-bar no-print ${
            topBannerAlert.severity === 'red' ? 'sk-top-alert-bar--red' : 'sk-top-alert-bar--amber'
          }`}
          role="alert"
        >
          <div className="sk-container sk-top-alert-inner">
            <div className="sk-top-alert-msg">
              <AlertOctagon size={17} style={{ flexShrink: 0 }} />
              <strong>
                {topBannerAlert.severity === 'red' ? '实时红线预警：' : '实时波动提醒：'}
              </strong>
              <span>
                {topBannerAlert.title}
                {topBannerAlert.detectedSignals?.[0] ? ` — ${topBannerAlert.detectedSignals[0]}` : ''}
                {topBannerAlert.patientName ? `（${topBannerAlert.patientName}）` : ''}
              </span>
            </div>

            <div className="sk-top-alert-actions">
              {activePatient && (
                <button
                  type="button"
                  className="sk-top-alert-cta"
                  onClick={() => setEmergencyOpen(true)}
                >
                  查看异常详情与急救卡
                  <ArrowRight size={14} />
                </button>
              )}
              <button
                type="button"
                className="sk-top-alert-close"
                aria-label="关闭预警横幅"
                title="关闭此提醒"
                onClick={() => setDismissedAlertSig(topBannerSig)}
              >
                <X size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. 济生会风格阳光人文 Hero（当前账号无在管患者时展示清晰空状态，如护士已完成全部移交） */}
      {activePatient && activeSection !== 'accounts' && (
        <SaiseikaiHero
          currentUser={currentUser}
          role={role}
          activePatient={activePatient}
          onRequestSwitchRole={handleRequestSwitchRole}
          onJumpB6={() => setActiveSection('b6')}
          onOpenPatientProfile={() => setPatientProfileOpen(true)}
        />
      )}

      {/* 3. 核心业务主区 */}
      <main>
        {activeSection === 'accounts' && role === 'department' ? (
          <DepartmentAccountsPanel
            currentUser={currentUser}
            appState={appState}
            onStateUpdated={handleStateUpdated}
            onToast={showToast}
          />
        ) : !activePatient ? (
          <section className="sk-container" style={{ paddingTop: 48, paddingBottom: 64 }}>
            <div className="sk-empty-assigned-box">
              <ShieldCheck size={34} color="#0278C7" />
              <h2>当前实名账号名下暂无在管患者档案</h2>
              <p>
                您当前以「{currentUser.displayName}（{ROLE_NAMES[role]}）」身份登录。若您刚刚完成了换班权限移交，该患者已自动划转至接班责任护士名下；如需接管新患者，请联系科室管理员分配。
              </p>
              <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
                <button type="button" className="sk-btn-primary" onClick={fetchScopedState}>
                  <RefreshCw size={15} />
                  刷新在管列表
                </button>
                <button type="button" className="sk-btn-ghost" onClick={() => handleLogout()}>
                  <LogOut size={15} />
                  切换其他实名账号
                </button>
              </div>
            </div>
          </section>
        ) : (
          <>
            {activeSection === 'workbench' && (
              <>
                <RoleWorkbench
                  role={role}
                  mode="workbench"
                  appState={appState}
                  patient={activePatient}
                  activeNurseId={activeNurseId}
                  activeFamilyId={activeFamilyId}
                  geminiKey={geminiKey}
                  requestedSubpage={workbenchPageJump}
                  onChangeNurse={() => {}}
                  onChangeFamily={() => {}}
                  onStateUpdated={handleStateUpdated}
                  onSwitchPatient={(pid) => setActivePatientId(pid)}
                  onJumpMap={() => setActiveSection('map')}
                  onTriggerRedAlertModal={(payload) => setAlertModal(payload)}
                />
                {isClinician && (
                  <RoleWorkbench
                    role={role}
                    mode="briefs"
                    appState={appState}
                    patient={activePatient}
                    activeNurseId={activeNurseId}
                    activeFamilyId={activeFamilyId}
                    geminiKey={geminiKey}
                    onChangeNurse={() => {}}
                    onChangeFamily={() => {}}
                    onStateUpdated={handleStateUpdated}
                    onSwitchPatient={(pid) => setActivePatientId(pid)}
                    onJumpMap={() => setActiveSection('map')}
                    onTriggerRedAlertModal={(payload) => setAlertModal(payload)}
                  />
                )}
                <JourneyMapCanvas
                  role={role}
                  patient={activePatient}
                  geminiKey={geminiKey}
                  highlightedNodeId={highlightedNodeId}
                  onStateUpdated={handleStateUpdated}
                  onJumpSwimlane={handleJumpSwimlane}
                  onOpenEmergencyCard={() => setEmergencyOpen(true)}
                  onJumpFollowup={jumpToRoleFollowup}
                />
              </>
            )}

            {activeSection === 'map' && (
              <JourneyMapCanvas
                role={role}
                patient={activePatient}
                geminiKey={geminiKey}
                highlightedNodeId={highlightedNodeId}
                onStateUpdated={handleStateUpdated}
                onJumpSwimlane={handleJumpSwimlane}
                onOpenEmergencyCard={() => setEmergencyOpen(true)}
                onJumpFollowup={jumpToRoleFollowup}
              />
            )}

            {activeSection === 'swimlane' && isClinician && (
              <SwimlaneMatrixView
                patient={activePatient}
                highlightedNodeId={highlightedNodeId}
                onJumpMapNode={handleJumpMapNode}
              />
            )}

            {activeSection === 'briefs' && isClinician && (
              <RoleWorkbench
                role={role}
                mode="briefs"
                appState={appState}
                patient={activePatient}
                activeNurseId={activeNurseId}
                activeFamilyId={activeFamilyId}
                geminiKey={geminiKey}
                onChangeNurse={() => {}}
                onChangeFamily={() => {}}
                onStateUpdated={handleStateUpdated}
                onSwitchPatient={(pid) => setActivePatientId(pid)}
                onJumpMap={() => setActiveSection('map')}
                onTriggerRedAlertModal={(payload) => setAlertModal(payload)}
              />
            )}

            {activeSection === 'b6' && (
              <B6ReplaySection patient={activePatient} onStateUpdated={handleStateUpdated} />
            )}
          </>
        )}
      </main>

      {/* 4. 济生会风格底部 Footer */}
      <footer
        className="no-print"
        style={{
          background: '#ffffff',
          borderTop: '1px solid #dfdbd5',
          padding: '32px 24px 40px',
          marginTop: 28,
        }}
      >
        <div
          className="sk-container"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}
        >
          <div>
            <strong style={{ fontSize: 15, color: '#222' }}>
              呼吸与危重症医学科患者旅程地图的图形医学范式设计与人机交互系统研究
            </strong>
            <div style={{ fontSize: 12.5, color: '#676767', marginTop: 4 }}>
              北京大学医学部医学人文学院 大学生创新实验项目原型 ／ 全部病例信息均已脱敏并受实名会话权限隔离保护
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="sk-btn-ghost" onClick={() => setMenuOpen(true)}>
              账号安全与系统设置
            </button>
          </div>
        </div>
      </footer>

      {/* 内置医疗 AI 智能体抽屉 */}
      {activePatient && (
        <MedicalAgentDrawer
          open={agentOpen}
          role={role}
          patient={activePatient}
          senderName={currentSenderName}
          geminiKey={geminiKey}
          onClose={() => setAgentOpen(false)}
          onStateUpdated={handleStateUpdated}
          onTriggerAlertModal={(payload) => setAlertModal(payload)}
        />
      )}

      {/* 右侧济生会风格系统菜单抽屉（当前实名身份 + 权限范围内患者切换 + 纯 Gemini 配置 + 修改密码/退出） */}
      {menuOpen && (
        <div className="sk-drawer-backdrop no-print" onClick={() => setMenuOpen(false)}>
          <div className="sk-drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '18px 20px', borderBottom: '1px solid #dfdbd5', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 17, color: '#0278C7' }}>当前身份与系统设置</strong>
              <button type="button" className="sk-btn-ghost" style={{ minHeight: 34, padding: '4px 10px' }} onClick={() => setMenuOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ padding: '18px 20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
              {/* 当前登录账号卡片 */}
              <div style={{ background: '#f6f2ea', borderRadius: 12, padding: 14, border: '1px solid #dfdbd5' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <strong style={{ fontSize: 15.5, color: '#222' }}>{currentUser.displayName}</strong>
                  <span className={`sk-auth-role-tag sk-auth-role-tag--${currentUser.role}`}>
                    {ROLE_NAMES[currentUser.role]}
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: '#5b6c7d', marginTop: 4 }}>
                  登录账号：<span className="num-tabular">{currentUser.username}</span>
                  {currentUser.titleOrRelation ? ` ／ ${currentUser.titleOrRelation}` : ''}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="sk-auth-mini-btn"
                    onClick={() => {
                      setMenuOpen(false);
                      setPwdError('');
                      setChangePwdOpen(true);
                    }}
                  >
                    <Lock size={13} />
                    修改登录密码
                  </button>
                  {role === 'department' && (
                    <button
                      type="button"
                      className="sk-auth-mini-btn sk-auth-mini-btn--primary"
                      onClick={() => {
                        setMenuOpen(false);
                        setActiveSection('accounts');
                      }}
                    >
                      <Users size={13} />
                      打开账号管理中心
                    </button>
                  )}
                  <button
                    type="button"
                    className="sk-auth-mini-btn sk-auth-mini-btn--danger"
                    onClick={() => handleLogout()}
                  >
                    <LogOut size={13} />
                    退出登录
                  </button>
                </div>
              </div>

              {/* 移动端快捷医疗入口（急救速查 / 守护助手） */}
              {activePatient && (
                <div className="sk-drawer-quick-grid">
                  <button
                    type="button"
                    className="sk-drawer-quick-btn sk-drawer-quick-btn--danger"
                    onClick={() => {
                      setMenuOpen(false);
                      setEmergencyOpen(true);
                    }}
                  >
                    <PhoneCall size={15} />
                    120 急救速查卡
                  </button>
                  <button
                    type="button"
                    className="sk-drawer-quick-btn sk-drawer-quick-btn--teal"
                    onClick={() => {
                      setMenuOpen(false);
                      setAgentOpen(true);
                    }}
                  >
                    <ShieldCheck size={15} />
                    呼吸守护助手
                  </button>
                </div>
              )}

              {/* 仅展示当前账号权限范围内的在管患者档案 */}
              {appState.patients.length > 0 && (
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Users size={16} color="#0278C7" />
                    当前授权范围内的患者档案（{appState.patients.length} 位）
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {appState.patients.map((pt) => (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => {
                          setActivePatientId(pt.id);
                          setMenuOpen(false);
                          showToast(`已切换至患者档案：${pt.name}（${pt.diagnoses[0]}）`);
                        }}
                        style={{
                          textAlign: 'left',
                          padding: '11px 13px',
                          borderRadius: 12,
                          border: activePatient && pt.id === activePatient.id ? '2px solid #0278C7' : '1px solid #dfdbd5',
                          background: activePatient && pt.id === activePatient.id ? '#f2f9fe' : '#fff',
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: 14, color: '#222' }}>
                          {pt.name}（{pt.gender} {pt.age}岁 / {pt.bedNo}）
                        </div>
                        <div style={{ fontSize: 12, color: '#5b6c7d', marginTop: 2 }}>
                          {pt.diagnoses[0]} ／ 责任护士：{pt.assignedNurseName}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ background: '#f6f2ea', borderRadius: 12, padding: 14 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <KeyRound size={15} color="#0278C7" />
                  纯 Gemini API Key 配置（可选）
                </div>
                <p style={{ fontSize: 12, color: '#5b6c7d', margin: '0 0 8px' }}>
                  不填也能完整演示全部临床规则预警、双端报警、AI 局部润色与呼吸答疑；填入您自己的 Gemini API Key 后将实时调用 gemini-2.5-flash 增强自然语言生成。
                </p>
                <input
                  className="sk-input"
                  type="password"
                  placeholder="AIza...（留空则使用内置临床智能兜底引擎）"
                  value={geminiKey}
                  onChange={(e) => handleSaveGeminiKey(e.target.value)}
                />
              </div>

              <div style={{ background: '#f4f9fd', border: '1px solid #cfe3f2', borderRadius: 12, padding: 14, fontSize: 12.5, color: '#334155', lineHeight: 1.6 }}>
                <div style={{ fontWeight: 700, color: '#0278C7', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <ShieldCheck size={15} />
                  临床研究伦理与权限隔离声明
                </div>
                本系统已启用服务端实名会话鉴权与最小必要数据裁剪：专业泳道矩阵与每日简报仅向实名医护下发，未终审地图草稿绝不向患者与家属端泄露。
              </div>

              {role === 'department' && (
                <button type="button" className="sk-btn-ghost" onClick={handleResetDemo}>
                  <RefreshCw size={15} />
                  重置演示数据库为初始状态
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 修改登录密码弹窗 */}
      {changePwdOpen && (
        <div className="sk-modal-backdrop no-print" onClick={() => setChangePwdOpen(false)} role="dialog" aria-modal="true" aria-label="修改登录密码">
          <div className="sk-modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 18, color: '#0278C7', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Lock size={18} />
                修改当前账号登录密码
              </h3>
              <button type="button" className="sk-btn-ghost" style={{ minHeight: 34, padding: '4px 10px' }} onClick={() => setChangePwdOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSubmitChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {pwdError && <div className="sk-auth-alert sk-auth-alert--error">{pwdError}</div>}
              <div className="sk-auth-field">
                <label className="sk-auth-label">当前原密码</label>
                <input
                  type="password"
                  className="sk-auth-input"
                  value={oldPwd}
                  onChange={(e) => setOldPwd(e.target.value)}
                  required
                />
              </div>
              <div className="sk-auth-field">
                <label className="sk-auth-label">新密码（至少 6 位）</label>
                <input
                  type="password"
                  className="sk-auth-input"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  minLength={6}
                  required
                />
              </div>
              <div className="sk-modal-actions-row" style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="sk-btn-ghost" onClick={() => setChangePwdOpen(false)}>
                  取消
                </button>
                <button type="submit" className="sk-btn-primary">
                  确认修改密码
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 异常预警详情与 120 急救速查卡弹窗 */}
      {emergencyOpen && activePatient && (
        <div className="sk-modal-backdrop no-print" onClick={() => setEmergencyOpen(false)} role="dialog" aria-modal="true" aria-label="异常预警详情与120急救速查卡">
          <div
            className="sk-modal-box"
            onClick={(e) => e.stopPropagation()}
            style={{ border: '3px solid #DE4E31', maxWidth: 760, maxHeight: '88vh', overflowY: 'auto' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 12 }}>
              <h3 style={{ margin: 0, fontSize: 19.5, color: '#DE4E31', display: 'flex', alignItems: 'center', gap: 8 }}>
                <PhoneCall size={22} />
                {topBannerAlert ? '异常预警详情与 120 急救速查卡' : '120 急救速查卡（直接出示给急救或急诊医生查看）'}
              </h3>
              <button type="button" className="sk-btn-ghost" style={{ minHeight: 34, padding: '4px 10px' }} aria-label="关闭弹窗" onClick={() => setEmergencyOpen(false)}>
                <X size={16} />
              </button>
            </div>

            {topBannerAlert && (
              <div
                style={{
                  background: '#ffffff',
                  border: '2px solid #DE4E31',
                  borderRadius: 12,
                  padding: '15px 18px',
                  marginBottom: 16,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                  <span className="rea-wb-danger-pill">
                    <AlertOctagon size={13} />
                    {topBannerAlert.severity === 'red' ? 'AI 识别红线危象' : 'AI 识别指标波动'}
                  </span>
                  <span className="num-tabular" style={{ fontSize: 12.5, color: '#55616b' }}>
                    来源：{topBannerAlert.source} ／ 时间：{topBannerAlert.createdAt}
                  </span>
                </div>

                <div style={{ fontSize: 13, fontWeight: 700, color: '#8f2c1b', marginBottom: 5 }}>
                  患者 / 家属原始汇报内容：
                </div>
                <div
                  style={{
                    background: '#fff6f4',
                    borderRadius: 8,
                    padding: '10px 14px',
                    fontSize: 14.5,
                    fontWeight: 600,
                    color: '#222222',
                    lineHeight: 1.65,
                    marginBottom: 12,
                  }}
                >
                  “{topBannerAlert.rawInput}”
                </div>

                {topBannerAlert.detectedSignals.length > 0 && (
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#8f2c1b', marginBottom: 6 }}>
                      AI 智能体识别出的异常问题：
                    </div>
                    <ul className="rea-wb-danger-list" style={{ gap: 6 }}>
                      {topBannerAlert.detectedSignals.map((sig, idx) => (
                        <li key={idx} style={{ fontSize: 14 }}>
                          {sig}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {topBannerAlert.patientGuidance && (
                  <div
                    style={{
                      marginTop: 10,
                      paddingTop: 10,
                      borderTop: '1px dashed #f0c2b8',
                      fontSize: 13.5,
                      color: '#364554',
                      lineHeight: 1.65,
                    }}
                  >
                    <strong style={{ color: '#0278C7' }}>AI 实时处置指导：</strong>
                    {topBannerAlert.patientGuidance}
                  </div>
                )}
              </div>
            )}

            <div style={{ background: '#fff4f1', borderRadius: 14, padding: 15, marginBottom: 14, fontSize: 14.5, lineHeight: 1.75 }}>
              <div style={{ fontWeight: 700, color: '#8f2c1b', marginBottom: 6 }}>
                120 急救交接摘要（直接亮屏出示给急救或急诊医生查看）
              </div>
              <div><strong>患者信息：</strong>{activePatient.name}，{activePatient.gender}，{activePatient.age} 岁（住院号 {activePatient.id}）</div>
              <div><strong>核心诊断：</strong>{activePatient.diagnoses.join('；')}</div>
              <div style={{ color: '#C43832' }}><strong>药物过敏史：</strong>{activePatient.allergies}</div>
              <div><strong>既往重大病史：</strong>{activePatient.pastHistory}</div>
              <div><strong>当前规律用药与氧疗：</strong>{activePatient.currentMedications.join('；')}</div>
            </div>

            <div style={{ background: '#f6f2ea', borderRadius: 14, padding: 14, fontSize: 13.5, color: '#334155', lineHeight: 1.65 }}>
              <strong>等待 120 到达前的四步安全处置：</strong>
              <div>1. 让患者保持半坐位或前倾靠枕坐姿，解开衣领保持气道通畅；</div>
              <div>2. 维持低流量吸氧（1–2 升/分），<strong>切勿自行盲目调大氧流量</strong>；</div>
              <div>3. 切勿把白天异常嗜睡、叫不醒、胡言乱语当成“累了睡觉”；</div>
              <div>4. 备好彩色出院旅程地图、近期血氧记录与当前全部药盒随车携带。</div>
            </div>

            <div className="sk-modal-actions-row" style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={isSpeaking ? 'sk-btn-primary' : 'sk-btn-ghost'}
                onClick={() => {
                  if (isSpeaking) {
                    stopChineseSpeech();
                    return;
                  }
                  speakChinese(
                    `${topBannerAlert ? `异常预警：患者汇报${topBannerAlert.rawInput}，识别到${topBannerAlert.detectedSignals.join('，')}。` : ''}120急救速查卡：患者${activePatient.name}，${activePatient.age}岁，主要诊断${activePatient.diagnoses[0]}，过敏史${activePatient.allergies}。等待急救时请保持半坐位低流量吸氧，切勿自行调大流量。`
                  );
                }}
              >
                {isSpeaking ? '正在大声播报...（点击停止）' : '语音大声播报'}
              </button>
              <button
                type="button"
                className="sk-btn-danger"
                onClick={() => {
                  stopChineseSpeech();
                  setEmergencyOpen(false);
                }}
              >
                我已了解
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 实时红/黄灯异常双端警报弹窗 */}
      {alertModal && (
        <div className="sk-modal-backdrop no-print" onClick={() => setAlertModal(null)}>
          <div className="sk-modal-box" onClick={(e) => e.stopPropagation()} style={{ border: '3px solid #DE4E31' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#DE4E31', marginBottom: 12 }}>
              <AlertOctagon size={28} />
              <h3 style={{ margin: 0, fontSize: 19 }}>{alertModal.title}</h3>
            </div>
            <div style={{ background: '#fff4f1', borderRadius: 14, padding: 14, fontSize: 14.5, color: '#7D201D', lineHeight: 1.65, marginBottom: 12 }}>
              {alertModal.guidance}
            </div>
            {alertModal.signals.length > 0 && (
              <div style={{ marginBottom: 14, fontSize: 13, color: '#455565' }}>
                <strong>AI 监测识别依据：</strong>
                {alertModal.signals.join('；')}
              </div>
            )}
            <div className="sk-modal-actions-row" style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="sk-btn-ghost"
                onClick={() => {
                  setAlertModal(null);
                  setEmergencyOpen(true);
                }}
              >
                打开 120 急救速查卡
              </button>
              <button type="button" className="sk-btn-danger" onClick={() => setAlertModal(null)}>
                确认并立即处理
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 患者个人信息档案弹窗 */}
      {patientProfileOpen && activePatient && (
        <PatientProfileModal
          patient={activePatient}
          onClose={() => setPatientProfileOpen(false)}
        />
      )}

      {/* 济生会风格右下角一键回到顶部按钮 */}
      <BackToTopButton />

      {/* 顶部轻柔 Toast 通知 */}
      {toast && (
        <div className="sk-toast no-print" role="status">
          <CheckCircle2 size={16} color="#4ADE80" style={{ flexShrink: 0 }} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};

export default App;
