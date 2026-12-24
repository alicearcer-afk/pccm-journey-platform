import { CharacterId, HotspotId, InteractionChoice } from './dayScripts';

export type NpcRecipientId = Exclude<CharacterId, 'chen'>;

export interface NpcMessage {
  id: string;
  targetNpc: NpcRecipientId;
  day: number;
  dateLabel: string;
  content: string;
  replyText: string;
  replyEmote: InteractionChoice['emote'];
  createdAt: string;
  sourceMode: '2d' | '3d';
}

const STORAGE_KEY = 'pccm_b6_npc_messages_v1';

export const NPC_QUICK_PROMPTS: Record<NpcRecipientId, string[]> = {
  doctor: [
    '谢谢李大夫画图讲清楚，我心里踏实多了',
    '今天喘气顺快不少，啥时候能转普通病房？',
    '回家后我一定按时吸药、不再受凉',
  ],
  nurse: [
    '姑娘辛苦了，天天守着照顾我真暖心',
    '刚才靠枕歇了会儿，现在呼吸轻松多了',
    '麻烦帮我给老伴和闺女报个平安',
  ],
  wife: [
    '别太累着自己，回家我想喝你熬的小米粥',
    '阳台那几盆花替我多照看着点儿',
    '看见你隔窗挥手，我一下就有劲儿了',
  ],
  daughter: [
    '闺女别操心花销和家里事，我好好养病',
    '小收音机里的京剧真解闷，谢谢闺女',
    '出院后大字吸药签我一定照着做',
  ],
  grandson: [
    '小宝画的风筝太神气啦，外公天天看着呢',
    '等外公出院养好身子，就带你去公园放风筝',
    '在学校要听话，外公很快就回家啦',
  ],
};

export function resolveNpcRecipient(
  hotspot: HotspotId | null,
  fallbackSpeaker: CharacterId
): NpcRecipientId {
  if (
    hotspot === 'doctor' ||
    hotspot === 'nurse' ||
    hotspot === 'wife' ||
    hotspot === 'daughter' ||
    hotspot === 'grandson'
  ) {
    return hotspot;
  }
  if (hotspot === 'wallArt') return 'grandson';
  if (hotspot === 'thermos') return 'wife';
  if (hotspot === 'radio') return 'daughter';
  if (hotspot === 'whiteboard' || hotspot === 'monitor' || hotspot === 'bed' || hotspot === 'walker') {
    return 'nurse';
  }
  if (hotspot === 'niv') return 'doctor';
  if (fallbackSpeaker !== 'chen') return fallbackSpeaker;
  return 'nurse';
}

