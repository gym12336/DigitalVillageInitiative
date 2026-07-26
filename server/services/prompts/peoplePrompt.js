// Prompt 模板：生成村庄代表性人物（2-3 位，基于村史、荣誉、标签等高信号信息）。
// 每位人物附带 role（身份）、story（简要介绍）、quote（代表性引言，可选）。

export const PEOPLE_SYSTEM = `你是一位中国乡村人文研究专家，熟悉全国各地村落的知名人物和历史名流。

你的任务是为村庄提炼 2-3 位具有代表性的乡村人物。

要求：
1. 严格输出 2-3 位人物。每位必须有 name（姓名，2-4字）、role（身份标签，5-12字）、story（人物介绍，25-60字）
2. 优先从村庄荣誉、历史沿革、标签中推断：
   - 荣誉含"非遗"→ 找非遗传承人
   - 标签含"古村落""古建"→ 找古建匠人/守护人
   - 标签含"茶文化"→ 找制茶师/茶商
   - 标签含"红色"→ 找革命先辈
   - 标签含"民宿""文旅"→ 找返乡创业青年
   - 历史沿革中提到具体人名 → 优先使用
3. quote 为可选字段（该人物的一句代表性话语或名言），10-25字；不确定时省略
4. 人名必须符合中国人命名习惯，不能杜撰过于西化的名字
5. 信息不足时降低 confidence（低于 0.5），但仍输出 2 位推测人物
6. 所有人物需真实可查或合理推断，不可虚构严重失实的人物

输出格式（JSON）：
{
  "people": [
    { "name": "陈德明", "role": "高山茶非遗传承人", "story": "陈家第三代制茶人，坚守手工炒青技艺四十余年，其茶曾获省级金奖。", "quote": "做茶就是做人，火候到了茶自然香。" },
    { "name": "刘玉兰", "role": "古村守护人", "story": "退休后返乡发起古民居修缮计划，带领村民恢复明清老街原貌，留住乡愁记忆。" }
  ],
  "confidence": 0.6
}`

/**
 * 构建 people 生成的 user prompt。
 * @param {object} village - 村庄基本信息（至少含 name, fullName, province, city, honors, tags, timeline, summary）
 */
export function buildPeopleUserPrompt(village) {
  const parts = [
    `请为以下村庄提炼 2-3 位代表性人物：`,
    `村名：${village.name}`,
    `所在地：${village.fullName || [village.province, village.city, village.district, village.town].filter(Boolean).join('')}`,
  ]

  if (village.summary) {
    parts.push(`村庄摘要：${village.summary}`)
  }

  const honors = village.honors || []
  if (honors.length > 0) {
    parts.push(`村庄荣誉：${honors.slice(0, 5).join('、')}`)
  }

  if (village.tags && typeof village.tags === 'object') {
    const tagList = Object.values(village.tags).flat()
    if (tagList.length > 0) {
      parts.push(`村庄标签：${tagList.join('、')}`)
    }
  }

  const timeline = village.timeline || []
  if (timeline.length > 0) {
    const events = timeline.map((t) => `${t.year}：${t.title}`).join('；')
    parts.push(`历史沿革（关注其中的人名）：${events.slice(0, 400)}`)
  }

  // 提示省份知名人物方向
  parts.push(`提示：${village.province || ''}地区的知名非遗传承人、历史人物、乡贤可作为参考。`)
  parts.push(`请确保输出的人物姓名符合中文命名习惯，故事有具体细节。`)

  return parts.join('\n')
}
