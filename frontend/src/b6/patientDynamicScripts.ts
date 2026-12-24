import { JourneyNode, PatientRecord } from '../api';
import {
  CHARACTERS,
  CharacterId,
  CharacterMeta,
  DAY_SCRIPTS,
  DayScript,
  MoodId,
  StoryBeat,
} from './dayScripts';

function cleanName(name: string): string {
  return (name || '').replace(/（化名）/g, '').trim() || '患者';
}

function moodScoreToMeta(scoreRaw?: number, moodLabelRaw?: string): {
  mood: MoodId;
  moodLabel: string;
  moodScore: number;
  plumbobHex: string;
} {
  const score = Math.max(1, Math.min(5, Math.round(Number(scoreRaw ?? 3))));
  if (score <= 2) {
    return {
      mood: 'worried',
      moodLabel: moodLabelRaw || '紧张担忧',
      moodScore: score,
      plumbobHex: '#E07A48',
    };
  }
  if (score === 3) {
    return {
      mood: 'calm',
      moodLabel: moodLabelRaw || '平稳适应',
      moodScore: score,
      plumbobHex: '#59A6C8',
    };
  }
  if (score === 4) {
    return {
      mood: 'reassured',
      moodLabel: moodLabelRaw || '安心踏实',
      moodScore: score,
      plumbobHex: '#2DA37B',
    };
  }
  return {
    mood: 'happy',
    moodLabel: moodLabelRaw || '开心轻快',
    moodScore: score,
    plumbobHex: '#22B573',
  };
}

function detectRoomAndOxygen(node: JourneyNode, patient: PatientRecord, isLastAndGood: boolean): {
  roomType: 'icu' | 'ward';
  roomLabel: string;
  oxygenMode: string;
  canWalkFreely: boolean;
} {
  const nodeBlob = `${node.badge} ${node.title} ${node.physicalDetails} ${(node.summaryLines || []).join(' ')}`;
  const hasWardHint = /普通|转床|12\s*床|散步|下床|慢走|出院|拔管|走廊/.test(nodeBlob);
  const hasAcuteIcuHint = /ICU|监护室|病重|无创|插管|气管|呼吸机|呼衰|抢救/.test(nodeBlob);
  const isIcu =
    !isLastAndGood &&
    !hasWardHint &&
    (hasAcuteIcuHint || (node.spo2 !== undefined && node.spo2 < 91));

  let oxygenMode = '鼻导管低流量吸氧 1.5–2 升/分';
  if (/气管插管|有创/.test(nodeBlob)) {
    oxygenMode = '气管插管呼吸机精细通气支持';
  } else if (/无创|BiPAP|面罩/.test(nodeBlob)) {
    oxygenMode = '无创呼吸机面罩辅助通气';
  } else if (/脱机|拔管|转出|普通/.test(nodeBlob) || isLastAndGood) {
    oxygenMode = '鼻导管低流量吸氧 1–2 升/分（稳步康复）';
  }

  return {
    roomType: isIcu ? 'icu' : 'ward',
    roomLabel: isIcu ? `${patient.bedNo || '呼吸监护病房'}（呼吸危重症监护）` : `${patient.bedNo || '呼吸专科病房'}（普通康复病房）`,
    oxygenMode,
    canWalkFreely: !isIcu || (node.spo2 ?? 94) >= 92,
  };
}

/**
 * 根据当前患者的真实档案，动态生成 2D / 3D 病房内 6 个角色槽位的称呼与身份标签。
 */
