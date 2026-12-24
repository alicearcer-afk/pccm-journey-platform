import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  Loader2,
  Maximize2,
  Printer,
  RefreshCw,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PatientRecord, PortalRole, apiRequest } from '../api';

interface A3PreviewModalProps {
  patient: PatientRecord;
  role: PortalRole;
  onClose: () => void;
}

interface PreflightCheckItem {
  id: string;
  title: string;
  passed: boolean;
  detail: string;
}

interface PreflightReport {
  rulesVersion: string;
  passedCount: number;
  totalCount: number;
  allPassed: boolean;
  includedUnits: number;
  inpatientDaysRaw: number;
  inpatientDaysRendered: number;
  didAggregateLongStay: boolean;
  postDischargeMode: 'filled' | 'blank';
  characterBible: Record<string, string>;
  checks: PreflightCheckItem[];
}

interface RulesManualPayload {
  version: string;
  title: string;
  sixIronLaws: Array<{ id: number; title: string; desc: string }>;
  workflowStages: Array<{ step: string; name: string; desc: string }>;
}

export const A3PreviewModal: React.FC<A3PreviewModalProps> = ({
  patient,
  role,
  onClose,
}) => {
  const isClinician = role === 'department' || role === 'nurse';
  const hasPublishedUnits = patient.journeyNodes.some(
    (n) => (n.reviewStatus ?? 'published') === 'published'
  );
  // 若当前暂无已终审单元且是医护预览，默认先展示「含待审单元（医护校对版）」便于直接校对
  const [scope, setScope] = useState<'published' | 'all'>(
    isClinician && !hasPublishedUnits ? 'all' : 'published'
  );
  const [postMode, setPostMode] = useState<'filled' | 'blank'>('filled');
  const [imgUrl, setImgUrl] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [downloadingHd, setDownloadingHd] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [includedUnits, setIncludedUnits] = useState<number>(0);
  const [zoom, setZoom] = useState<'fit' | number>('fit');
  const [generatedAt, setGeneratedAt] = useState<string>('');

  // 内置规则 V2.0：8 项打印前 Pre-Flight 自检与规则手册折叠面板
  const [preflight, setPreflight] = useState<PreflightReport | null>(null);
  const [drawerTab, setDrawerTab] = useState<'none' | 'qa' | 'rules'>('none');
  const [rulesManual, setRulesManual] = useState<RulesManualPayload | null>(null);

  const fetchA3Image = useCallback(
    async (targetScope: 'published' | 'all', targetPostMode: 'filled' | 'blank') => {
      setLoading(true);
      setErrorMsg('');
      try {
        const preflightPromise = apiRequest<{ ok: boolean } & PreflightReport>(
          `/api/patients/${encodeURIComponent(patient.id)}/a3-preflight?scope=${targetScope}&postDischargeMode=${targetPostMode}`
        ).catch(() => null);

        const imgPromise = fetch(
          `/api/patients/${encodeURIComponent(patient.id)}/a3-preview?scope=${targetScope}&postDischargeMode=${targetPostMode}&_t=${Date.now()}`,
          { credentials: 'include' }
        );

        const [qaRes, res] = await Promise.all([preflightPromise, imgPromise]);
        if (qaRes && qaRes.ok) {
          setPreflight(qaRes);
        }
        if (!res.ok) {
          const txt = await res.text();
          throw new Error(txt || `生成 A3 大图失败（HTTP ${res.status}）`);
        }
        const unitHdr = Number(res.headers.get('X-A3-Included-Units') || '0');
        const blob = await res.blob();
        const nextUrl = URL.createObjectURL(blob);
        setImgUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return nextUrl;
        });
        setIncludedUnits(unitHdr);
        const now = new Date();
        setGeneratedAt(
          `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '生成 A3 大图时发生异常');
      } finally {
        setLoading(false);
      }
    },
    [patient.id]
  );

  useEffect(() => {
    void fetchA3Image(scope, postMode);
  }, [fetchA3Image, scope, postMode]);

  useEffect(() => {
    if (drawerTab === 'rules' && !rulesManual) {
      apiRequest<{ ok: boolean } & RulesManualPayload>('/api/rules/manual')
        .then((r) => {
          if (r.ok) setRulesManual(r);
        })
        .catch(() => {});
    }
  }, [drawerTab, rulesManual]);

  useEffect(() => {
    return () => {
      setImgUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return '';
      });
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleDownload = async () => {
    if (downloadingHd) return;
    setDownloadingHd(true);
    try {
      const res = await fetch(
        `/api/patients/${encodeURIComponent(patient.id)}/a3-preview?scope=${scope}&postDischargeMode=${postMode}&fullRes=true&_t=${Date.now()}`,
        { credentials: 'include' }
      );
      if (!res.ok) throw new Error('下载 300 DPI 高清原图失败');
      const blob = await res.blob();
      const hdUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = hdUrl;
      a.download = `${patient.name}_患者全周期生命旅程地图_A3_300DPI_${scope === 'all' ? '医护校对版' : '终审投放版'}_${postMode === 'blank' ? '出院手写版' : '已填版'}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(hdUrl), 1500);
    } catch {
      if (!imgUrl) return;
      const a = document.createElement('a');
      a.href = imgUrl;
      a.download = `${patient.name}_患者全周期生命旅程地图_A3_${scope === 'all' ? '医护校对版' : '终审投放版'}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      setDownloadingHd(false);
    }
  };

  const handlePrintA3 = () => {
    if (!imgUrl) return;
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      window.print();
      return;
    }
    doc.open();
    doc.write(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${patient.name} - 标准 A3 患者旅程地图</title>
<style>
  @page { size: A3 landscape; margin: 0; }
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #fdfbf7; overflow: hidden; }
  img { display: block; width: 100vw; height: 100vh; object-fit: contain; }
</style>
</head>
<body>
  <img src="${imgUrl}" alt="标准 A3 患者旅程地图" />
</body>
</html>`);
    doc.close();

    const triggerPrint = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1200);
      }
    };
    const imgEl = doc.querySelector('img');
    if (imgEl && !imgEl.complete) {
      imgEl.onload = triggerPrint;
      imgEl.onerror = triggerPrint;
    } else {
      window.setTimeout(triggerPrint, 120);
    }
  };

  const pendingCount = patient.journeyNodes.filter(
    (n) => (n.reviewStatus ?? 'published') !== 'published'
  ).length;

  return (
    <div className="sk-modal-backdrop no-print" onClick={onClose}>
      <div className="a3-preview-modal" onClick={(e) => e.stopPropagation()}>
        {/* 顶栏 */}
        <div className="a3-preview-head">
          <div>
            <h3 className="a3-preview-title">
              标准 A3 患者旅程地图预览与打印
              <span className="a3-preview-spec num-tabular">420 × 297 mm  300 DPI</span>
              <span className="a3-preview-spec">规则引擎 V2.0</span>
            </h3>
            <p className="a3-preview-sub">
              {patient.name}（{patient.bedNo}）按开放式地图叙事排版实时合并当前每日审核单元
              {generatedAt ? `  ／  生成于 ${generatedAt}` : ''}
            </p>
          </div>
          <button
            type="button"
            className="a3-preview-close"
            aria-label="关闭 A3 预览"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {/* 工具条 */}
        <div className="a3-preview-toolbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {isClinician && (
              <div className="a3-scope-switch" role="group" aria-label="选择 A3 合成范围">
                <button
                  type="button"
                  className={scope === 'published' ? 'active' : ''}
                  onClick={() => setScope('published')}
                >
                  仅已终审单元（患者版）
                </button>
                <button
                  type="button"
                  className={scope === 'all' ? 'active' : ''}
                  onClick={() => setScope('all')}
                >
                  含待审单元（医护校对版）
                </button>
              </div>
            )}

            <div className="a3-scope-switch" role="group" aria-label="出院后 3 周续记打印模式">
              <button
                type="button"
                className={postMode === 'filled' ? 'active' : ''}
                onClick={() => setPostMode('filled')}
              >
                3 周续记：在线已填
              </button>
              <button
                type="button"
                className={postMode === 'blank' ? 'active' : ''}
                onClick={() => setPostMode('blank')}
              >
                3 周续记：出院空白手写格
              </button>
            </div>

            <div className="a3-zoom-group">
              <button
                type="button"
                className="a3-tool-btn"
                title="缩小"
                onClick={() =>
                  setZoom((z) => {
                    const cur = z === 'fit' ? 100 : z;
                    return Math.max(50, cur - 20);
                  })
                }
              >
                <ZoomOut size={14} />
              </button>
              <button
                type="button"
                className={`a3-tool-btn ${zoom === 'fit' ? 'active' : ''}`}
                onClick={() => setZoom('fit')}
              >
                <Maximize2 size={13} />
                适应窗口
              </button>
              <button
                type="button"
                className="a3-tool-btn"
                title="放大"
                onClick={() =>
                  setZoom((z) => {
                    const cur = z === 'fit' ? 100 : z;
                    return Math.min(200, cur + 20);
                  })
                }
              >
                <ZoomIn size={14} />
              </button>
              <button
                type="button"
                className="a3-tool-btn"
                disabled={loading}
                onClick={() => void fetchA3Image(scope, postMode)}
              >
                <RefreshCw size={13} />
                重新生成
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {preflight && (
              <button
                type="button"
                className={`a3-tool-btn ${drawerTab === 'qa' ? 'active' : ''}`}
                style={{
                  borderColor: preflight.allPassed ? '#1E876C' : '#d98218',
                  color: preflight.allPassed ? '#166a54' : '#9a5408',
                }}
                onClick={() => setDrawerTab((cur) => (cur === 'qa' ? 'none' : 'qa'))}
              >
                {preflight.allPassed ? <ShieldCheck size={14} /> : <AlertTriangle size={14} />}
                <span className="num-tabular">
                  打印前自检 {preflight.passedCount}/{preflight.totalCount}
                </span>
              </button>
            )}

            <button
              type="button"
              className={`a3-tool-btn ${drawerTab === 'rules' ? 'active' : ''}`}
              onClick={() => setDrawerTab((cur) => (cur === 'rules' ? 'none' : 'rules'))}
            >
              <BookOpen size={14} />
              内置规则手册 V2.0
            </button>

            <button
              type="button"
              className="sk-btn-ghost"
              disabled={loading || downloadingHd || !imgUrl}
              onClick={() => void handleDownload()}
            >
              <Download size={14} />
              {downloadingHd ? '生成 300 DPI 原图...' : '下载 300 DPI 原图'}
            </button>
            <button
              type="button"
              className="sk-btn-primary"
              disabled={loading || !imgUrl}
              onClick={handlePrintA3}
            >
              <Printer size={14} />
              立即打印 A3 大图
            </button>
          </div>
        </div>

        {/* 可折叠：8 项 Pre-Flight 自检面板 或 内置规则手册 V2.0 概览 */}
        {drawerTab === 'qa' && preflight && (
          <div className="a3-rules-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong style={{ fontSize: 14, color: '#222' }}>
                打印前 8 项自动 QA 自检（规则手册 {preflight.rulesVersion}）
              </strong>
              <button type="button" className="sk-link-btn" onClick={() => setDrawerTab('none')}>
                收起自检面板
              </button>
            </div>
            <div className="a3-qa-grid">
              {preflight.checks.map((ck) => (
                <div key={ck.id} className={`a3-qa-item ${ck.passed ? 'is-pass' : 'is-warn'}`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
                    {ck.passed ? (
                      <CheckCircle2 size={14} color="#1E876C" />
                    ) : (
                      <AlertTriangle size={14} color="#d98218" />
                    )}
                    <span>{ck.title}</span>
                  </div>
                  <div style={{ fontSize: 12, color: '#556575', marginTop: 4, lineHeight: 1.5 }}>
                    {ck.detail}
                  </div>
                </div>
              ))}
            </div>
            {preflight.characterBible && Object.keys(preflight.characterBible).length > 0 && (
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px dashed #d8e0e8', fontSize: 12, color: '#556575' }}>
                <strong style={{ color: '#0278C7' }}>已锁定角色视觉人设锚点（Character Bible）：</strong>
                {Object.entries(preflight.characterBible)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(' ／ ')}
              </div>
            )}
          </div>
        )}

        {drawerTab === 'rules' && (
          <div className="a3-rules-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong style={{ fontSize: 14, color: '#0278C7' }}>
                {rulesManual?.title || 'PCCM 患者旅程地图：分步 AI 生成、逐日审核与 A3 打印合成规则手册（V2.0）'}
              </strong>
              <button type="button" className="sk-link-btn" onClick={() => setDrawerTab('none')}>
                收起规则手册
              </button>
            </div>
            {rulesManual ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 0.9fr', gap: 16 }}>
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#222', marginBottom: 8 }}>
                    内置六大底层铁律（代码级自动净化与校验）
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    {rulesManual.sixIronLaws.map((law) => (
                      <div key={law.id} className="a3-qa-item is-pass">
                        <div style={{ fontWeight: 700, fontSize: 12.5, color: '#222' }}>
                          {law.id}. {law.title}
                        </div>
                        <div style={{ fontSize: 11.5, color: '#556575', marginTop: 3, lineHeight: 1.5 }}>
                          {law.desc}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#222', marginBottom: 8 }}>
                    平台五步分步生成与逐日审核工作流
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {rulesManual.workflowStages.map((st) => (
                      <div key={st.step} className="a3-qa-item" style={{ borderLeftColor: '#0278C7' }}>
                        <div style={{ fontWeight: 700, fontSize: 12.5, color: '#0278C7' }}>
                          {st.step}  {st.name}
                        </div>
                        <div style={{ fontSize: 11.5, color: '#556575', marginTop: 2, lineHeight: 1.45 }}>
                          {st.desc}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 13, color: '#67727c' }}>正在加载内置规则手册...</div>
            )}
          </div>
        )}

        {/* 大图展台 */}
        <div className="a3-preview-stage">
          {loading ? (
            <div className="a3-preview-state">
              <Loader2 size={28} color="#0278C7" className="spin-icon" />
              <div style={{ fontSize: 15, fontWeight: 700, color: '#222' }}>
                正在按规则手册 V2.0 开放式排版实时合成标准 A3 大图...
              </div>
              <div style={{ fontSize: 13, color: '#67727c' }}>
                包含患者信息卡、四代家谱树、2× 超采样蛇形路径、透明水彩插画、中央总结大卡、适老双贴士与 3 周续记
              </div>
            </div>
          ) : errorMsg ? (
            <div className="a3-preview-state">
              <div style={{ fontSize: 15, fontWeight: 700, color: '#DE4E31' }}>{errorMsg}</div>
              <button type="button" className="sk-btn-primary" onClick={() => void fetchA3Image(scope, postMode)}>
                重试生成 A3 大图
              </button>
            </div>
          ) : (
            <div className={`a3-preview-canvas-wrap ${zoom === 'fit' ? 'is-fit' : 'is-zoomed'}`}>
              <img
                src={imgUrl}
                alt={`${patient.name}标准 A3 患者旅程地图`}
                className="a3-preview-img"
                style={zoom === 'fit' ? undefined : { width: `${zoom}%`, maxWidth: 'none' }}
              />
            </div>
          )}
        </div>

        {/* 底部摘要条 */}
        <div className="a3-preview-foot">
          <span className="num-tabular">
            本次 A3 大图已合入 <strong>{includedUnits}</strong> 个每日旅程单元
            {preflight?.didAggregateLongStay
              ? `（住院 ${preflight.inpatientDaysRaw} 天已智能聚合为 ${preflight.inpatientDaysRendered} 张黄金卡护航适老大字）`
              : ''}
            {isClinician && pendingCount > 0 && scope === 'published'
              ? `（另有 ${pendingCount} 个待审核单元未合入患者版，可切换上方「含待审单元」校对）`
              : ''}
          </span>
          <span>遵循内置规则手册 V2.0：每日单元独立审核，预览打印时统一合成为无灰字页脚的满幅 A3 大图</span>
        </div>
      </div>
    </div>
  );
};
