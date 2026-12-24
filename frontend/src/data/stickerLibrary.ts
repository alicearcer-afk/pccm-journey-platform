import curatedStickersRaw from './curatedStickers.json';

export type StickerCategoryId =
  | 'mood'
  | 'food'
  | 'animal'
  | 'nature'
  | 'daily'
  | 'local'
  | 'icons'
  | 'online';

export interface StickerAsset {
  id: string;
  name: string;
  src: string;
  category: StickerCategoryId;
  sourceLabel: string;
  sourceSite?: string;
  tags?: string[];
}

interface RawCuratedSticker {
  id: string;
  name: string;
  src: string;
  category: 'mood' | 'food' | 'animal' | 'nature' | 'daily';
  sourceSite: string;
  sourceLabel: string;
  tags: string[];
}

export const CURATED_STICKERS: StickerAsset[] = (curatedStickersRaw as RawCuratedSticker[]).map((item) => ({
  id: item.id,
  name: item.name,
  src: item.src,
  category: item.category,
  sourceSite: item.sourceSite,
  sourceLabel: item.sourceLabel,
  tags: item.tags,
}));

export const LOCAL_WATERCOLOR_STICKERS: StickerAsset[] = [
  { id: 'loc_kite', name: '小宝风筝', src: '/assets/sticker_kite.jpg', category: 'local', sourceLabel: '本院手绘', tags: ['风筝', '外孙', '温暖'] },
  { id: 'loc_soup', name: '小米粥', src: '/assets/sticker_soup.jpg', category: 'local', sourceLabel: '本院手绘', tags: ['小米粥', '美食', '老伴'] },
  { id: 'loc_radio', name: '收音机', src: '/assets/sticker_radio.jpg', category: 'local', sourceLabel: '本院手绘', tags: ['收音机', '听戏', '女儿'] },
  { id: 'loc_filter', name: '洗滤网', src: '/assets/sticker_filter.jpg', category: 'local', sourceLabel: '本院手绘', tags: ['滤网', '女婿', '家务'] },
  { id: 'loc_n1', name: '向阳鼓励', src: '/assets/stickers/nurse_encourage_1.jpg', category: 'local', sourceLabel: '本院手绘', tags: ['鼓励', '加油'] },
  { id: 'loc_n2', name: '小红花', src: '/assets/stickers/nurse_encourage_2.jpg', category: 'local', sourceLabel: '本院手绘', tags: ['红花', '表扬'] },
  { id: 'loc_n3', name: '暖心点赞', src: '/assets/stickers/nurse_encourage_3.jpg', category: 'local', sourceLabel: '本院手绘', tags: ['点赞', '很棒'] },
  { id: 'loc_n4', name: '顺畅呼吸', src: '/assets/stickers/nurse_encourage_4.jpg', category: 'local', sourceLabel: '本院手绘', tags: ['呼吸', '康复'] },
  { id: 'loc_n5', name: '平安守护', src: '/assets/stickers/nurse_encourage_5.jpg', category: 'local', sourceLabel: '本院手绘', tags: ['平安', '守护'] },
  { id: 'loc_n6', name: '早日康复', src: '/assets/stickers/nurse_encourage_6.jpg', category: 'local', sourceLabel: '本院手绘', tags: ['康复', '祝福'] },
  { id: 'loc_n7', name: '按时吸药', src: '/assets/stickers/nurse_encourage_7.jpg', category: 'local', sourceLabel: '本院手绘', tags: ['吸药', '提醒'] },
  { id: 'loc_n8', name: '元气满满', src: '/assets/stickers/nurse_encourage_8.jpg', category: 'local', sourceLabel: '本院手绘', tags: ['元气', '开心'] },
  { id: 'loc_n9', name: '加油打气', src: '/assets/stickers/nurse_encourage_9.jpg', category: 'local', sourceLabel: '本院手绘', tags: ['加油', '打气'] },
];

