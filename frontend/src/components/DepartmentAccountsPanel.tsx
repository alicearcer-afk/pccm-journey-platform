import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCopy,
  History,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import {
  AppState,
  AuditLogItem,
  AuthUser,
  FamilyInviteItem,
  PortalRole,
  apiRequest,
} from '../api';

interface DepartmentAccountsPanelProps {
  currentUser: AuthUser;
  appState: AppState;
  onStateUpdated: (next: AppState, msg?: string) => void;
  onToast: (msg: string) => void;
}

type AdminTab = 'users' | 'invites' | 'quick_codes' | 'audit';

const ROLE_TEXT: Record<PortalRole, string> = {
  department: '科室管理员',
  nurse: '责任护士',
  patient: '患者本人',
  family: '实名家属',
};

const ACTION_LABEL: Record<string, string> = {
  LOGIN_PASSWORD: '密码登录',
  LOGIN_OTP: '验证码登录',
  LOGIN_QUICK_CODE: '快捷口令登录',
  LOGIN_FAILED: '登录失败',
  LOGIN_BLOCKED: '停用账号拦截',
  FAMILY_REGISTER: '亲属邀请注册',
  LOGOUT: '安全退出',
  PASSWORD_CHANGE: '自助修改密码',
  ADMIN_CREATE_USER: '新建实名账号',
  ADMIN_RESET_PASSWORD: '管理员重置密码',
  ADMIN_TOGGLE_STATUS: '启停账号状态',
  CREATE_INVITE: '生成亲属邀请码',
  REVOKE_INVITE: '作废亲属邀请码',
  CREATE_QUICK_CODE: '生成患者快捷口令',
  CREATE_PATIENT: '科室新建患者档案',
  NURSE_HANDOVER: '护士权限移交',
  REVIEW_PUBLISH: '终审投放旅程地图',
  RESET_DEMO: '重置演示数据库',
};