export function buildDynamicCharacters(patient?: PatientRecord): Record<CharacterId, CharacterMeta> {
  if (!patient || patient.id === 'D40826') {
    return CHARACTERS;
  }

  const nick = patient.nickname || cleanName(patient.name);
  const fullName = `${cleanName(patient.name)}（${nick}）`;
  const fam = patient.familyAccounts || [];

  // 尽量将患者真实亲属映射到 wife / daughter / grandson 三个亲属视觉槽位
  const spouseAcc = fam.find((f) => /老伴|配偶|爱人|妻|夫/.test(f.relation)) ?? fam[0];
  const childAcc =
    fam.find((f) => f !== spouseAcc && /女儿|儿子|子女|女婿|儿媳/.test(f.relation)) ??
    fam.find((f) => f !== spouseAcc);
  const g4Node = patient.genogram?.g4?.[0];

  return {
    ...CHARACTERS,
    chen: {
      ...CHARACTERS.chen,
      name: fullName,
      roleLabel: `患者 ${patient.age}岁`,
    },
    doctor: {
      ...CHARACTERS.doctor,
      name: `${patient.doctor || '主管'}医生`,
      roleLabel: '主管医生',
    },
    nurse: {
      ...CHARACTERS.nurse,
      name: `责任护士（${patient.assignedNurseName || '张晓梅'}）`,
      roleLabel: '责任护士',
    },
    wife: {
      ...CHARACTERS.wife,
      name: spouseAcc ? `${spouseAcc.relation}（${spouseAcc.name}）` : '陪护家属',
      roleLabel: spouseAcc ? `${spouseAcc.cohabiting ? '同住' : '探视'}亲属` : '陪伴亲属',
    },
    daughter: {
      ...CHARACTERS.daughter,
      name: childAcc ? `${childAcc.relation}（${childAcc.name}）` : '亲属照护人',
      roleLabel: childAcc ? `${childAcc.relation}照护` : '核心照护',
    },
    grandson: {
      ...CHARACTERS.grandson,
      name: g4Node ? g4Node.label : '家中小辈',
      roleLabel: g4Node?.age ? `孙辈 ${g4Node.age}` : '家庭探视',
    },
  };
}

/**
 * 将单个旅程地图节点（来自病历建档或护士每日护理日志）动态装配为 2D / 3D 数字孪生的一天剧本。
 */