export const OPENSOURCE_ICON_STICKERS: StickerAsset[] = [
  { id: 'warm_heart', name: '红心牵挂', src: '/assets/stickers/free/fluent-emoji-flat__red-heart.svg', category: 'icons', sourceLabel: 'Fluent 开源', tags: ['爱心', '牵挂'] },
  { id: 'warm_spark', name: '闪耀爱心', src: '/assets/stickers/free/fluent-emoji-flat__sparkling-heart.svg', category: 'icons', sourceLabel: 'Fluent 开源', tags: ['爱心', '温暖'] },
  { id: 'warm_sunflower', name: '向日葵', src: '/assets/stickers/free/fluent-emoji-flat__sunflower.svg', category: 'icons', sourceLabel: 'Fluent 开源', tags: ['花', '向日葵'] },
  { id: 'warm_tulip', name: '郁金香', src: '/assets/stickers/free/fluent-emoji-flat__tulip.svg', category: 'icons', sourceLabel: 'Fluent 开源', tags: ['花', '郁金香'] },
  { id: 'warm_clover', name: '幸运四叶草', src: '/assets/stickers/free/fluent-emoji-flat__four-leaf-clover.svg', category: 'icons', sourceLabel: 'Fluent 开源', tags: ['四叶草', '幸运'] },
  { id: 'warm_sun', name: '暖阳照耀', src: '/assets/stickers/free/fluent-emoji-flat__sun.svg', category: 'icons', sourceLabel: 'Fluent 开源', tags: ['太阳', '阳光'] },
  { id: 'warm_rainbow', name: '雨后彩虹', src: '/assets/stickers/free/fluent-emoji-flat__rainbow.svg', category: 'icons', sourceLabel: 'Fluent 开源', tags: ['彩虹', '希望'] },
  { id: 'warm_bouquet', name: '鲜花祝福', src: '/assets/stickers/free/fluent-emoji-flat__bouquet.svg', category: 'icons', sourceLabel: 'Fluent 开源', tags: ['鲜花', '祝福'] },
  { id: 'warm_gift', name: '平安礼盒', src: '/assets/stickers/free/fluent-emoji-flat__wrapped-gift.svg', category: 'icons', sourceLabel: 'Fluent 开源', tags: ['礼物', '祝福'] },
  { id: 'warm_pray', name: '祈福安康', src: '/assets/stickers/free/fluent-emoji-flat__folded-hands.svg', category: 'icons', sourceLabel: 'Fluent 开源', tags: ['祈福', '安康'] },
  { id: 'warm_hug', name: '温暖拥抱', src: '/assets/stickers/free/fluent-emoji-flat__hugging-face.svg', category: 'icons', sourceLabel: 'Fluent 开源', tags: ['拥抱', '心情'] },
  { id: 'warm_smile', name: '满心欢喜', src: '/assets/stickers/free/fluent-emoji-flat__smiling-face-with-hearts.svg', category: 'icons', sourceLabel: 'Fluent 开源', tags: ['开心', '微笑'] },
  { id: 'rec_lungs', name: '顺畅呼吸', src: '/assets/stickers/free/noto__lungs.svg', category: 'icons', sourceLabel: 'Noto 开源', tags: ['呼吸', '肺'] },
  { id: 'rec_herb', name: '清新绿意', src: '/assets/stickers/free/noto__herb.svg', category: 'icons', sourceLabel: 'Noto 开源', tags: ['绿叶', '自然'] },
  { id: 'rec_wind', name: '微风拂面', src: '/assets/stickers/free/noto__leaf-fluttering-in-wind.svg', category: 'icons', sourceLabel: 'Noto 开源', tags: ['微风', '叶子'] },
  { id: 'rec_tea', name: '润喉热茶', src: '/assets/stickers/free/noto__teacup-without-handle.svg', category: 'icons', sourceLabel: 'Noto 开源', tags: ['茶', '美食'] },
  { id: 'rec_apple', name: '平平安安', src: '/assets/stickers/free/noto__red-apple.svg', category: 'icons', sourceLabel: 'Noto 开源', tags: ['苹果', '平安'] },
  { id: 'rec_orange', name: '大吉大利', src: '/assets/stickers/free/noto__tangerine.svg', category: 'icons', sourceLabel: 'Noto 开源', tags: ['橘子', '水果'] },
  { id: 'rec_trophy', name: '康复勋章', src: '/assets/stickers/free/noto__trophy.svg', category: 'icons', sourceLabel: 'Noto 开源', tags: ['奖杯', '鼓励'] },
  { id: 'rec_star', name: '今日之星', src: '/assets/stickers/free/noto__glowing-star.svg', category: 'icons', sourceLabel: 'Noto 开源', tags: ['星星', '表扬'] },
  { id: 'rec_thumb', name: '特别棒', src: '/assets/stickers/free/noto__thumbs-up.svg', category: 'icons', sourceLabel: 'Noto 开源', tags: ['点赞', '鼓励'] },
  { id: 'rec_biceps', name: '加油鼓劲', src: '/assets/stickers/free/noto__flexed-biceps.svg', category: 'icons', sourceLabel: 'Noto 开源', tags: ['加油', '力量'] },
  { id: 'rec_clap', name: '为您鼓掌', src: '/assets/stickers/free/noto__clapping-hands.svg', category: 'icons', sourceLabel: 'Noto 开源', tags: ['鼓掌', '祝贺'] },
  { id: 'rec_sleep', name: '安稳好眠', src: '/assets/stickers/free/noto__sleeping-face.svg', category: 'icons', sourceLabel: 'Noto 开源', tags: ['睡觉', '休息'] },
  { id: 'life_kite', name: '放风筝', src: '/assets/stickers/free/openmoji__kite.svg', category: 'icons', sourceLabel: 'OpenMoji 手绘', tags: ['风筝', '户外'] },
  { id: 'life_radio', name: '听京剧', src: '/assets/stickers/free/openmoji__radio.svg', category: 'icons', sourceLabel: 'OpenMoji 手绘', tags: ['收音机', '音乐'] },
  { id: 'life_bowl', name: '一碗热面', src: '/assets/stickers/free/openmoji__steaming-bowl.svg', category: 'icons', sourceLabel: 'OpenMoji 手绘', tags: ['热面', '美食'] },
  { id: 'life_dumpling', name: '热腾腾饺子', src: '/assets/stickers/free/openmoji__dumpling.svg', category: 'icons', sourceLabel: 'OpenMoji 手绘', tags: ['饺子', '美食'] },
  { id: 'life_teapot', name: '壶热茶', src: '/assets/stickers/free/openmoji__teapot.svg', category: 'icons', sourceLabel: 'OpenMoji 手绘', tags: ['茶壶', '热茶'] },
  { id: 'life_butterfly', name: '翩翩蝴蝶', src: '/assets/stickers/free/openmoji__butterfly.svg', category: 'icons', sourceLabel: 'OpenMoji 手绘', tags: ['蝴蝶', '动物'] },
  { id: 'life_dove', name: '和平鸽', src: '/assets/stickers/free/openmoji__dove.svg', category: 'icons', sourceLabel: 'OpenMoji 手绘', tags: ['鸽子', '和平'] },
  { id: 'life_sakura', name: '春暖花开', src: '/assets/stickers/free/openmoji__cherry-blossom.svg', category: 'icons', sourceLabel: 'OpenMoji 手绘', tags: ['樱花', '春天'] },
  { id: 'life_blossom', name: '小雏菊', src: '/assets/stickers/free/openmoji__blossom.svg', category: 'icons', sourceLabel: 'OpenMoji 手绘', tags: ['花', '雏菊'] },
  { id: 'life_hibiscus', name: '木槿花', src: '/assets/stickers/free/openmoji__hibiscus.svg', category: 'icons', sourceLabel: 'OpenMoji 手绘', tags: ['花', '木槿'] },
  { id: 'life_rose', name: '一朵红玫', src: '/assets/stickers/free/openmoji__rose.svg', category: 'icons', sourceLabel: 'OpenMoji 手绘', tags: ['玫瑰', '鲜花'] },
  { id: 'life_cat', name: '乖巧小猫', src: '/assets/stickers/free/openmoji__cat-face.svg', category: 'icons', sourceLabel: 'OpenMoji 手绘', tags: ['猫', '动物'] },
];

