import React, { useEffect } from 'react';
import { ShieldAlert, Users, X } from 'lucide-react';
import { PatientRecord } from '../api';
import { FamilyGenogramTree } from './FamilyGenogramTree';

interface PatientProfileModalProps {
  patient: PatientRecord;
  onClose: () => void;
}

export const PatientProfileModal: React.FC<PatientProfileModalProps> = ({
  patient,
  onClose,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const reviewLabel =
    patient.reviewState.status === 'published'
      ? `v${patient.reviewState.version} 已终审投放`
      : patient.reviewState.status === 'nurse_reviewed'
        ? `v${patient.reviewState.version} 待科室终审`
        : `v${patient.reviewState.version} 待护士初审`;

  return (
    <div className="sk-modal-backdrop no-print" onClick={onClose} role="dialog" aria-modal="true" aria-label="患者个人信息档案">
      <div className="rea-profile-modal" onClick={(e) => e.stopPropagation()}>
        {/* 济生会实色蓝顶栏（.cnt02 双段卡实测规范） */}
        <div className="rea-profile-head">
          <div className="rea-profile-identity">
            <img src={patient.avatar} alt={patient.name} className="rea-profile-avatar" />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <h3 className="rea-profile-name">{patient.name}</h3>
                <span className="rea-profile-chip">
                  {patient.gender} ／ {patient.age} 岁 ／ {patient.bedNo}
                </span>
                <span className="rea-profile-chip num-tabular">{reviewLabel}</span>
              </div>
              <div className="rea-profile-sub num-tabular">
                住院周期：{patient.admissionDate} 至 {patient.dischargeDate} ／ 主管医生：{patient.doctor} ／ 责任护士：{patient.assignedNurseName}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="rea-profile-close"
            aria-label="关闭患者个人信息"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        {/* 主体可滚动内容 */}
        <div className="rea-profile-body">
          {/* 济生会 .lcl-box 过敏与高危红框 */}
          <div className="rea-wb-danger-card" style={{ padding: '16px 20px', marginBottom: 22 }}>
            <div className="rea-wb-danger-card-head" style={{ paddingBottom: 10, marginBottom: 10 }}>
              <span className="rea-wb-danger-pill">
                <ShieldAlert size={13} />
                过敏史：{patient.allergies}
              </span>
              <span style={{ fontSize: 12.5, color: '#8f2c1b', fontWeight: 700 }}>
                床旁与居家高危安全注意事项
              </span>
            </div>
            <ul className="rea-wb-danger-list" style={{ gap: 8 }}>
              {patient.highRiskAlerts.map((item, idx) => (
                <li key={idx} style={{ fontSize: 14 }}>
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {/* 济生会 dl.table02 临床诊疗信息键值表 */}
          <div style={{ marginBottom: 22 }}>
            <h4 className="rea-wb-h3" style={{ marginBottom: 12, fontSize: 16 }}>
              <span className="rea-wb-h3-main">基础诊疗与病史摘要</span>
            </h4>
            <dl className="rea-profile-dl">
              <div className="rea-profile-dl-row">
                <dt>主诉</dt>
                <dd>{patient.chiefComplaint}</dd>
              </div>
              <div className="rea-profile-dl-row">
                <dt>临床诊断</dt>
                <dd>{patient.diagnoses.join('；')}</dd>
              </div>
              <div className="rea-profile-dl-row">
                <dt>既往与吸烟史</dt>
                <dd>
                  {patient.pastHistory}
                  {patient.smokingHistory ? `；${patient.smokingHistory}` : ''}
                </dd>
              </div>
              <div className="rea-profile-dl-row">
                <dt>关键检查指征</dt>
                <dd>{patient.keyExams}</dd>
              </div>
              <div className="rea-profile-dl-row">
                <dt>当前主要用药</dt>
                <dd>
                  <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.75 }}>
                    {patient.currentMedications.map((med, idx) => (
                      <li key={idx}>{med}</li>
                    ))}
                  </ul>
                </dd>
              </div>
              {patient.nurseSummary && (
                <div className="rea-profile-dl-row">
                  <dt>责任护士小结</dt>
                  <dd>{patient.nurseSummary}</dd>
                </div>
              )}
            </dl>
          </div>

          {/* 四代近亲医学家谱树形图（1:1 复刻定稿 A3 版标准 Genogram SVG） */}
          <div style={{ marginBottom: 22 }}>
            <h4 className="rea-wb-h3" style={{ marginBottom: 12, fontSize: 16 }}>
              <span className="rea-wb-h3-main">四代近亲家谱树形图</span>
            </h4>
            <FamilyGenogramTree patient={patient} />
          </div>

          {/* 家庭陪伴与实名亲属档案（暖纸块） */}
          <div className="rea-wb-sand-band" style={{ padding: '16px 20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, color: '#0278C7', fontWeight: 700, fontSize: 15 }}>
              <Users size={16} />
              已登记实名亲属与家庭照护网络（{patient.familyAccounts.length} 位）
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
              {patient.familyAccounts.map((fam) => (
                <div
                  key={fam.id}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #dfdbd5',
                    borderRadius: 8,
                    padding: '10px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  {fam.portrait && (
                    <img
                      src={fam.portrait}
                      alt={fam.name}
                      style={{ width: 40, height: 40, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                    />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong style={{ fontSize: 14, color: '#222222' }}>{fam.name}</strong>
                      <span className="src-badge family">{fam.relation}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: '#55616b', marginTop: 3 }}>
                      <span className="num-tabular">{fam.age}岁</span> ／ {fam.cohabiting ? '同住照护' : '经常探视协同'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