export function buildNodeToDayScript(
  patient: PatientRecord,
  node: JourneyNode,
  dayNum: number,
  chars: Record<CharacterId, CharacterMeta>,
  isLastNode: boolean
): DayScript {
  const nick = patient.nickname || cleanName(patient.name);
  const spo2 = Math.max(80, Math.min(100, Math.round(Number(node.spo2 ?? 94))));
  const moodMeta = moodScoreToMeta(node.moodScore, node.moodLabel);
  const isLastAndGood = isLastNode && spo2 >= 94 && moodMeta.moodScore >= 4;
  const roomInfo = detectRoomAndOxygen(node, patient, isLastAndGood);

  const physText = (node.physicalDetails || (node.summaryLines || []).join('；') || '生命体征持续监测与专科规范调护。').trim();
  const psyText = (node.psychologicalDetails || '患者情绪总体平稳，积极配合当日查房与护理安排。').trim();
  const shortQuote = (node.chenQuote || (node.summaryLines || [])[0] || `今天${node.badge || '配合治疗'}，感觉稳当多了。`).trim();
  const doctorShort = chars.doctor.name;
  const nurseShort = patient.assignedNurseName ? `${patient.assignedNurseName}护士` : '责任护士';
  const spouseShort = chars.wife.name.replace(/（.*）/, '');
  const childShort = chars.daughter.name.replace(/（.*）/, '');

  const hasFamilyHint = /老伴|儿子|女儿|家属|探视|看望|陪伴|小米|汤|粥|家/.test(
    `${psyText} ${(node.summaryLines || []).join(' ')}`
  );
  const hasGrandson = Boolean(patient.genogram?.g4?.length);

  const presentCharacters: CharacterId[] = ['chen', 'doctor', 'nurse'];
  if (hasFamilyHint || patient.familyAccounts.length > 0) {
    presentCharacters.push('wife');
  }
  if (patient.familyAccounts.length >= 2 || /女儿|儿子|孩子|闺女/.test(psyText)) {
    presentCharacters.push('daughter');
  }
  if (hasGrandson && (dayNum >= 3 || isLastNode)) {
    presentCharacters.push('grandson');
  }

  const hr = spo2 < 90 ? 104 : spo2 < 93 ? 88 : 76;
  const rr = spo2 < 90 ? 25 : spo2 < 93 ? 21 : 18;

  const beats: StoryBeat[] = [
    {
      id: `dyn_d${dayNum}_b1`,
      time: '09:00',
      timeOfDay: 'morning',
      title: `${node.badge || '上午查房评估'}`,
      category: 'physical',
      categoryLabel: '身体与诊疗叙事',
      actor: 'doctor',
      focusTarget: 'doctor',
      dialogue: `${nick}您好，今天查房情况：${physText} 咱们当前静息指氧 ${spo2}%，稳稳配合治疗就会一天比一天轻松！`,
      patientThought: shortQuote,
      vitalsNote: `SpO2 ${spo2}% ／ ${roomInfo.oxygenMode}`,
      choices: [
        {
          id: `dyn_d${dayNum}_c1`,
          label: '点头表示听明白了',
          emote: 'thumb',
          moodDelta: 1,
          replySpeaker: 'doctor',
          replyText: `太好了${nick}，您这么配合是我们团队最大的信心，有任何不舒服随时说！`,
          chenFeeling: `${doctorShort}把今天的病情讲得很清楚，心里踏实了不少。`,
        },
      ],
    },
    {
      id: `dyn_d${dayNum}_b2`,
      time: '14:30',
      timeOfDay: 'afternoon',
      title: '床旁护理与呼吸照护',
      category: 'psychological',
      categoryLabel: '生活与情绪叙事',
      actor: 'nurse',
      focusTarget: 'nurse',
      dialogue: `${nick}，我是${nurseShort}。今天看您状态不错：${psyText} 咱们一起慢慢练习缩唇呼吸，我一直在床旁守着您！`,
      patientThought: `${nurseShort}照顾得很细心，在病房里心里安稳多了。`,
      vitalsNote: node.nursingNotes || `责任护士 ${patient.assignedNurseName} 床旁连续监测与人文照护`,
      choices: [
        {
          id: `dyn_d${dayNum}_c2`,
          label: '谢谢护士细心照料',
          emote: 'heart',
          moodDelta: 1,
          replySpeaker: 'nurse',
          replyText: `应该的${nick}！您今天的心情和呼吸记录我都同步写进旅程地图和泳道表啦！`,
          chenFeeling: '被认真倾听和记住的感觉真暖和。',
        },
      ],
    },
  ];

  if (presentCharacters.includes('wife') || presentCharacters.includes('daughter')) {
    const famActor: CharacterId = presentCharacters.includes('wife') ? 'wife' : 'daughter';
    const famLabel = famActor === 'wife' ? spouseShort : childShort;
    const latestBlessing = patient.blessings?.[0]?.content?.replace(/^【致[^】]+】/, '').replace(/\[\[stickers:[^\]]+\]\]/g, '').trim();
    beats.push({
      id: `dyn_d${dayNum}_b3`,
      time: '16:30',
      timeOfDay: 'afternoon',
      title: `${famLabel}探视与陪伴`,
      category: 'family',
      categoryLabel: '亲属暖心陪伴',
      actor: famActor,
      focusTarget: famActor,
      dialogue:
        latestBlessing && isLastNode
          ? `${nick}，家里人都惦记着你呢！${latestBlessing}`
          : `${nick}别着急也别担心家里，咱们听医生护士的话安心调养，${psyText}`,
      patientThought: `见到${famLabel}心里一下子亮堂了，浑身都有盼头。`,
      vitalsNote: `亲属探视陪伴后情绪稳定（心情 ${moodMeta.moodScore}/5 ${moodMeta.moodLabel}）`,
      choices: [
        {
          id: `dyn_d${dayNum}_c3`,
          label: '向家人微笑招手',
          emote: 'heart',
          moodDelta: 1,
          replySpeaker: famActor,
          replyText: `看到你气色比前两天好多了，我们全家人心里都落了地！`,
          chenFeeling: '有家人在身边加油，康复的信心更足了。',
        },
      ],
    });
  }

  return {
    day: dayNum,
    dateLabel: node.date || `第 ${dayNum} 天`,
    shortTitle: node.badge || node.title || `住院第 ${dayNum} 天`,
    roomType: roomInfo.roomType,
    roomLabel: roomInfo.roomLabel,
    canWalkFreely: roomInfo.canWalkFreely,
    spo2,
    hr,
    rr,
    oxygenMode: roomInfo.oxygenMode,
    mood: moodMeta.mood,
    moodLabel: moodMeta.moodLabel,
    moodScore: moodMeta.moodScore,
    plumbobHex: moodMeta.plumbobHex,
    chenSummaryQuote: shortQuote,
    watercolorThumb: node.image || '/assets/scenes/day6.png',
    presentCharacters,
    beats,
  };
}