export const BUILTIN_STICKERS: StickerAsset[] = [
  ...CURATED_STICKERS,
  ...LOCAL_WATERCOLOR_STICKERS,
  ...OPENSOURCE_ICON_STICKERS,
];

export const STICKER_CATEGORIES: Array<{
  id: StickerCategoryId;
  label: string;
}> = [
  { id: 'mood', label: `治愈心情 (${CURATED_STICKERS.filter((s) => s.category === 'mood').length})` },
  { id: 'food', label: `暖心美食 (${CURATED_STICKERS.filter((s) => s.category === 'food').length})` },
  { id: 'animal', label: `萌宠动物 (${CURATED_STICKERS.filter((s) => s.category === 'animal').length})` },
  { id: 'nature', label: `治愈自然 (${CURATED_STICKERS.filter((s) => s.category === 'nature').length})` },
  { id: 'daily', label: `温馨日常 (${CURATED_STICKERS.filter((s) => s.category === 'daily').length})` },
  { id: 'local', label: `本院水彩 (${LOCAL_WATERCOLOR_STICKERS.length})` },
  { id: 'icons', label: `开源矢量 (${OPENSOURCE_ICON_STICKERS.length})` },
  { id: 'online', label: '在线免费搜图' },
];

export const LOCAL_QUICK_KEYWORDS = ['猫', '狗', '熊', '兔', '笑', '加油', '花', '蛋糕', '茶', '水果', '阳光', '拥抱'];

