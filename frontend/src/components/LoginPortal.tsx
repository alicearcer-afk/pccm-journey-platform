import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  HeartHandshake,
  KeyRound,
  Lock,
  PhoneCall,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Stethoscope,
  Type,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import { AuthUser, DemoAccountItem, apiRequest } from '../api';

interface LoginPortalProps {
  elderMode: boolean;
  onToggleElderMode: () => void;
  onAuthenticated: (user: AuthUser, notice?: string) => void;
  initialNotice?: string;
}

type PrimaryChannel = 'patient_family' | 'clinician';
type PatientSubTab = 'quick_code' | 'otp_or_pwd' | 'family_register';

export const LoginPortal: React.FC<LoginPortalProps> = ({
  elderMode,
  onToggleElderMode,
  onAuthenticated,
  initialNotice = '',
}) => {
  const [channel, setChannel] = useState<PrimaryChannel>('patient_family');
  const [patientTab, setPatientTab] = useState<PatientSubTab>('quick_code');
  const [useFamilyPwd, setUseFamilyPwd] = useState<boolean>(false);

  // 医护登录字段
  const [staffId, setStaffId] = useState<string>('');
  const [staffPwd, setStaffPwd] = useState<string>('');
  const [showStaffPwd, setShowStaffPwd] = useState<boolean>(false);
  const [rememberDays, setRememberDays] = useState<number>(7);

  // 患者 6 位家庭快捷口令
  const [quickCode, setQuickCode] = useState<string>('');

  // 患者/家属手机号与验证码/密码
  const [pfIdentifier, setPfIdentifier] = useState<string>('');
  const [pfOtpCode, setPfOtpCode] = useState<string>('');
  const [pfPassword, setPfPassword] = useState<string>('');
  const [showPfPwd, setShowPfPwd] = useState<boolean>(false);
  const [otpCooldown, setOtpCooldown] = useState<number>(0);
  const [otpDemoHint, setOtpDemoHint] = useState<{ code: string; target: string; name: string } | null>(null);

  // 亲属邀请码注册绑定
  const [inviteCode, setInviteCode] = useState<string>('');
  const [regName, setRegName] = useState<string>('');
  const [regRelation, setRegRelation] = useState<string>('女儿');
  const [regPhone, setRegPhone] = useState<string>('');
  const [regPassword, setRegPassword] = useState<string>('');
  const [regCohabiting, setRegCohabiting] = useState<boolean>(false);

  // 演示快速填充（仅后端 DEMO_MODE=1 时展示）
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountItem[]>([]);
  const [demoExpanded, setDemoExpanded] = useState<boolean>(false);

  // 状态提示与只读急救隐私说明弹窗
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>(initialNotice);
  const [infoMsg, setInfoMsg] = useState<string>('');
  const [helpModalOpen, setHelpModalOpen] = useState<boolean>(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('quick');
    if (q && /^\d{6}$/.test(q.trim())) {
      setChannel('patient_family');
      setPatientTab('quick_code');
      setQuickCode(q.trim());
      setInfoMsg('已自动填入家庭快捷登录口令，直接点击下方蓝色按钮即可进入。');
    }

    apiRequest<{ ok: boolean; accounts: DemoAccountItem[] }>('/api/auth/demo-accounts', {
      skipAuthRedirect: true,
    })
      .then((res) => {
        if (res.ok && Array.isArray(res.accounts)) {
          setDemoAccounts(res.accounts);
        }
      })
      .catch(() => {
        // 生产关闭演示模式时静默忽略
      });
  }, []);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = window.setTimeout(() => setOtpCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [otpCooldown]);

  const handleClinicianSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: {
          identifier: staffId.trim(),
          password: staffPwd,
          channel: 'clinician',
          rememberDays,
        },
        skipAuthRedirect: true,
      });
      onAuthenticated(res.user, `欢迎回来，${res.user.displayName}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '登录失败，请核对工号与密码');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; user: AuthUser }>('/api/auth/quick-code/login', {
        method: 'POST',
        body: { code: quickCode.trim() },
        skipAuthRedirect: true,
      });
      onAuthenticated(res.user, `欢迎回来，${res.user.displayName}（已进入适老极简视图）`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '快捷口令校验未通过');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestOtp = async () => {
    setErrorMsg('');
    setInfoMsg('');
    if (!pfIdentifier.trim()) {
      setErrorMsg('请先输入绑定的手机号或住院号（如 13900004082 或 D40826）');
      return;
    }
    try {
      const res = await apiRequest<{
        ok: boolean;
        maskedTarget: string;
        displayName: string;
        demoCode?: string | null;
      }>('/api/auth/otp/request', {
        method: 'POST',
        body: { identifier: pfIdentifier.trim() },
        skipAuthRedirect: true,
      });
      setOtpCooldown(60);
      if (res.demoCode) {
        setOtpDemoHint({ code: res.demoCode, target: res.maskedTarget, name: res.displayName });
        setPfOtpCode(res.demoCode);
        setInfoMsg(`本地演示短信已生成，已为 ${res.displayName} 自动填入 6 位验证码。`);
      } else {
        setInfoMsg(`验证码已发送至 ${res.maskedTarget}，5 分钟内有效。`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '验证码获取失败');
    }
  };

  const handlePatientFamilyLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setSubmitting(true);
    try {
      if (useFamilyPwd) {
        const res = await apiRequest<{ ok: boolean; user: AuthUser }>('/api/auth/login', {
          method: 'POST',
          body: {
            identifier: pfIdentifier.trim(),
            password: pfPassword,
            channel: 'patient_family',
            rememberDays: 7,
          },
          skipAuthRedirect: true,
        });
        onAuthenticated(res.user, `欢迎回来，${res.user.displayName}`);
      } else {
        const res = await apiRequest<{ ok: boolean; user: AuthUser }>('/api/auth/otp/verify', {
          method: 'POST',
          body: {
            identifier: pfIdentifier.trim(),
            code: pfOtpCode.trim(),
            rememberDays: 7,
          },
          skipAuthRedirect: true,
        });
        onAuthenticated(res.user, `欢迎回来，${res.user.displayName}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '登录校验失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFamilyRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; user: AuthUser }>('/api/auth/family/register', {
        method: 'POST',
        body: {
          inviteCode: inviteCode.trim().toUpperCase(),
          name: regName.trim(),
          relation: regRelation.trim(),
          phone: regPhone.trim(),
          password: regPassword,
          cohabiting: regCohabiting,
        },
        skipAuthRedirect: true,
      });
      onAuthenticated(res.user, `实名绑定成功，欢迎您，${res.user.titleOrRelation}（${res.user.displayName}）`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '亲属注册绑定失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemoLogin = async (item: DemoAccountItem, autoSubmit: boolean) => {
    setErrorMsg('');
    setInfoMsg('');
    if (item.channel === 'clinician') {
      setChannel('clinician');
      setStaffId(item.username);
      setStaffPwd(item.password || '');
      if (!autoSubmit) {
        setInfoMsg(`已填入体验账号：${item.displayName}（${item.username}）`);
        return;
      }
      setSubmitting(true);
      try {
        const res = await apiRequest<{ ok: boolean; user: AuthUser }>('/api/auth/login', {
          method: 'POST',
          body: { identifier: item.username, password: item.password || '', channel: 'clinician', rememberDays: 7 },
          skipAuthRedirect: true,
        });
        onAuthenticated(res.user, `已通过真实认证登录：${res.user.displayName}（${item.roleLabel}）`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '演示登录失败');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setChannel('patient_family');
    if (item.role === 'patient' && item.quickCode) {
      setPatientTab('quick_code');
      setQuickCode(item.quickCode);
      if (!autoSubmit) {
        setInfoMsg(`已填入老陈家庭快捷口令：${item.quickCode}`);
        return;
      }
      setSubmitting(true);
      try {
        const res = await apiRequest<{ ok: boolean; user: AuthUser }>('/api/auth/quick-code/login', {
          method: 'POST',
          body: { code: item.quickCode },
          skipAuthRedirect: true,
        });
        onAuthenticated(res.user, `已通过 6 位家庭快捷口令登录：${res.user.displayName}`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '演示登录失败');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setPatientTab('otp_or_pwd');
    setUseFamilyPwd(true);
    setPfIdentifier(item.phone || item.username);
    setPfPassword(item.password || '');
    if (!autoSubmit) {
      setInfoMsg(`已填入体验家属账号：${item.displayName}`);
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: {
          identifier: item.phone || item.username,
          password: item.password || '',
          channel: 'patient_family',
          rememberDays: 7,
        },
        skipAuthRedirect: true,
      });
      onAuthenticated(res.user, `已通过真实认证登录：${res.user.displayName}（实名家属端）`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '演示登录失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="sk-auth-page">
      {/* 1. 顶部极简济生会风格导航条 */}
      <header className="sk-auth-header">
        <div className="sk-auth-header-inner">
          <div className="sk-brand" style={{ paddingBottom: 0 }}>
            <div className="sk-crest" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <defs>
                  <linearGradient id="authCrest" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#3EADC4" />
                    <stop offset="100%" stopColor="#004098" />
                  </linearGradient>
                </defs>
                <circle cx="12" cy="12" r="9.5" stroke="url(#authCrest)" strokeWidth="1.6" fill="rgba(2, 120, 199, 0.08)" />
                <path
                  d="M12 6.5V12.5M12 10.5C9.8 10.5 7.5 11.8 7.5 14.3C7.5 16.1 8.8 17 10.1 17C11.2 17 12 16 12 14.8M12 10.5C14.2 10.5 16.5 11.8 16.5 14.3C16.5 16.1 15.2 17 13.9 17C12.8 17 12 16 12 14.8"
                  stroke="url(#authCrest)"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div>
              <div className="sk-brand-sub">北京大学医学部 医学人文学院 呼吸与危重症医学科</div>
              <div className="sk-brand-title">患者全周期生命旅程共创平台</div>
            </div>
          </div>

          <div className="sk-auth-header-actions">
            <button
              type="button"
              className={`sk-pill sk-pill-sand ${elderMode ? 'active' : ''}`}
              onClick={onToggleElderMode}
              aria-pressed={elderMode}
            >
              <Type size={16} />
              {elderMode ? '已开启适老大字模式' : '适老大字模式'}
            </button>
            <button
              type="button"
              className="sk-pill sk-pill-outline"
              onClick={() => setHelpModalOpen(true)}
            >
              <PhoneCall size={15} color="#DE4E31" />
              急救指引与隐私声明
            </button>
          </div>
        </div>
      </header>

      {/* 2. 双栏无阴影门户主体（融合 MyChart 医疗门户 + melmo 暖纸大触控表单 + 北医双 Tab 认证） */}
      <main className="sk-auth-main">
        <div className="sk-auth-shell">
          {/* 左栏：医院人文导览与隐私承诺 */}
          <section className="sk-auth-info-col" aria-label="平台介绍与隐私承诺">
            <div className="sk-auth-hero-banner">
              <div
                className="sk-auth-hero-photo"
                style={{ backgroundImage: `url('/assets/hero_houdao_stone.jpg')` }}
                aria-hidden="true"
              />
              <div className="sk-auth-hero-overlay" />
              <div className="sk-auth-hero-copy">
                <span className="sk-auth-eyebrow">实名认证与分级权限保护</span>
                <h1>医护守护，患者发声，让亲情与呼吸同行</h1>
                <p>
                  按实名身份进入专属工作空间，保障每位呼吸慢病患者从住院每日查房到出院三周居家随访的数据安全与温暖陪伴。
                </p>
              </div>
            </div>

            <div className="sk-auth-rhythm-head">四端协同与临床隐私分级机制</div>

            <div className="sk-auth-feature-grid">
              <div className="sk-auth-feature-item">
                <div className="sk-auth-feature-icon" aria-hidden="true">
                  <UserRound size={20} />
                </div>
                <div>
                  <h3>老年患者极简免密直达</h3>
                  <p>支持家属代生成 6 位家庭快捷口令或手机验证码登录，顶部随时一键开启适老大字模式。</p>
                </div>
              </div>

              <div className="sk-auth-feature-item">
                <div className="sk-auth-feature-icon" aria-hidden="true">
                  <HeartHandshake size={20} />
                </div>
                <div>
                  <h3>多亲属实名绑定不混淆</h3>
                  <p>凭亲属邀请码自助注册并绑定患者关系，服务端严格区分患者本人自述与亲属代填内容。</p>
                </div>
              </div>

              <div className="sk-auth-feature-item">
                <div className="sk-auth-feature-icon" aria-hidden="true">
                  <Stethoscope size={20} />
                </div>
                <div>
                  <h3>责任护士与科室双闸门</h3>
                  <p>护士按在管患者独立实名记录并支持换班权限移交，旅程地图经两级审核后投放至家庭端。</p>
                </div>
              </div>

              <div className="sk-auth-feature-item">
                <div className="sk-auth-feature-icon sk-auth-feature-icon--red" aria-hidden="true">
                  <ShieldCheck size={20} />
                </div>
                <div>
                  <h3>红线预警实时直达与隐私隔离</h3>
                  <p>专业泳道矩阵表仅向实名医护开放；居家指氧异常或憋喘危象走独立应急通道实时双端提醒。</p>
                </div>
              </div>
            </div>

            <div className="sk-auth-ethics-bar">
              <ShieldCheck size={17} color="#0278C7" style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                本平台严格遵循医学伦理知情同意与最小必要脱敏原则，患者及亲属对个人文字、语音与影像拥有完整所有权与随时撤回权。
              </span>
            </div>
          </section>

          {/* 右栏：暖纸托起纯白高触控登录与亲属注册面板 */}
          <section className="sk-auth-form-col" aria-label="账号登录与绑定">
            {/* 一级人群双通道分流（melmo 患者/医护分流模式） */}
            <div className="sk-auth-channel-switch" role="tablist" aria-label="选择登录入口人群">
              <button
                type="button"
                role="tab"
                aria-selected={channel === 'patient_family'}
                className={`sk-auth-channel-btn ${channel === 'patient_family' ? 'active' : ''}`}
                onClick={() => {
                  setChannel('patient_family');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
              >
                <UserRound size={18} />
                <span>患者与家属入口</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={channel === 'clinician'}
                className={`sk-auth-channel-btn ${channel === 'clinician' ? 'active' : ''}`}
                onClick={() => {
                  setChannel('clinician');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
              >
                <Stethoscope size={18} />
                <span>医护人员入口</span>
              </button>
            </div>

            {/* 暖纸表单容器 */}
            <div className="sk-auth-paper-panel">
              {errorMsg && (
                <div className="sk-auth-alert sk-auth-alert--error" role="alert">
                  <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{errorMsg}</span>
                </div>
              )}

              {infoMsg && (
                <div className="sk-auth-alert sk-auth-alert--info" role="status">
                  <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{infoMsg}</span>
                </div>
              )}

              {/* 通道一：患者与家属入口 */}
              {channel === 'patient_family' && (
                <div>
                  <div className="sk-auth-subtabs" role="tablist" aria-label="患者与家属登录方式">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={patientTab === 'quick_code'}
                      className={`sk-auth-subtab ${patientTab === 'quick_code' ? 'active' : ''}`}
                      onClick={() => {
                        setPatientTab('quick_code');
                        setErrorMsg('');
                      }}
                    >
                      6 位快捷口令
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={patientTab === 'otp_or_pwd'}
                      className={`sk-auth-subtab ${patientTab === 'otp_or_pwd' ? 'active' : ''}`}
                      onClick={() => {
                        setPatientTab('otp_or_pwd');
                        setErrorMsg('');
                      }}
                    >
                      手机 / 住院号登录
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={patientTab === 'family_register'}
                      className={`sk-auth-subtab ${patientTab === 'family_register' ? 'active' : ''}`}
                      onClick={() => {
                        setPatientTab('family_register');
                        setErrorMsg('');
                      }}
                    >
                      亲属邀请码注册
                    </button>
                  </div>

                  {patientTab === 'quick_code' && (
                    <form onSubmit={handleQuickCodeSubmit} className="sk-auth-form">
                      <div className="sk-auth-elder-tip">
                        <strong>适老极简通道：</strong>
                        无需记账号密码，输入家属或护士发给您的 6 位数字口令即可直接查看旅程地图与打卡。
                      </div>

                      <div className="sk-auth-field">
                        <label htmlFor="auth-quick-code" className="sk-auth-label">
                          <span className="sk-auth-req-dot" />
                          请输入 6 位家庭快捷口令
                        </label>
                        <input
                          id="auth-quick-code"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          autoComplete="one-time-code"
                          className="sk-auth-input sk-auth-input--code num-tabular"
                          placeholder="例如：886426"
                          value={quickCode}
                          onChange={(e) => setQuickCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        />
                      </div>

                      <button
                        type="submit"
                        className="sk-auth-submit"
                        disabled={submitting || quickCode.length !== 6}
                      >
                        <span>{submitting ? '正在验证口令...' : '输入完毕，立即进入'}</span>
                        <ArrowRight size={18} />
                      </button>

                      <div className="sk-auth-helper-row">
                        <span>忘记口令？可让女儿、老伴或责任护士在系统内重新生成，或切换「手机 / 住院号登录」。</span>
                      </div>
                    </form>
                  )}

                  {patientTab === 'otp_or_pwd' && (
                    <form onSubmit={handlePatientFamilyLogin} className="sk-auth-form">
                      <div className="sk-auth-mode-toggle">
                        <button
                          type="button"
                          className={!useFamilyPwd ? 'active' : ''}
                          onClick={() => setUseFamilyPwd(false)}
                        >
                          <Smartphone size={15} />
                          短信验证码免密登录
                        </button>
                        <button
                          type="button"
                          className={useFamilyPwd ? 'active' : ''}
                          onClick={() => setUseFamilyPwd(true)}
                        >
                          <Lock size={15} />
                          账号密码登录
                        </button>
                      </div>

                      <div className="sk-auth-field">
                        <label htmlFor="auth-pf-id" className="sk-auth-label">
                          <span className="sk-auth-req-dot" />
                          手机号或住院号
                        </label>
                        <input
                          id="auth-pf-id"
                          type="text"
                          className="sk-auth-input"
                          placeholder="输入绑定手机号（如 13700002001）或住院号 D40826"
                          value={pfIdentifier}
                          onChange={(e) => setPfIdentifier(e.target.value)}
                        />
                      </div>

                      {!useFamilyPwd ? (
                        <div className="sk-auth-field">
                          <label htmlFor="auth-pf-otp" className="sk-auth-label">
                            <span className="sk-auth-req-dot" />
                            6 位短信验证码
                          </label>
                          <div className="sk-auth-otp-row">
                            <input
                              id="auth-pf-otp"
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              className="sk-auth-input num-tabular"
                              placeholder="请输入 6 位验证码"
                              value={pfOtpCode}
                              onChange={(e) => setPfOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            />
                            <button
                              type="button"
                              className="sk-auth-otp-btn"
                              disabled={otpCooldown > 0}
                              onClick={handleRequestOtp}
                            >
                              {otpCooldown > 0 ? `${otpCooldown} 秒后重发` : '获取验证码'}
                            </button>
                          </div>
                          {otpDemoHint && (
                            <div className="sk-auth-demo-otp-note">
                              本地演示验证码（{otpDemoHint.name} / {otpDemoHint.target}）：
                              <strong className="num-tabular">{otpDemoHint.code}</strong>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="sk-auth-field">
                          <label htmlFor="auth-pf-pwd" className="sk-auth-label">
                            <span className="sk-auth-req-dot" />
                            登录密码
                          </label>
                          <div className="sk-auth-pwd-wrap">
                            <input
                              id="auth-pf-pwd"
                              type={showPfPwd ? 'text' : 'password'}
                              className="sk-auth-input"
                              placeholder="请输入登录密码"
                              value={pfPassword}
                              onChange={(e) => setPfPassword(e.target.value)}
                            />
                            <button
                              type="button"
                              className="sk-auth-eye-btn"
                              aria-label={showPfPwd ? '隐藏密码' : '显示密码'}
                              onClick={() => setShowPfPwd((v) => !v)}
                            >
                              {showPfPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                          </div>
                        </div>
                      )}

                      <button
                        type="submit"
                        className="sk-auth-submit"
                        disabled={
                          submitting ||
                          !pfIdentifier.trim() ||
                          (!useFamilyPwd ? pfOtpCode.trim().length < 6 : !pfPassword)
                        }
                      >
                        <span>{submitting ? '正在验证身份...' : '安全登录平台'}</span>
                        <ArrowRight size={18} />
                      </button>
                    </form>
                  )}

                  {patientTab === 'family_register' && (
                    <form onSubmit={handleFamilyRegister} className="sk-auth-form">
                      <div className="sk-auth-elder-tip">
                        <strong>亲属实名绑定：</strong>
                        每位亲属拥有独立实名账号，系统会严格区分患者本人记录与您的代填内容及祝福留言。
                      </div>

                      <div className="sk-auth-two-col">
                        <div className="sk-auth-field">
                          <label htmlFor="reg-invite" className="sk-auth-label">
                            <span className="sk-auth-req-dot" />
                            亲属绑定邀请码
                          </label>
                          <input
                            id="reg-invite"
                            type="text"
                            className="sk-auth-input num-tabular"
                            placeholder="如 PCCM-4082"
                            value={inviteCode}
                            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                          />
                        </div>
                        <div className="sk-auth-field">
                          <label htmlFor="reg-rel" className="sk-auth-label">
                            <span className="sk-auth-req-dot" />
                            与患者关系
                          </label>
                          <select
                            id="reg-rel"
                            className="sk-auth-input"
                            value={regRelation}
                            onChange={(e) => setRegRelation(e.target.value)}
                          >
                            <option value="老伴">老伴</option>
                            <option value="女儿">女儿</option>
                            <option value="儿子">儿子</option>
                            <option value="女婿">女婿</option>
                            <option value="儿媳">儿媳</option>
                            <option value="孙辈">孙辈</option>
                            <option value="其他亲属">其他亲属</option>
                          </select>
                        </div>
                      </div>

                      <div className="sk-auth-two-col">
                        <div className="sk-auth-field">
                          <label htmlFor="reg-name" className="sk-auth-label">
                            <span className="sk-auth-req-dot" />
                            亲属真实姓名
                          </label>
                          <input
                            id="reg-name"
                            type="text"
                            className="sk-auth-input"
                            placeholder="如 陈小刚"
                            value={regName}
                            onChange={(e) => setRegName(e.target.value)}
                          />
                        </div>
                        <div className="sk-auth-field">
                          <label htmlFor="reg-phone" className="sk-auth-label">
                            <span className="sk-auth-req-dot" />
                            本人手机号
                          </label>
                          <input
                            id="reg-phone"
                            type="tel"
                            className="sk-auth-input num-tabular"
                            placeholder="11 位手机号"
                            value={regPhone}
                            onChange={(e) => setRegPhone(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="sk-auth-field">
                        <label htmlFor="reg-pwd" className="sk-auth-label">
                          <span className="sk-auth-req-dot" />
                          设置登录密码（至少 6 位）
                        </label>
                        <input
                          id="reg-pwd"
                          type="password"
                          className="sk-auth-input"
                          placeholder="请输入至少 6 位登录密码"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                        />
                      </div>

                      <label className="sk-auth-check-row">
                        <input
                          type="checkbox"
                          checked={regCohabiting}
                          onChange={(e) => setRegCohabiting(e.target.checked)}
                        />
                        <span>与患者日常同住照护</span>
                      </label>

                      <button
                        type="submit"
                        className="sk-auth-submit"
                        disabled={
                          submitting ||
                          !inviteCode.trim() ||
                          !regName.trim() ||
                          !regPhone.trim() ||
                          regPassword.length < 6
                        }
                      >
                        <UserPlus size={18} />
                        <span>{submitting ? '正在完成实名绑定...' : '完成绑定并立即进入'}</span>
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* 通道二：医护人员入口（科室管理员与责任护士） */}
              {channel === 'clinician' && (
                <form onSubmit={handleClinicianSubmit} className="sk-auth-form">
                  <div className="sk-auth-subtabs" style={{ marginBottom: 4 }}>
                    <span className="sk-auth-subtab active" style={{ cursor: 'default' }}>
                      工号密码实名认证（科室管理员 / 责任护士）
                    </span>
                  </div>

                  <div className="sk-auth-field">
                    <label htmlFor="auth-staff-id" className="sk-auth-label">
                      <span className="sk-auth-req-dot" />
                      医护工号或绑定手机号
                    </label>
                    <input
                      id="auth-staff-id"
                      type="text"
                      autoComplete="username"
                      className="sk-auth-input"
                      placeholder="例如：dept_admin、nurse_zhang、nurse_wang"
                      value={staffId}
                      onChange={(e) => setStaffId(e.target.value)}
                    />
                  </div>

                  <div className="sk-auth-field">
                    <label htmlFor="auth-staff-pwd" className="sk-auth-label">
                      <span className="sk-auth-req-dot" />
                      登录密码
                    </label>
                    <div className="sk-auth-pwd-wrap">
                      <input
                        id="auth-staff-pwd"
                        type={showStaffPwd ? 'text' : 'password'}
                        autoComplete="current-password"
                        className="sk-auth-input"
                        placeholder="请输入医护账号密码"
                        value={staffPwd}
                        onChange={(e) => setStaffPwd(e.target.value)}
                      />
                      <button
                        type="button"
                        className="sk-auth-eye-btn"
                        aria-label={showStaffPwd ? '隐藏密码' : '显示密码'}
                        onClick={() => setShowStaffPwd((v) => !v)}
                      >
                        {showStaffPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>

                  <div className="sk-auth-options-row">
                    <label className="sk-auth-check-row" style={{ margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={rememberDays === 7}
                        onChange={(e) => setRememberDays(e.target.checked ? 7 : 1)}
                      />
                      <span>7 天保持登录状态</span>
                    </label>
                    <span style={{ fontSize: 12.5, color: '#676767' }}>
                      忘记密码请联系科室管理员重置
                    </span>
                  </div>

                  <button
                    type="submit"
                    className="sk-auth-submit"
                    disabled={submitting || !staffId.trim() || !staffPwd}
                  >
                    <KeyRound size={17} />
                    <span>{submitting ? '正在校验医护权限...' : '登录临床工作台'}</span>
                    <ArrowRight size={18} />
                  </button>
                </form>
              )}
            </div>

            {/* 低调可折叠的答辩演示快速填充抽屉（严格走真实认证 API） */}
            {demoAccounts.length > 0 && (
              <div className="sk-auth-demo-box">
                <button
                  type="button"
                  className="sk-auth-demo-toggle"
                  aria-expanded={demoExpanded}
                  onClick={() => setDemoExpanded((v) => !v)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <Sparkles size={15} color="#0278C7" />
                    <strong>教学与答辩演示快速填充（走真实认证接口）</strong>
                  </span>
                  {demoExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>

                {demoExpanded && (
                  <div className="sk-auth-demo-list">
                    <div className="sk-auth-demo-caption">
                      点击「一键体验」将直接提交对应凭据走真实后端校验并签发 HttpOnly 会话；亲属自助注册测试邀请码：
                      <strong className="num-tabular" style={{ color: '#0278C7', marginLeft: 4 }}>PCCM-4082</strong>
                    </div>
                    {demoAccounts.map((acc) => (
                      <div key={acc.username} className="sk-auth-demo-row">
                        <div style={{ minWidth: 0 }}>
                          <div className="sk-auth-demo-name">
                            <span className={`sk-auth-role-tag sk-auth-role-tag--${acc.role}`}>
                              {acc.roleLabel}
                            </span>
                            <strong>{acc.displayName}</strong>
                          </div>
                          <div className="sk-auth-demo-sub">{acc.subtitle}</div>
                          <div className="sk-auth-demo-cred num-tabular">
                            {acc.quickCode
                              ? `快捷口令：${acc.quickCode} ／ 手机号：${acc.phone}`
                              : `账号：${acc.username}${acc.phone ? ` ／ 手机：${acc.phone}` : ''} ／ 密码：${acc.password}`}
                          </div>
                        </div>
                        <div className="sk-auth-demo-btns">
                          <button
                            type="button"
                            className="sk-auth-mini-btn"
                            disabled={submitting}
                            onClick={() => handleQuickDemoLogin(acc, false)}
                          >
                            填入
                          </button>
                          <button
                            type="button"
                            className="sk-auth-mini-btn sk-auth-mini-btn--primary"
                            disabled={submitting}
                            onClick={() => handleQuickDemoLogin(acc, true)}
                          >
                            一键体验
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </main>

      {/* 登录前通用呼吸急症求助与隐私说明弹窗（不含任何患者个人隐私） */}
      {helpModalOpen && (
        <div className="sk-modal-backdrop" onClick={() => setHelpModalOpen(false)} role="dialog" aria-modal="true" aria-label="呼吸急症求助与隐私说明">
          <div className="sk-modal-box" onClick={(e) => e.stopPropagation()} style={{ border: '2px solid #DE4E31', maxWidth: 640 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 18.5, color: '#DE4E31', display: 'flex', alignItems: 'center', gap: 8 }}>
                <PhoneCall size={20} />
                居家呼吸急症 120 急救指引与隐私声明
              </h3>
              <button
                type="button"
                className="sk-btn-ghost"
                style={{ minHeight: 34, padding: '4px 10px' }}
                onClick={() => setHelpModalOpen(false)}
                aria-label="关闭弹窗"
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ background: '#fff4f1', borderRadius: 10, padding: 14, fontSize: 14.5, lineHeight: 1.7, color: '#6b2016', marginBottom: 14 }}>
              <strong>出现以下任一情况，请立即拨打 120 送医，无需等待系统登录：</strong>
              <div>1. 静息状态下指氧饱和度持续低于 88%，或嘴唇、指甲明显发紫；</div>
              <div>2. 呼吸极度费力、无法平躺说话，或出现白天异常嗜睡、叫不醒、意识模糊；</div>
              <div>3. 慢阻肺伴二氧化碳潴留患者请维持低流量吸氧（1 至 2 升/分），切勿自行盲目调大流量。</div>
            </div>

            <div style={{ background: '#f6f2ea', borderRadius: 10, padding: 14, fontSize: 13.5, lineHeight: 1.7, color: '#334155' }}>
              <strong>数据安全与隐私隔离说明：</strong>
              <div>本平台全部患者个人医疗记录均受实名会话与角色权限保护，未登录前不展示任何个人病历信息；医护、患者与实名亲属按最小必要原则访问各自授权范围内的数据。</div>
            </div>

            <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="sk-btn-primary" onClick={() => setHelpModalOpen(false)}>
                我已了解
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