export const DepartmentAccountsPanel: React.FC<DepartmentAccountsPanelProps> = ({
  currentUser,
  appState,
  onStateUpdated,
  onToast,
}) => {
  const [tab, setTab] = useState<AdminTab>('users');
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [invites, setInvites] = useState<FamilyInviteItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [roleFilter, setRoleFilter] = useState<'all' | PortalRole>('all');
  const [loading, setLoading] = useState<boolean>(false);

  // 新建账号表单
  const [newRole, setNewRole] = useState<'nurse' | 'family' | 'department'>('nurse');
  const [newUsername, setNewUsername] = useState<string>('');
  const [newDisplayName, setNewDisplayName] = useState<string>('');
  const [newPhone, setNewPhone] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('Nurse@2026');
  const [newTitleOrRel, setNewTitleOrRel] = useState<string>('护师（责任护士）');
  const [newWard, setNewWard] = useState<string>('呼吸与危重症一病区');
  const [newLinkedPid, setNewLinkedPid] = useState<string>(appState.patients[0]?.id || 'D40826');
  const [newCohabiting, setNewCohabiting] = useState<boolean>(false);

  // 重置密码行内确认
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPwdValue, setResetPwdValue] = useState<string>('Reset@2026');

  // 生成亲属邀请码
  const [invPatientId, setInvPatientId] = useState<string>(appState.patients[0]?.id || 'D40826');
  const [invRelation, setInvRelation] = useState<string>('家属');
  const [invMaxUses, setInvMaxUses] = useState<number>(3);
  const [invDays, setInvDays] = useState<number>(7);

  // 生成患者 6 位快捷登录口令
  const [qcPatientId, setQcPatientId] = useState<string>(appState.patients[0]?.id || 'D40826');
  const [generatedQc, setGeneratedQc] = useState<{
    patientId: string;
    patientName: string;
    quickCode: string;
    expiresInHours: number;
  } | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [uRes, iRes, aRes] = await Promise.all([
        apiRequest<{ ok: boolean; users: AuthUser[] }>('/api/admin/users'),
        apiRequest<{ ok: boolean; invites: FamilyInviteItem[] }>('/api/admin/invites'),
        apiRequest<{ ok: boolean; logs: AuditLogItem[] }>('/api/admin/audit-logs'),
      ]);
      setUsers(uRes.users);
      setInvites(iRes.invites);
      setAuditLogs(aRes.logs);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载账号与审计数据失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ ok: boolean; user: AuthUser; state: AppState }>('/api/admin/users', {
        method: 'POST',
        body: {
          role: newRole,
          username: newUsername.trim(),
          displayName: newDisplayName.trim(),
          phone: newPhone.trim(),
          password: newPassword,
          titleOrRelation: newTitleOrRel.trim(),
          ward: newWard.trim(),
          linkedPatientId: newRole === 'family' ? newLinkedPid : '',
          cohabiting: newCohabiting,
        },
      });
      onStateUpdated(res.state, `已创建实名账号：${res.user.displayName}（${res.user.username}）`);
      setNewUsername('');
      setNewDisplayName('');
      setNewPhone('');
      await loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '新建账号失败');
    }
  };

  const handleResetPassword = async (uid: string, name: string) => {
    try {
      await apiRequest(`/api/admin/users/${uid}/reset-password`, {
        method: 'POST',
        body: { newPassword: resetPwdValue.trim() },
      });
      setResetTargetId(null);
      onToast(`已重置 ${name} 的密码并强制下线其旧会话`);
      await loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '重置密码失败');
    }
  };

  const handleToggleStatus = async (u: AuthUser) => {
    const nextStatus = u.status === 'active' ? 'disabled' : 'active';
    const actionText = nextStatus === 'disabled' ? '停用并立即强制下线' : '重新启用';
    if (!window.confirm(`确认${actionText}账号「${u.displayName}（${u.username}）」吗？`)) return;
    try {
      await apiRequest(`/api/admin/users/${u.id}/status`, {
        method: 'POST',
        body: { status: nextStatus },
      });
      onToast(`已${nextStatus === 'disabled' ? '停用' : '启用'}账号：${u.displayName}`);
      await loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新账号状态失败');
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ ok: boolean; invite: FamilyInviteItem }>('/api/admin/invites', {
        method: 'POST',
        body: {
          patientId: invPatientId,
          relationHint: invRelation.trim() || '家属',
          maxUses: invMaxUses,
          validDays: invDays,
        },
      });
      onToast(`已生成亲属邀请码：${res.invite.code}`);
      await loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '生成邀请码失败');
    }
  };

  const handleRevokeInvite = async (code: string) => {
    try {
      await apiRequest(`/api/admin/invites/${code}/revoke`, { method: 'POST' });
      onToast(`已作废亲属邀请码 ${code}`);
      await loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '作废邀请码失败');
    }
  };

  const handleGenerateQuickCode = async () => {
    try {
      const res = await apiRequest<{
        ok: boolean;
        patientId: string;
        patientName: string;
        quickCode: string;
        expiresInHours: number;
      }>('/api/auth/patient-quick-code', {
        method: 'POST',
        body: { patientId: qcPatientId },
      });
      setGeneratedQc(res);
      onToast(`已为 ${res.patientName} 生成 6 位家庭快捷口令：${res.quickCode}`);
      await loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : '生成快捷口令失败');
    }
  };

  const copyText = (txt: string, label: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(txt).then(() => onToast(`已复制${label}：${txt}`));
    } else {
      onToast(`${label}：${txt}`);
    }
  };

  const visibleUsers = roleFilter === 'all' ? users : users.filter((u) => u.role === roleFilter);

  return (
    <section className="sk-container sk-admin-section" style={{ paddingTop: 28, paddingBottom: 42 }}>
      <div className="sk-admin-head">
        <div>
          <h2 className="sk-admin-title">科室账号、邀请码与权限审计中心</h2>
          <p className="sk-admin-desc">
            仅呼吸与危重症医学科管理员（{currentUser.displayName}）可见。支持为护士与亲属分配或重置实名账号、生成患者适老快捷口令及追踪全链路安全审计。
          </p>
        </div>
        <button type="button" className="sk-btn-ghost" onClick={loadAll} disabled={loading}>
          <RefreshCw size={15} />
          {loading ? '同步中...' : '刷新台账'}
        </button>
      </div>

      {/* 济生会双色韵律分栏切换 */}
      <div className="sk-admin-tabs" role="tablist" aria-label="权限管理子模块">
        <button type="button" role="tab" aria-selected={tab === 'users'} className={tab === 'users' ? 'active' : ''} onClick={() => setTab('users')}>
          <Users size={16} />
          实名账号管理（{users.length}）
        </button>
        <button type="button" role="tab" aria-selected={tab === 'invites'} className={tab === 'invites' ? 'active' : ''} onClick={() => setTab('invites')}>
          <Ticket size={16} />
          亲属绑定邀请码（{invites.filter((i) => i.status === 'active').length}）
        </button>
        <button type="button" role="tab" aria-selected={tab === 'quick_codes'} className={tab === 'quick_codes' ? 'active' : ''} onClick={() => setTab('quick_codes')}>
          <KeyRound size={16} />
          老年患者 6 位快捷口令
        </button>
        <button type="button" role="tab" aria-selected={tab === 'audit'} className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}>
          <History size={16} />
          安全与治理审计（{auditLogs.length}）
        </button>
      </div>

      {/* 板块 1：实名账号管理 */}
      {tab === 'users' && (
        <div className="sk-admin-grid">
          <div className="sk-admin-main">
            <div className="sk-admin-filter-row">
              {(['all', 'department', 'nurse', 'patient', 'family'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`sk-admin-filter-pill ${roleFilter === r ? 'active' : ''}`}
                  onClick={() => setRoleFilter(r)}
                >
                  {r === 'all' ? `全部账号（${users.length}）` : `${ROLE_TEXT[r]}（${users.filter((u) => u.role === r).length}）`}
                </button>
              ))}
            </div>

            <div className="sk-admin-table-wrap">
              <table className="sk-admin-table">
                <thead>
                  <tr>
                    <th>实名与角色</th>
                    <th>登录账号 / 手机</th>
                    <th>职务或绑定患者</th>
                    <th>状态与最近登录</th>
                    <th>权限操作</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleUsers.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div style={{ fontWeight: 700, color: '#222' }}>{u.displayName}</div>
                        <span className={`sk-auth-role-tag sk-auth-role-tag--${u.role}`}>
                          {ROLE_TEXT[u.role]}
                        </span>
                      </td>
                      <td className="num-tabular">
                        <div style={{ fontWeight: 600 }}>{u.username}</div>
                        <div style={{ fontSize: 12, color: '#676767' }}>{u.phone || '未登记手机'}</div>
                      </td>
                      <td>
                        <div>{u.titleOrRelation || '标准成员'}</div>
                        {u.linkedPatientId && (
                          <div style={{ fontSize: 12, color: '#0278C7' }}>绑定档案：{u.linkedPatientId}</div>
                        )}
                      </td>
                      <td>
                        <span className={`sk-admin-status ${u.status === 'active' ? 'active' : 'disabled'}`}>
                          {u.status === 'active' ? '正常启用' : '已停用'}
                        </span>
                        <div className="num-tabular" style={{ fontSize: 12, color: '#676767', marginTop: 3 }}>
                          {u.lastLoginAt || '尚未登录'}
                        </div>
                      </td>
                      <td>
                        {resetTargetId === u.id ? (
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <input
                              type="text"
                              className="sk-admin-inline-input"
                              value={resetPwdValue}
                              onChange={(e) => setResetPwdValue(e.target.value)}
                              placeholder="新密码（>=6位）"
                            />
                            <button
                              type="button"
                              className="sk-auth-mini-btn sk-auth-mini-btn--primary"
                              onClick={() => handleResetPassword(u.id, u.displayName)}
                            >
                              确认重置
                            </button>
                            <button
                              type="button"
                              className="sk-auth-mini-btn"
                              onClick={() => setResetTargetId(null)}
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="sk-auth-mini-btn"
                              onClick={() => {
                                setResetTargetId(u.id);
                                setResetPwdValue(u.role === 'nurse' ? 'Nurse@2026' : u.role === 'patient' ? '123456' : 'Family@2026');
                              }}
                            >
                              重置密码
                            </button>
                            {u.id !== currentUser.id && (
                              <button
                                type="button"
                                className={`sk-auth-mini-btn ${u.status === 'active' ? 'sk-auth-mini-btn--danger' : ''}`}
                                onClick={() => handleToggleStatus(u)}
                              >
                                {u.status === 'active' ? <UserX size={13} /> : <UserCheck size={13} />}
                                {u.status === 'active' ? '停用' : '启用'}
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <aside className="sk-admin-side-card">
            <div className="sk-admin-side-head">
              <Plus size={17} />
              新增护士或亲属实名账号
            </div>
            <form onSubmit={handleCreateUser} className="sk-admin-side-body">
              <div className="sk-auth-field">
                <label className="sk-auth-label">账号角色</label>
                <select
                  className="sk-auth-input"
                  value={newRole}
                  onChange={(e) => {
                    const r = e.target.value as 'nurse' | 'family' | 'department';
                    setNewRole(r);
                    if (r === 'nurse') {
                      setNewTitleOrRel('护师（责任护士）');
                      setNewPassword('Nurse@2026');
                    } else if (r === 'family') {
                      setNewTitleOrRel('女儿');
                      setNewPassword('Family@2026');
                    } else {
                      setNewTitleOrRel('科室管理员');
                      setNewPassword('Pccm@2026');
                    }
                  }}
                >
                  <option value="nurse">责任护士（同步写入护士排班名册）</option>
                  <option value="family">实名家属（同步绑定至对应患者）</option>
                  <option value="department">科室管理员</option>
                </select>
              </div>

              <div className="sk-auth-field">
                <label className="sk-auth-label">登录工号 / 账号</label>
                <input
                  className="sk-auth-input"
                  placeholder={newRole === 'nurse' ? '如 nurse_zhao' : '如 fam_chen_son'}
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  required
                />
              </div>

              <div className="sk-auth-field">
                <label className="sk-auth-label">真实姓名</label>
                <input
                  className="sk-auth-input"
                  placeholder="请输入实名"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  required
                />
              </div>

              <div className="sk-auth-field">
                <label className="sk-auth-label">绑定手机号（选填）</label>
                <input
                  className="sk-auth-input num-tabular"
                  placeholder="可用于验证码快捷登录"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                />
              </div>

              <div className="sk-auth-field">
                <label className="sk-auth-label">{newRole === 'family' ? '与患者亲属关系' : '职称 / 职务'}</label>
                <input
                  className="sk-auth-input"
                  value={newTitleOrRel}
                  onChange={(e) => setNewTitleOrRel(e.target.value)}
                />
              </div>

              {newRole === 'nurse' && (
                <div className="sk-auth-field">
                  <label className="sk-auth-label">所在病区</label>
                  <input
                    className="sk-auth-input"
                    value={newWard}
                    onChange={(e) => setNewWard(e.target.value)}
                  />
                </div>
              )}

              {newRole === 'family' && (
                <>
                  <div className="sk-auth-field">
                    <label className="sk-auth-label">绑定患者档案</label>
                    <select
                      className="sk-auth-input"
                      value={newLinkedPid}
                      onChange={(e) => setNewLinkedPid(e.target.value)}
                    >
                      {appState.patients.map((pt) => (
                        <option key={pt.id} value={pt.id}>
                          {pt.name}（{pt.id} / {pt.bedNo}）
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="sk-auth-check-row">
                    <input
                      type="checkbox"
                      checked={newCohabiting}
                      onChange={(e) => setNewCohabiting(e.target.checked)}
                    />
                    <span>与患者日常同住照护</span>
                  </label>
                </>
              )}

              <div className="sk-auth-field">
                <label className="sk-auth-label">初始密码（至少 6 位）</label>
                <input
                  className="sk-auth-input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>

              <button type="submit" className="sk-auth-submit" style={{ minHeight: 46 }}>
                <Plus size={17} />
                创建并立即生效
              </button>
            </form>
          </aside>
        </div>
      )}

      {/* 板块 2：亲属绑定邀请码 */}
      {tab === 'invites' && (
        <div className="sk-admin-grid">
          <div className="sk-admin-main">
            <div className="sk-admin-table-wrap">
              <table className="sk-admin-table">
                <thead>
                  <tr>
                    <th>邀请码</th>
                    <th>绑定患者</th>
                    <th>使用进度</th>
                    <th>有效期至</th>
                    <th>状态与操作</th>
                  </tr>
                </thead>
                <tbody>
                  {invites.map((inv) => (
                    <tr key={inv.code}>
                      <td className="num-tabular" style={{ fontWeight: 700, color: '#0278C7', fontSize: 15 }}>
                        {inv.code}
                      </td>
                      <td>
                        <strong>{inv.patientName}</strong>
                        <div style={{ fontSize: 12, color: '#676767' }}>档案号 {inv.patientId}</div>
                      </td>
                      <td className="num-tabular">
                        已绑定 {inv.usedCount} / {inv.maxUses} 人
                      </td>
                      <td className="num-tabular" style={{ fontSize: 13 }}>{inv.expiresAt}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <span className={`sk-admin-status ${inv.status === 'active' ? 'active' : 'disabled'}`}>
                            {inv.status === 'active' ? '有效' : '已作废'}
                          </span>
                          {inv.status === 'active' && (
                            <>
                              <button
                                type="button"
                                className="sk-auth-mini-btn"
                                onClick={() => copyText(inv.code, '亲属邀请码')}
                              >
                                <ClipboardCopy size={13} />
                                复制
                              </button>
                              <button
                                type="button"
                                className="sk-auth-mini-btn sk-auth-mini-btn--danger"
                                onClick={() => handleRevokeInvite(inv.code)}
                              >
                                作废
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <aside className="sk-admin-side-card">
            <div className="sk-admin-side-head">
              <Ticket size={17} />
              生成新亲属绑定邀请码
            </div>
            <form onSubmit={handleCreateInvite} className="sk-admin-side-body">
              <div className="sk-auth-field">
                <label className="sk-auth-label">目标患者档案</label>
                <select className="sk-auth-input" value={invPatientId} onChange={(e) => setInvPatientId(e.target.value)}>
                  {appState.patients.map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.name}（{pt.id} / {pt.bedNo}）
                    </option>
                  ))}
                </select>
              </div>
              <div className="sk-auth-field">
                <label className="sk-auth-label">亲属关系提示</label>
                <input className="sk-auth-input" value={invRelation} onChange={(e) => setInvRelation(e.target.value)} />
              </div>
              <div className="sk-auth-two-col">
                <div className="sk-auth-field">
                  <label className="sk-auth-label">最多绑定人数</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    className="sk-auth-input num-tabular"
                    value={invMaxUses}
                    onChange={(e) => setInvMaxUses(Number(e.target.value))}
                  />
                </div>
                <div className="sk-auth-field">
                  <label className="sk-auth-label">有效天数</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    className="sk-auth-input num-tabular"
                    value={invDays}
                    onChange={(e) => setInvDays(Number(e.target.value))}
                  />
                </div>
              </div>
              <button type="submit" className="sk-auth-submit" style={{ minHeight: 46 }}>
                生成邀请码
              </button>
            </form>
          </aside>
        </div>
      )}

      {/* 板块 3：老年患者 6 位快捷登录口令 */}
      {tab === 'quick_codes' && (
        <div className="sk-admin-quick-panel">
          <div style={{ maxWidth: 620 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 18, color: '#222' }}>为老年患者生成 6 位家庭快捷登录口令</h3>
            <p style={{ margin: '0 0 18px', fontSize: 14, color: '#5b6c7d', lineHeight: 1.7 }}>
              面向不熟悉账号密码的高龄患者：生成 6 位数字口令或专属直达链接发给老人或家属，点开即可一步进入适老极简视图，24 小时内有效。
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                className="sk-auth-input"
                style={{ maxWidth: 320 }}
                value={qcPatientId}
                onChange={(e) => setQcPatientId(e.target.value)}
              >
                {appState.patients.map((pt) => (
                  <option key={pt.id} value={pt.id}>
                    {pt.name}（{pt.id} / {pt.bedNo}）
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="sk-auth-submit"
                style={{ width: 'auto', minHeight: 48, padding: '0 24px' }}
                onClick={handleGenerateQuickCode}
              >
                <KeyRound size={17} />
                立即生成 6 位口令
              </button>
            </div>

            {generatedQc && (
              <div className="sk-admin-qc-result">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#1E876C', fontWeight: 700, marginBottom: 8 }}>
                  <CheckCircle2 size={18} />
                  已为 {generatedQc.patientName} 生成专属快捷口令（{generatedQc.expiresInHours} 小时有效）
                </div>
                <div className="sk-admin-qc-digits num-tabular">{generatedQc.quickCode}</div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
                  <button
                    type="button"
                    className="sk-auth-mini-btn sk-auth-mini-btn--primary"
                    onClick={() => copyText(generatedQc.quickCode, '6 位快捷口令')}
                  >
                    <ClipboardCopy size={14} />
                    复制 6 位口令
                  </button>
                  <button
                    type="button"
                    className="sk-auth-mini-btn"
                    onClick={() =>
                      copyText(`${window.location.origin}/?quick=${generatedQc.quickCode}`, '患者直达登录链接')
                    }
                  >
                    <ClipboardCopy size={14} />
                    复制一键直达链接
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 板块 4：全链路安全与治理审计日志 */}
      {tab === 'audit' && (
        <div className="sk-admin-table-wrap">
          <table className="sk-admin-table">
            <thead>
              <tr>
                <th>发生时间</th>
                <th>操作人</th>
                <th>审计事件</th>
                <th>目标对象</th>
                <th>详情记录</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((lg) => (
                <tr key={lg.id}>
                  <td className="num-tabular" style={{ whiteSpace: 'nowrap', fontSize: 13 }}>{lg.createdAt}</td>
                  <td>
                    <strong>{lg.actorName}</strong>
                    <div style={{ fontSize: 12, color: '#676767' }}>{lg.actorRole}</div>
                  </td>
                  <td>
                    <span className={`sk-admin-audit-tag ${lg.action.includes('FAILED') || lg.action.includes('BLOCKED') ? 'warn' : ''}`}>
                      {lg.action.includes('FAILED') || lg.action.includes('BLOCKED') ? (
                        <ShieldAlert size={13} />
                      ) : (
                        <ShieldCheck size={13} />
                      )}
                      {ACTION_LABEL[lg.action] || lg.action}
                    </span>
                  </td>
                  <td className="num-tabular">{lg.target || '系统'}</td>
                  <td style={{ fontSize: 13.5, color: '#334155' }}>{lg.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