export const STICKER_SOURCES = [
  { id: 'all', label: '全部来源' },
  { id: 'vectorshelf.com', label: 'VectorShelf 手绘' },
  { id: 'clipart.free', label: 'ClipartFree' },
  { id: 'stickpng.com', label: 'StickPNG' },
  { id: 'purepng.com', label: 'PurePNG' },
];

const ZH_TO_EN_DICT: Record<string, string> = {
  花: 'flower',
  鲜花: 'bouquet',
  太阳: 'sun',
  阳光: 'sun',
  彩虹: 'rainbow',
  爱心: 'heart',
  心: 'heart',
  开心: 'smile',
  笑: 'smile',
  加油: 'muscle',
  点赞: 'thumb',
  拥抱: 'hug',
  猫: 'cat',
  狗: 'dog',
  熊: 'bear',
  兔: 'rabbit',
  鸟: 'bird',
  蝴蝶: 'butterfly',
  鱼: 'fish',
  茶: 'tea',
  粥: 'bowl',
  饺子: 'dumpling',
  蛋糕: 'cake',
  生日: 'birthday',
  苹果: 'apple',
  水果: 'fruit',
  西瓜: 'watermelon',
  音乐: 'music',
  星星: 'star',
  月亮: 'moon',
  云: 'cloud',
  树: 'tree',
  叶子: 'leaf',
  风筝: 'kite',
  礼物: 'gift',
  医院: 'hospital',
  医生: 'doctor',
  护士: 'nurse',
  药: 'pill',
  肺: 'lungs',
  呼吸: 'wind',
  睡觉: 'sleep',
  家庭: 'family',
  书: 'book',
  灯笼: 'lantern',
};

export const ONLINE_QUICK_KEYWORDS = ['花', '太阳', '爱心', '茶', '猫', '生日', '星星', '音乐'];

export async function searchFreeOnlineStickers(rawQuery: string): Promise<StickerAsset[]> {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];
  const query = ZH_TO_EN_DICT[trimmed] ?? trimmed;

  const searchRes = await fetch(
    `https://api.iconify.design/search?query=${encodeURIComponent(query)}&prefixes=fluent-emoji-flat,noto,openmoji&limit=18`
  );
  if (!searchRes.ok) {
    throw new Error(`免费贴纸库搜索暂不可用（HTTP ${searchRes.status}）`);
  }
  const searchJson = (await searchRes.json()) as { icons?: string[] };
  const iconIds = (searchJson.icons ?? []).slice(0, 16);
  if (iconIds.length === 0) return [];

  const grouped = new Map<string, string[]>();
  for (const fullId of iconIds) {
    const [prefix, name] = fullId.split(':');
    if (!prefix || !name) continue;
    const list = grouped.get(prefix) ?? [];
    list.push(name);
    grouped.set(prefix, list);
  }

  const labelMap: Record<string, string> = {
    'fluent-emoji-flat': 'Fluent 免费库',
    noto: 'Noto 免费库',
    openmoji: 'OpenMoji 手绘',
  };

  const results: StickerAsset[] = [];
  await Promise.all(
    Array.from(grouped.entries()).map(async ([prefix, names]) => {
      const batchRes = await fetch(
        `https://api.iconify.design/${prefix}.json?icons=${encodeURIComponent(names.join(','))}`
      );
      if (!batchRes.ok) return;
      const batchJson = (await batchRes.json()) as {
        width?: number;
        height?: number;
        icons?: Record<string, { body: string; width?: number; height?: number }>;
      };
      const defW = batchJson.width ?? 32;
      const defH = batchJson.height ?? 32;
      for (const name of names) {
        const icon = batchJson.icons?.[name];
        if (!icon) continue;
        const w = icon.width ?? defW;
        const h = icon.height ?? defH;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} {h}" width="128" height="128">${icon.body}</svg>`.replace(
          '{h}',
          String(h)
        );
        const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        results.push({
          id: `online_${prefix}_${name}`,
          name: name.replace(/-/g, ' '),
          src: dataUrl,
          category: 'online',
          sourceLabel: labelMap[prefix] ?? '开源免费库',
        });
      }
    })
  );

  return results;
}
