import React from 'react';
import { PatientRecord } from '../api';

interface FamilyGenogramTreeProps {
  patient: PatientRecord;
}

/**
 * 标准临床医学四代近亲家谱树形图（Genogram SVG）
 * 严格依据已定稿 A3 满幅地图（compose_a3_option2_fullbleed.py）几何坐标与医学符号规范：
 * 方形 = 男性 / 圆形 = 女性 / 双线框 = 患者本人 / 交叉灰线 = 先辈 / 浅绿框 = 同住核心陪伴 / 暖橙框 = 关键照护人
 */
export const FamilyGenogramTree: React.FC<FamilyGenogramTreeProps> = ({ patient }) => {
  const { g1, g2, g3, g4 } = patient.genogram;
  const isClassicFourGen = g1.length >= 4 && g2.length >= 6 && g3.length >= 6;

  // 通用图形绘制原语（用于经典四代树与任意新建档患者的自动树形布局）
  const renderSquareNode = (opts: {
    key: string;
    cx: number;
    cy: number;
    r: number;
    label: string;
    sub?: string;
    fill?: string;
    stroke?: string;
    textColor?: string;
    subColor?: string;
    bold?: boolean;
    double?: boolean;
    deceased?: boolean;
    fontSize?: number;
    subBg?: string;
  }) => {
    const {
      key,
      cx,
      cy,
      r,
      label,
      sub,
      fill = '#F4F6F9',
      stroke = '#768492',
      textColor = '#2E3E50',
      subColor = '#667584',
      bold = false,
      double = false,
      deceased = false,
      fontSize = 15,
      subBg = '#FFFFFF',
    } = opts;
    return (
      <g key={key}>
        <rect
          x={cx - r}
          y={cy - r}
          width={r * 2}
          height={r * 2}
          rx={4}
          fill={fill}
          stroke={stroke}
          strokeWidth={double ? 2.6 : 2}
        />
        {double && (
          <rect
            x={cx - r + 5}
            y={cy - r + 5}
            width={(r - 5) * 2}
            height={(r - 5) * 2}
            rx={2}
            fill="none"
            stroke={stroke}
            strokeWidth={1.3}
          />
        )}
        {deceased && (
          <>
            <line x1={cx - r + 5} y1={cy - r + 5} x2={cx + r - 5} y2={cy + r - 5} stroke="#CED6DE" strokeWidth={1.6} />
            <line x1={cx + r - 5} y1={cy - r + 5} x2={cx - r + 5} y2={cy + r - 5} stroke="#CED6DE" strokeWidth={1.6} />
          </>
        )}
        {label && (
          <text
            x={cx}
            y={cy + 1}
            textAnchor="middle"
            dominantBaseline="central"
            fill={textColor}
            fontSize={fontSize}
            fontWeight={bold ? 700 : 500}
          >
            {label}
          </text>
        )}
        {sub && (
          <>
            <rect x={cx - 24} y={cy + r + 3} width={48} height={18} rx={4} fill={subBg} />
            <text
              x={cx}
              y={cy + r + 13}
              textAnchor="middle"
              dominantBaseline="central"
              fill={subColor}
              fontSize={12.5}
              fontWeight={bold ? 700 : 500}
            >
              {sub}
            </text>
          </>
        )}
      </g>
    );
  };

  const renderCircleNode = (opts: {
    key: string;
    cx: number;
    cy: number;
    r: number;
    label: string;
    sub?: string;
    fill?: string;
    stroke?: string;
    textColor?: string;
    subColor?: string;
    bold?: boolean;
    double?: boolean;
    deceased?: boolean;
    fontSize?: number;
    subBg?: string;
  }) => {
    const {
      key,
      cx,
      cy,
      r,
      label,
      sub,
      fill = '#FAF6F2',
      stroke = '#768492',
      textColor = '#2E3E50',
      subColor = '#667584',
      bold = false,
      double = false,
      deceased = false,
      fontSize = 15,
      subBg = '#FFFFFF',
    } = opts;
    const off = r * 0.62;
    return (
      <g key={key}>
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill={fill}
          stroke={stroke}
          strokeWidth={double || bold ? 2.6 : 2}
        />
        {double && (
          <circle
            cx={cx}
            cy={cy}
            r={r - 5}
            fill="none"
            stroke={stroke}
            strokeWidth={1.3}
          />
        )}
        {deceased && (
          <>
            <line x1={cx - off} y1={cy - off} x2={cx + off} y2={cy + off} stroke="#CED6DE" strokeWidth={1.6} />
            <line x1={cx + off} y1={cy - off} x2={cx - off} y2={cy + off} stroke="#CED6DE" strokeWidth={1.6} />
          </>
        )}
        {label && (
          <text
            x={cx}
            y={cy + 1}
            textAnchor="middle"
            dominantBaseline="central"
            fill={textColor}
            fontSize={fontSize}
            fontWeight={bold ? 700 : 500}
          >
            {label}
          </text>
        )}
        {sub && (
          <>
            <rect x={cx - 24} y={cy + r + 3} width={48} height={18} rx={4} fill={subBg} />
            <text
              x={cx}
              y={cy + r + 13}
              textAnchor="middle"
              dominantBaseline="central"
              fill={subColor}
              fontSize={12.5}
              fontWeight={bold ? 700 : 500}
            >
              {sub}
            </text>
          </>
        )}
      </g>
    );
  };

  const renderLegend = () => (
    <div className="rea-geno-legend">
      <span>
        <i className="rea-geno-sym rea-geno-sym--sq" />
        男性
      </span>
      <span>
        <i className="rea-geno-sym rea-geno-sym--circ" />
        女性
      </span>
      <span>
        <i className="rea-geno-sym rea-geno-sym--patient" />
        患者本人
      </span>
      <span>
        <i className="rea-geno-sym rea-geno-sym--home" />
        同住核心陪伴
      </span>
      <span>
        <i className="rea-geno-sym rea-geno-sym--care" />
        关键照护人
      </span>
      <span>
        <i className="rea-geno-sym rea-geno-sym--dec" />
        先辈
      </span>
    </div>
  );

  // ============================================================================
  // 分支 A：1:1 复刻定稿 A3 版完整四代双家族联姻树形图（老陈标准临床家谱）
  // ============================================================================
  if (isClassicFourGen) {
    // 严格映射 A3 脚本比例：x = origX - 60，y 紧凑舒展排布
    const y1 = 44;
    const yBar = 94;
    const y2 = 158;
    const y3 = 278;
    const y4 = 356;

    const xF = 196;
    const xM = 324;
    const xFL = 752;
    const xML = 884;

    const xBro = 86;
    const xSis = 234;
    const xChen = 400;
    const xWife = 652;
    const xWSis = 842;
    const xWBro = 978;

    const xDtr = 526;
    const xSil = 696;
    const xG4 = 611;

    const pG1 = g1;
    const pG2 = g2;
    const pG3 = g3;
    const g4Child = g4[0];

    return (
      <div className="rea-geno-wrap">
        <div className="rea-mobile-scroll-hint">左右滑动查看完整四代家谱树</div>
        <div className="rea-geno-scroll">
        <svg
          className="rea-geno-svg rea-geno-svg--wide"
          viewBox="0 0 1064 416"
          role="img"
          aria-label={`${patient.name}四代近亲医学家谱树形图`}
        >
          {/* 同住浅绿圆角虚线/实线陪伴框（精准套住老陈与老伴） */}
          <rect
            x={334}
            y={108}
            width={384}
            height={118}
            rx={28}
            fill="#F3FBF7"
            stroke="#6EA896"
            strokeWidth={2.2}
            strokeDasharray="7 5"
          />
          <rect x={496} y={113} width={60} height={22} rx={11} fill="#E2F4EC" />
          <text x={526} y={124} textAnchor="middle" dominantBaseline="central" fill="#2A7460" fontSize={13} fontWeight={700}>
            同住
          </text>

          {/* 一代夫妻水平婚姻线 */}
          <line x1={xF} y1={y1} x2={xM} y2={y1} stroke="#9BA8B4" strokeWidth={2.2} />
          <line x1={xFL} y1={y1} x2={xML} y2={y1} stroke="#9BA8B4" strokeWidth={2.2} />

          {/* 一代 → 二代 父系同胞树干与横梁 */}
          <line x1={(xF + xM) / 2} y1={y1} x2={(xF + xM) / 2} y2={yBar} stroke="#768492" strokeWidth={2.2} />
          <line x1={xBro} y1={yBar} x2={xChen} y2={yBar} stroke="#768492" strokeWidth={2.2} />
          <line x1={xBro} y1={yBar} x2={xBro} y2={y2 - 28} stroke="#768492" strokeWidth={2.2} />
          <line x1={xSis} y1={yBar} x2={xSis} y2={y2 - 28} stroke="#768492" strokeWidth={2.2} />
          <line x1={xChen} y1={yBar} x2={xChen} y2={y2 - 33} stroke="#768492" strokeWidth={2.2} />

          {/* 一代 → 二代 母系同胞树干与横梁 */}
          <line x1={(xFL + xML) / 2} y1={y1} x2={(xFL + xML) / 2} y2={yBar} stroke="#768492" strokeWidth={2.2} />
          <line x1={xWife} y1={yBar} x2={xWBro} y2={yBar} stroke="#768492" strokeWidth={2.2} />
          <line x1={xWife} y1={yBar} x2={xWife} y2={y2 - 33} stroke="#768492" strokeWidth={2.2} />
          <line x1={xWSis} y1={yBar} x2={xWSis} y2={y2 - 28} stroke="#768492" strokeWidth={2.2} />
          <line x1={xWBro} y1={yBar} x2={xWBro} y2={y2 - 28} stroke="#768492" strokeWidth={2.2} />

          {/* 老陈与老伴 核心夫妻双平行婚姻线（青绿） */}
          <line x1={xChen + 33} y1={y2 - 4} x2={xWife - 33} y2={y2 - 4} stroke="#268270" strokeWidth={2.8} />
          <line x1={xChen + 33} y1={y2 + 4} x2={xWife - 33} y2={y2 + 4} stroke="#268270" strokeWidth={2.8} />

          {/* 二代 → 三代 垂直血缘线 */}
          <line x1={xBro} y1={y2 + 48} x2={xBro} y2={y3 - 26} stroke="#768492" strokeWidth={2.2} />
          <line x1={xSis} y1={y2 + 48} x2={xSis} y2={y3 - 26} stroke="#768492" strokeWidth={2.2} />
          <line x1={xDtr} y1={y2 + 4} x2={xDtr} y2={y3 - 31} stroke="#2E3E50" strokeWidth={2.8} />
          <line x1={xWSis} y1={y2 + 48} x2={xWSis} y2={y3 - 29} stroke="#768492" strokeWidth={2.2} />
          <line x1={xWBro} y1={y2 + 48} x2={xWBro} y2={y3 - 26} stroke="#768492" strokeWidth={2.2} />

          {/* 三代 女儿与女婿 水平婚姻线 & 向下引出四代外孙小宝 */}
          <line x1={xDtr + 31} y1={y3} x2={xSil - 28} y2={y3} stroke="#768492" strokeWidth={2.2} />
          <line x1={xG4} y1={y3} x2={xG4} y2={y4 - 22} stroke="#D06830" strokeWidth={2.5} />

          {/* 第一代节点 */}
          {renderSquareNode({
            key: pG1[0].id,
            cx: xF,
            cy: y1,
            r: 24,
            label: pG1[0].label,
            fill: '#F6F8FA',
            stroke: '#A4AEB8',
            textColor: '#768492',
            deceased: Boolean(pG1[0].deceased),
            fontSize: 15,
          })}
          {renderCircleNode({
            key: pG1[1].id,
            cx: xM,
            cy: y1,
            r: 24,
            label: pG1[1].label,
            fill: '#F8F6F4',
            stroke: '#A4AEB8',
            textColor: '#768492',
            deceased: Boolean(pG1[1].deceased),
            fontSize: 15,
          })}
          {renderSquareNode({
            key: pG1[2].id,
            cx: xFL,
            cy: y1,
            r: 24,
            label: pG1[2].label,
            fill: '#F6F8FA',
            stroke: '#A4AEB8',
            textColor: '#768492',
            deceased: Boolean(pG1[2].deceased),
            fontSize: 14,
          })}
          {renderCircleNode({
            key: pG1[3].id,
            cx: xML,
            cy: y1,
            r: 24,
            label: pG1[3].label,
            fill: '#FCF6EE',
            stroke: '#768492',
            textColor: '#2E3E50',
            deceased: Boolean(pG1[3].deceased),
            fontSize: 14,
          })}

          {/* 第二代节点 */}
          {renderSquareNode({ key: pG2[0].id, cx: xBro, cy: y2, r: 28, label: pG2[0].label, sub: pG2[0].age })}
          {renderCircleNode({ key: pG2[1].id, cx: xSis, cy: y2, r: 28, label: pG2[1].label, sub: pG2[1].age })}
          {renderSquareNode({
            key: pG2[2].id,
            cx: xChen,
            cy: y2,
            r: 33,
            label: pG2[2].label,
            sub: pG2[2].age,
            fill: '#E4EFF8',
            stroke: '#1E5CA8',
            textColor: '#173A63',
            subColor: '#1E5CA8',
            bold: true,
            double: true,
            fontSize: 17,
            subBg: '#F3FBF7',
          })}
          {renderCircleNode({
            key: pG2[3].id,
            cx: xWife,
            cy: y2,
            r: 33,
            label: pG2[3].label,
            sub: pG2[3].age,
            fill: '#FCF4E8',
            stroke: '#268270',
            textColor: '#2E3E50',
            subColor: '#268270',
            bold: true,
            fontSize: 17,
            subBg: '#F3FBF7',
          })}
          {renderCircleNode({ key: pG2[4].id, cx: xWSis, cy: y2, r: 28, label: pG2[4].label, sub: pG2[4].age })}
          {renderSquareNode({ key: pG2[5].id, cx: xWBro, cy: y2, r: 28, label: pG2[5].label, sub: pG2[5].age })}

          {/* 第三代节点 */}
          {renderSquareNode({ key: pG3[0].id, cx: xBro, cy: y3, r: 26, label: pG3[0].label, fontSize: 14.5 })}
          {renderSquareNode({ key: pG3[1].id, cx: xSis, cy: y3, r: 26, label: pG3[1].label, fontSize: 14.5 })}
          {renderCircleNode({
            key: pG3[2].id,
            cx: xDtr,
            cy: y3,
            r: 31,
            label: pG3[2].label,
            sub: pG3[2].age,
            fill: '#FCECE4',
            stroke: '#D06830',
            textColor: '#923816',
            subColor: '#C45B24',
            bold: true,
            fontSize: 16.5,
          })}
          {renderSquareNode({
            key: pG3[3].id,
            cx: xSil,
            cy: y3,
            r: 28,
            label: pG3[3].label,
            fill: '#F0F3F7',
            stroke: '#768492',
            fontSize: 15.5,
          })}
          {renderCircleNode({ key: pG3[4].id, cx: xWSis, cy: y3, r: 29, label: pG3[4].label, fontSize: 13.5 })}
          {renderCircleNode({ key: pG3[5].id, cx: xWBro, cy: y3, r: 26, label: pG3[5].label, fontSize: 14.5 })}

          {/* 第四代节点（仅保留标准亲属称谓与年龄，不标注具体小名与事件） */}
          {g4Child &&
            renderSquareNode({
              key: g4Child.id,
              cx: xG4,
              cy: y4,
              r: 24,
              label: g4Child.label === '小宝' ? '外孙' : g4Child.label,
              sub: g4Child.age,
              fill: '#FFF5D6',
              stroke: '#D06830',
              textColor: '#9A4B12',
              subColor: '#A25614',
              bold: true,
              fontSize: 14.5,
            })}
        </svg>
        </div>
        {renderLegend()}
      </div>
    );
  }

  // ============================================================================
  // 分支 B：通用自动正交家谱树（适配郭艳华 93 岁及任意科室新建档患者）
  // ============================================================================
  const layers = [
    { key: 'g1', title: '长辈', nodes: g1 },
    { key: 'g2', title: '患者同辈', nodes: g2 },
    { key: 'g3', title: '子女辈', nodes: g3 },
    { key: 'g4', title: '孙辈', nodes: g4 },
  ].filter((l) => l.nodes.length > 0);

  const width = 760;
  const rowGap = 112;
  const topPad = 48;
  const height = Math.max(180, topPad + (layers.length - 1) * rowGap + 74);

  const layerPositions = layers.map((layer, rIdx) => {
    const cy = topPad + rIdx * rowGap;
    const count = layer.nodes.length;
    const span = Math.min(540, Math.max(180, (count - 1) * 150));
    const startX = width / 2 - span / 2;
    const step = count > 1 ? span / (count - 1) : 0;
    return {
      ...layer,
      cy,
      items: layer.nodes.map((n, i) => ({
        ...n,
        cx: count === 1 ? width / 2 : startX + i * step,
        cy,
      })),
    };
  });

  return (
    <div className="rea-geno-wrap">
      <div className="rea-mobile-scroll-hint">左右滑动查看完整家庭家谱树</div>
      <div className="rea-geno-scroll">
      <svg
        className="rea-geno-svg rea-geno-svg--auto"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${patient.name}家庭支持家谱树形图`}
      >
        {/* 代际正交连线（主干 + 同胞横梁 + 支线） */}
        {layerPositions.slice(0, -1).map((parentLayer, idx) => {
          const childLayer = layerPositions[idx + 1];
          const midY = (parentLayer.cy + childLayer.cy) / 2;
          const parentAnchor =
            parentLayer.items.find((n) => 'isPatient' in n && n.isPatient)?.cx ??
            (parentLayer.items[0].cx + parentLayer.items[parentLayer.items.length - 1].cx) / 2;
          const minChildX = Math.min(...childLayer.items.map((c) => c.cx));
          const maxChildX = Math.max(...childLayer.items.map((c) => c.cx));
          return (
            <g key={`link-${parentLayer.key}-${childLayer.key}`}>
              <line x1={parentAnchor} y1={parentLayer.cy + 32} x2={parentAnchor} y2={midY} stroke="#768492" strokeWidth={2.2} />
              {childLayer.items.length > 1 && (
                <line x1={minChildX} y1={midY} x2={maxChildX} y2={midY} stroke="#768492" strokeWidth={2.2} />
              )}
              {childLayer.items.map((c) => (
                <line key={`br-${c.id}`} x1={c.cx} y1={midY} x2={c.cx} y2={c.cy - 30} stroke="#768492" strokeWidth={2.2} />
              ))}
            </g>
          );
        })}

        {/* 逐代绘制方形男性 / 圆形女性节点 */}
        {layerPositions.map((layer) =>
          layer.items.map((node) => {
            const isPatient = 'isPatient' in node && Boolean(node.isPatient);
            const isCare = 'keyCaregiver' in node && Boolean(node.keyCaregiver);
            const isHome = 'cohabiting' in node && Boolean(node.cohabiting);
            const isDec = 'deceased' in node && Boolean(node.deceased);
            const age = 'age' in node ? node.age : undefined;
            const common = {
              key: node.id,
              cx: node.cx,
              cy: node.cy,
              r: isPatient ? 32 : 28,
              label: node.label,
              sub: age,
              fill: isPatient ? '#E4EFF8' : isCare ? '#FCECE4' : isHome ? '#ECF8F3' : '#F6F8FA',
              stroke: isPatient ? '#1E5CA8' : isCare ? '#D06830' : isHome ? '#268270' : '#768492',
              textColor: isPatient ? '#173A63' : isCare ? '#923816' : '#2E3E50',
              subColor: isPatient ? '#1E5CA8' : isCare ? '#C45B24' : '#55616B',
              bold: isPatient || isCare,
              double: isPatient,
              deceased: isDec,
              fontSize: isPatient ? 15.5 : 14.5,
            };
            return node.gender === 'F' ? renderCircleNode(common) : renderSquareNode(common);
          })
        )}
      </svg>
      </div>
      {renderLegend()}
    </div>
  );
};