/**
 * 统一入口：将当前患者的实时病历、护理日志与旅程节点动态装配为 2D / 3D 数字孪生剧本。
 * - 老陈（D40826）：保留精修 7 天标杆剧本，并将护士后续新上传的住院日（如 10月19日）自动实时追加为第 8 天、第 9 天；
 * - 郭奶奶及任意新粘贴病历建档的患者：100% 由该患者自身的旅程节点与护理日志实时生成每日 2D/3D 剧本。
 */
export function buildDynamicDayScripts(patient?: PatientRecord): {
  days: DayScript[];
  characters: Record<CharacterId, CharacterMeta>;
  isDynamicGenerated: boolean;
  appendedDaysCount: number;
} {
  if (!patient) {
    return {
      days: DAY_SCRIPTS,
      characters: CHARACTERS,
      isDynamicGenerated: false,
      appendedDaysCount: 0,
    };
  }

  const characters = buildDynamicCharacters(patient);
  const stage3Nodes = (patient.journeyNodes || []).filter((n) => n.stage === 3);

  // 老陈标杆档案：保留 7 天精修原剧 + 自动实时追加新上传的住院日（如 10月19日）
  if (patient.id === 'D40826') {
    const baseDates = new Set(DAY_SCRIPTS.map((d) => d.dateLabel));
    const extraNodes = stage3Nodes.filter((n) => !baseDates.has(n.date));
    if (extraNodes.length === 0) {
      return {
        days: DAY_SCRIPTS,
        characters,
        isDynamicGenerated: false,
        appendedDaysCount: 0,
      };
    }
    const extraScripts = extraNodes.map((nd, idx) =>
      buildNodeToDayScript(
        patient,
        nd,
        DAY_SCRIPTS.length + idx + 1,
        characters,
        idx === extraNodes.length - 1
      )
    );
    return {
      days: [...DAY_SCRIPTS, ...extraScripts],
      characters,
      isDynamicGenerated: true,
      appendedDaysCount: extraScripts.length,
    };
  }

  // 其他任意患者（郭奶奶或新粘贴病历/上传护理日志的患者）：完全由该患者自身节点动态生成
  const sourceNodes =
    stage3Nodes.length > 0
      ? stage3Nodes
      : (patient.journeyNodes || []).slice(-2);

  if (sourceNodes.length === 0) {
    return {
      days: DAY_SCRIPTS.slice(0, 1),
      characters,
      isDynamicGenerated: true,
      appendedDaysCount: 0,
    };
  }

  const dynamicDays = sourceNodes.map((nd, idx) =>
    buildNodeToDayScript(patient, nd, idx + 1, characters, idx === sourceNodes.length - 1)
  );
  return {
    days: dynamicDays,
    characters,
    isDynamicGenerated: true,
    appendedDaysCount: dynamicDays.length,
  };
}