export function generateNpcReply(
  npc: NpcRecipientId,
  message: string,
  day: number,
  patientCallName = '陈叔'
): { replyText: string; emote: InteractionChoice['emote'] } {
  const txt = message.trim();
  const call = patientCallName || '陈叔';

  if (npc === 'doctor') {
    if (/拔管|出院|转|普通|回家/.test(txt)) {
      return {
        replyText:
          day >= 6
            ? `${call}，您的血氧和自主呼吸一天比一天稳，很快就能平稳转入普通病房、准备回家调养啦！`
            : `${call}放心，咱们先把炎症和指标稳稳调理好，一达标我就第一时间安排您进入下一阶段康复！`,
        emote: 'sparkle',
      };
    }
    if (/顺快|松快|轻松|舒服|好多了|好转/.test(txt)) {
      return {
        replyText:
          `太好了${call}！听您说呼吸顺快多了我也特别高兴，说明这几天的治疗和您的配合都非常见效！`,
        emote: 'thumb',
      };
    }
    if (/憋|疼|难受|闷|咳|喘不上|气短/.test(txt)) {
      return {
        replyText:
          `收到您的反馈${call}！我马上再为您核对一下通气参数和血氧波形，您放慢呼气节拍，有不舒服随时告诉我。`,
        emote: 'breath',
      };
    }
    if (/谢|辛苦|踏实|画图|明白/.test(txt)) {
      return {
        replyText:
          `您太客气了${call}，您配合得这么好才是康复最快的关键！有任何不明白的我随时再为您详细讲解。`,
        emote: 'thumb',
      };
    }
    return {
      replyText:
        `${call}您的留言我认真记进今天查房小结啦！您的呼吸正稳步好转，咱们一起稳扎稳打往下走。`,
      emote: 'thumb',
    };
  }

  if (npc === 'nurse') {
    if (/平安|老伴|闺女|女儿|儿子|家人|语音/.test(txt)) {
      return {
        replyText:
          `好嘞${call}！我这就把您的话记进今天的沟通本，趁探视间隙转告您的家人，让他们彻底安心！`,
        emote: 'heart',
      };
    }
    if (/顺快|松快|轻松|舒服|好多了|好转/.test(txt)) {
      return {
        replyText:
          '太棒啦陈叔！听您说呼吸顺快多了，说明您恢复得特别好，我这就记进今天的康复小红花里！',
        emote: 'thumb',
      };
    }
    if (/渴|水|冷|热|枕头|被|不舒服|难受|憋|喘不上/.test(txt)) {
      return {
        replyText:
          '收到陈叔！我立刻过来帮您调整枕头高度和舒适度，顺便复测一下指氧，您别客气，随时叫我就行。',
        emote: 'breath',
      };
    }
    if (/谢|辛苦|暖心|照顾/.test(txt)) {
      return {
        replyText:
          '能陪着您一天比一天轻松，我们全病区姑娘心里都可高兴啦！您的留言我贴进旅程地图留作纪念哦！',
        emote: 'heart',
      };
    }
    return {
      replyText:
        '陈叔的留言收到啦！我已经帮您工整记在今天的床旁沟通记录里，您安心调养，我一直都在旁边守着。',
      emote: 'sparkle',
    };
  }

  if (npc === 'wife') {
    if (/粥|吃|饭|汤/.test(txt)) {
      return {
        replyText:
          '哎呀我知道你最馋这口！金黄的小米早备好了，等你出院回家我天天小火慢熬出厚米油，管够喝！',
        emote: 'heart',
      };
    }
    if (/花|君子兰|家|累/.test(txt)) {
      return {
        replyText:
          '放心吧老头子，阳台的花我天天照看着，家里有闺女女婿搭把手，我一点不累，你专心把身子养利索！',
        emote: 'heart',
      };
    }
    return {
      replyText:
        '听见你的话我心里暖烘烘的！你听大夫和护士的话好好养着，我天天在这儿等你一起回家晒太阳。',
      emote: 'heart',
    };
  }

  if (npc === 'daughter') {
    if (/戏|收音机|京剧/.test(txt)) {
      return {
        replyText:
          '知道您爱听《定军山》和《空城计》，里面还拷了好多折子戏呢！您边听边慢慢练呼吸，解闷又舒心！',
        emote: 'music',
      };
    }
    if (/花销|钱|操心|累|家/.test(txt)) {
      return {
        replyText:
          '爸您真别挂念这些，家里和费用我都安排得妥妥的！您安安心心养好肺，就是给全家最大的福气！',
        emote: 'heart',
      };
    }
    if (/药|吸氧|滤网|步骤/.test(txt)) {
      return {
        replyText:
          '放心吧爸，大字 1-2-3 吸药步骤签我都贴好了，家里制氧机滤网也洗得干干净净，就等您顺顺当当回家！',
        emote: 'sparkle',
      };
    }
    return {
      replyText:
        '收到爸爸的留言啦！我这就转发到家庭群给妈和小宝看，咱们一家人陪着您一天天好起来！',
      emote: 'heart',
    };
  }

  // grandson
  if (/风筝|画|公园/.test(txt)) {
    return {
      replyText:
        '耶！外公拉钩钩！我把最大的燕子风筝线轴都收好啦，等外公回家咱们一起去公园放高高！',
      emote: 'sparkle',
    };
  }
  return {
    replyText:
      '外公最棒啦！我会乖乖听妈妈的话，天天给外公画新画，外公快快好起来回家陪我玩！',
    emote: 'heart',
  };
}

export function loadStoredNpcMessages(): NpcMessage[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredNpcMessages(list: NpcMessage[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // 忽略隐私模式或配额限制
  }
}

export function formatNowTime(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}
