<template>
  <section v-if="village" class="vd">
    <!-- ▍感受：全宽大图轮播 -->
    <div class="gallery" @mouseenter="pauseAuto" @mouseleave="resumeAuto">
      <button v-if="gallery.length > 1" class="g-arrow left" aria-label="上一张" @click="prevImg">‹</button>
      <transition name="fade" mode="out-in">
        <div :key="galleryIndex" class="g-stage" :style="{ backgroundImage: `url(${gallery[galleryIndex]})` }">
          <img class="g-probe" :src="gallery[galleryIndex]" alt="" @error="onImgError" />
          <AiCoverBadge v-if="village.coverSource === 'ai' && galleryIndex === 0" class="detail-ai-badge" />
        </div>
      </transition>
      <button v-if="gallery.length > 1" class="g-arrow right" aria-label="下一张" @click="nextImg">›</button>
      <div v-if="gallery.length > 1" class="g-dots">
        <button v-for="(g, i) in gallery" :key="i" class="dot" :class="{ active: i === galleryIndex }" @click="galleryIndex = i" />
      </div>
      <!-- 投稿封面按钮 -->
      <button class="cover-submit-btn" title="拍摄了该村实景照片？投稿为封面" @click="showCoverSubmit = true">📸 投稿封面</button>
    </div>

    <!-- 封面投稿弹窗 -->
    <div v-if="showCoverSubmit" class="cover-modal-mask" @click.self="showCoverSubmit = false">
      <div class="cover-modal">
        <h3>📸 投稿「{{ village.name }}」封面</h3>
        <p class="cover-modal-desc">实景照片经管理员审核通过后，将替换当前封面。</p>
        <input
          ref="coverFileInput"
          type="file"
          accept="image/*"
          class="cover-modal-file"
          @change="onCoverFilePicked"
        />
        <div v-if="coverPreview" class="cover-modal-preview">
          <img :src="coverPreview" alt="预览" />
        </div>
        <div class="cover-modal-actions">
          <button class="cover-modal-btn cancel" @click="showCoverSubmit = false">取消</button>
          <button class="cover-modal-btn submit" :disabled="!coverFileObj || coverSubmitting" @click="doCoverSubmit">
            {{ coverSubmitting ? '提交中…' : '提交审核' }}
          </button>
        </div>
        <p v-if="coverSubmitMsg" class="cover-modal-msg" :class="{ err: coverSubmitErr }">{{ coverSubmitMsg }}</p>
      </div>
    </div>

    <DetailToc :items="tocItems" />

    <div class="container">
      <router-link :to="backPath" class="back">← 返回{{ backLabel }}</router-link>

      <!-- ▍感受：基本信息 + 荣誉 -->
      <header class="head">
        <h1>{{ village.name }}</h1>
        <p class="loc">{{ village.province }} · {{ village.city }} · {{ village.district }}<template v-if="village.town"> · {{ village.town }}</template></p>
        <div class="honors">
          <span v-for="h in village.honors" :key="h" class="honor-badge">{{ h }}</span>
        </div>
        <div class="info-bar">
          <span class="cert" :class="certClass">✓ {{ village.certLabel }}</span>
          <span class="stat-pill" title="浏览量">👁️ {{ viewCount }} 次浏览</span>
          <span class="stat-pill" title="收藏数">⭐ {{ favCount }} 收藏</span>
          <span v-if="village.manager && village.manager.name" class="manager">
            <span class="m-avatar">{{ village.manager.name.charAt(0) }}</span>
            <span class="m-text">{{ village.manager.name }} · {{ village.manager.role }}</span>
          </span>
          <span class="socials">
            <button
              v-for="s in socialList"
              :key="s.key"
              class="social"
              :class="{ off: !s.on }"
              :disabled="!s.on"
              :title="s.on ? `在${s.label}搜索该村` : `${s.label}（未入驻）`"
              @click="openSocial(s)"
            >{{ s.icon }}</button>
          </span>
        </div>
      </header>

      <!-- ▍感受：速览信息卡 facts -->
      <section id="toc-facts" v-if="village.facts" class="facts-strip">
        <div class="fact-card">
          <span class="fact-icon">🏔️</span>
          <span class="fact-label">海拔</span>
          <span class="fact-value">{{ village.facts.elevation }}</span>
        </div>
        <div class="fact-card">
          <span class="fact-icon">🏛️</span>
          <span class="fact-label">建村年代</span>
          <span class="fact-value">{{ village.facts.founded }}</span>
        </div>
        <div class="fact-card">
          <span class="fact-icon">🏘️</span>
          <span class="fact-label">村落规模</span>
          <span class="fact-value">{{ village.facts.scale }}</span>
        </div>
        <div class="fact-card">
          <span class="fact-icon">🌸</span>
          <span class="fact-label">最佳季节</span>
          <span class="fact-value">{{ village.facts.bestSeason }}</span>
        </div>
        <div class="fact-card">
          <span class="fact-icon">🚗</span>
          <span class="fact-label">到达方式</span>
          <span class="fact-value">{{ village.facts.access }}</span>
        </div>
      </section>

      <!-- ▍了解：分段正文 sections（双列卡片） -->
      <section id="toc-sections" v-if="hasSections" class="block">
        <h2 class="b-title">深入了解</h2>
        <!-- KPI 数字磁贴 -->
        <div v-if="sectionKpis.length" class="kpi-strip">
          <div v-for="k in sectionKpis" :key="k.label" class="kpi-card">
            <span class="kpi-value">{{ k.value }}<small class="kpi-unit">{{ k.unit }}</small></span>
            <span class="kpi-label">{{ k.label }}</span>
          </div>
        </div>
        <div class="sec-grid">
          <div v-for="(text, title) in village.sections" :key="title" class="sec-part">
            <h3 class="sec-title">{{ title }}</h3>
            <div class="sec-body" :class="{ folded: !expandedSections.has(title), expandable: text.length > FOLD_LIMIT }">
              <p class="sec-text">{{ text }}</p>
              <div v-if="text.length > FOLD_LIMIT && !expandedSections.has(title)" class="sec-fade"></div>
            </div>
            <button v-if="text.length > FOLD_LIMIT" class="sec-expand-btn" @click="toggleSection(title)">
              {{ expandedSections.has(title) ? '收起 ▲' : '展开全文 ▼' }}
            </button>
          </div>
        </div>
      </section>
      <!-- 兜底：无 sections 时展示原 intro -->
      <section v-else class="block section-alt">
        <h2 class="b-title">村庄详述</h2>
        <p class="intro">{{ village.intro }}</p>
      </section>

      <!-- 「了解」区视觉分组条 -->
      <div v-if="hasSections" class="explore-divider">
        <span class="explore-divider-text">深入了解</span>
      </div>

      <!-- ▍了解：历史沿革时间线 timeline -->
      <section id="toc-timeline" v-if="village.timeline && village.timeline.length" class="block section-alt">
        <h2 class="b-title">历史沿革</h2>
        <div class="timeline">
          <div v-for="(node, i) in village.timeline" :key="i" class="tl-node" :class="{ 'tl-first': i === 0, 'tl-last': i === village.timeline.length - 1 }">
            <div class="tl-dot"></div>
            <div class="tl-card">
              <span class="tl-year">{{ node.year }}</span>
              <h3 class="tl-title">{{ node.title }}</h3>
              <p class="tl-desc">{{ node.description }}</p>
            </div>
          </div>
        </div>
      </section>

      <!-- ▍了解：特色标签（卡片式） -->
      <section id="toc-tags" class="block">
        <h2 class="b-title">特色标签</h2>
        <div class="tag-grid">
          <div v-for="(items, cat) in village.tags" :key="cat" class="tag-card">
            <span class="cat-name">{{ cat }}</span>
            <div class="cat-tags">
              <router-link v-for="t in items" :key="t" class="mini-tag" :to="{ path: '/villages', query: { tag: t } }">{{ t }}</router-link>
            </div>
          </div>
        </div>
      </section>

      <!-- ▍了解：特产 & 美食 specialties -->
      <section id="toc-specialties" v-if="village.specialties && village.specialties.length" class="block section-alt">
        <h2 class="b-title">特产 & 美食</h2>
        <div class="sp-grid">
          <div v-for="(sp, i) in village.specialties" :key="i" class="sp-card">
            <div class="sp-icon-wrap">
              <span class="sp-icon">{{ sp.icon }}</span>
            </div>
            <div class="sp-body">
              <h3 class="sp-name">{{ sp.name }}</h3>
              <p v-if="sp.tag" class="sp-tag">{{ sp.tag }}</p>
              <p class="sp-desc">{{ sp.description }}</p>
            </div>
          </div>
        </div>
      </section>

      <!-- ▍了解：民俗节庆 festivals -->
      <section id="toc-festivals" v-if="village.festivals && village.festivals.length" class="block">
        <h2 class="b-title">民俗节庆</h2>
        <p v-if="festivalData.nextFestival" class="fe-countdown">
          🎉 距下一个节庆「{{ festivalData.nextFestival.name }}」还有 <strong>{{ festivalData.nextFestival.name }}</strong>，约在 {{ festivalData.nextFestival.time }}
        </p>
        <div class="fe-timeline">
          <div v-for="(fe, i) in festivalData.items" :key="i" class="fe-tl-card">
            <span class="fe-tl-dot"></span>
            <span class="fe-time">{{ fe.time }}</span>
            <h3 class="fe-name">{{ fe.name }}</h3>
            <p class="fe-desc">{{ fe.description }}</p>
          </div>
        </div>
      </section>

      <!-- ▍了解：导览点位 + 村庄定位地图 -->
      <section id="toc-guide" class="block section-alt">
        <h2 class="b-title">导览点位</h2>
        <div class="guide-layout">
          <!-- 路线式导览列表 -->
          <ol class="guide-route">
            <li
              v-for="(g, i) in guidePoints"
              :key="i"
              class="gr-item"
              :class="{ active: activeGuideIdx === i }"
              @click="focusGuidePoint(i)"
              @mouseenter="highlightGuideMarker(i)"
              @mouseleave="highlightGuideMarker(-1)"
            >
              <span class="gr-dot">{{ i + 1 }}</span>
              <div class="gr-body">
                <p class="gr-name">{{ g.name }}</p>
                <p class="gr-note">{{ g.note }}</p>
                <span class="gr-stay">建议停留 {{ g.stay || '15-20' }} 分钟</span>
              </div>
            </li>
          </ol>
          <div v-if="hasCoord" class="loc-map-wrap">
            <div ref="locMapEl" class="loc-map"></div>
            <p class="loc-coord">📍 {{ village.province }}{{ village.city }} · {{ coordText }}</p>
          </div>
        </div>
      </section>

      <!-- ▍了解：乡村人物 -->
      <section id="toc-people" class="block">
        <h2 class="b-title">乡村人物</h2>
        <!-- 有人物数据 -->
        <div v-if="people.length" class="people-grid">
          <article v-for="(p, i) in people" :key="i" class="person-card" :class="{ 'has-story': p.story, 'has-quote': p.quote }">
            <div class="p-head">
              <div class="p-avatar">{{ (p.name || '人').slice(0, 1) }}</div>
              <div class="p-body">
                <p class="p-name">{{ p.name || '待采集' }}</p>
                <p class="p-role">{{ p.role || '乡村人物' }}</p>
              </div>
            </div>
            <blockquote v-if="p.quote" class="p-quote">"{{ p.quote }}"</blockquote>
            <div v-if="p.story" class="p-story-wrap" :class="{ folded: !expandedPeople.has(i) }">
              <p class="p-story">{{ p.story }}</p>
              <div v-if="p.story.length > 120 && !expandedPeople.has(i)" class="sec-fade"></div>
            </div>
            <button v-if="p.story && p.story.length > 120" class="sec-expand-btn" @click="togglePerson(i)">
              {{ expandedPeople.has(i) ? '收起 ▲' : '展开全文 ▼' }}
            </button>
          </article>
        </div>
        <!-- 无人物数据：引导搜索 + 实践队贡献 -->
        <div v-else class="people-empty">
          <div class="pe-cards">
            <div class="pe-card">
              <span class="pe-card-icon">🔍</span>
              <p class="pe-card-title">搜索当地知名人物</p>
              <p class="pe-card-desc">可先搜索该村所在县的县志、非遗传承人名录、地方志等公开资料，整理后录入。</p>
            </div>
            <div class="pe-card">
              <span class="pe-card-icon">📝</span>
              <p class="pe-card-title">实践队贡献</p>
              <p class="pe-card-desc">实践队员完成实地走访后，可在「实践成果」中上传人物访谈记录，经审核后同步至此。</p>
            </div>
          </div>
          <p class="pe-hint">{{ peopleHint }}</p>
        </div>
      </section>

      <!-- ▍关联：该村实践成果 -->
      <section id="toc-results" class="block section-alt">
        <div class="res-head">
          <h2 class="b-title">该村实践成果</h2>
          <button class="res-cta" @click="goStartPractice">在此发起实践 →</button>
        </div>
        <div v-if="relatedResults.length" class="res-grid">
          <article v-for="r in relatedResults" :key="r.id" class="res-card" @click="goPractice(r)">
            <div class="res-cover" :style="{ backgroundImage: `url(${r.cover})` }">
              <span v-if="r._real" class="res-real">真实成果</span>
            </div>
            <div class="res-body"><p class="res-title">{{ r.title }}</p><p class="res-school">{{ r.school }}</p></div>
          </article>
        </div>
        <p v-else class="res-empty">还没有团队在这里发布实践成果。成为第一个 —— 点「在此发起实践」，成果发布后将展示在这里。</p>
      </section>

      <!-- ▍关联：推荐村落 -->
      <section v-if="recommendTotal" id="toc-recommend" class="block section-alt">
        <h2 class="b-title">探索更多村落</h2>
        <div class="rec-grid">
          <!-- 附近村落 -->
          <article v-for="r in recommendedNearby" :key="'n-' + r.village.id" class="rec-card" @click="$router.push('/villages/' + r.village.id)">
            <div class="rec-chip nearby">📍 附近</div>
            <div class="rec-cover" :style="{ backgroundImage: `url(${r.village.cover})` }">
              <div v-if="!r.village.cover" class="rec-cover-fb">{{ r.village.name.charAt(0) }}</div>
            </div>
            <div class="rec-body">
              <p class="rec-name">{{ r.village.name }}</p>
              <p class="rec-meta">{{ r.bearing }} {{ formatDistance(r.distanceKm) }}</p>
              <p class="rec-summary">{{ r.village.summary }}</p>
            </div>
          </article>
          <!-- 同类村落 -->
          <article v-for="r in recommendedSimilar" :key="'s-' + r.village.id" class="rec-card" @click="$router.push('/villages/' + r.village.id)">
            <div class="rec-chip similar">🏷️ 同类</div>
            <div class="rec-cover" :style="{ backgroundImage: `url(${r.village.cover})` }">
              <div v-if="!r.village.cover" class="rec-cover-fb">{{ r.village.name.charAt(0) }}</div>
            </div>
            <div class="rec-body">
              <p class="rec-name">{{ r.village.name }}</p>
              <p class="rec-meta">
                <span v-for="t in r.sharedTags" :key="t" class="rec-tag">{{ t }}</span>
              </p>
              <p class="rec-summary">{{ r.village.summary }}</p>
            </div>
          </article>
        </div>
      </section>

      <!-- ▍关联：工具条 -->
      <section class="block actions">
        <button v-if="hasCoord" class="act-btn" @click="navigateToVillage">📍 导航到这里</button>
        <button class="act-btn" @click="downloadGuideMap">🗺️ 生成导览地图</button>
        <button class="act-btn" @click="sharePage">📤 分享本页</button>
        <button class="act-btn" :disabled="posterLoading" @click="makePoster">🎨 {{ posterLoading ? '生成中…' : '生成海报' }}</button>
      </section>
    </div>

    <!-- 浮动：点赞 + 收藏 -->
    <div class="float-actions">
      <button class="fa-btn" :class="{ on: liked }" @click="liked = !liked">{{ liked ? '❤️' : '🤍' }}<span>点赞</span></button>
      <button class="fa-btn" :class="{ on: faved }" @click="toggleFav">{{ faved ? '⭐' : '☆' }}<span>收藏</span></button>
    </div>

    <!-- 海报预览弹层 -->
    <div v-if="posterUrl" class="poster-mask" @click.self="closePoster">
      <div class="poster-box">
        <img :src="posterUrl" class="poster-img" alt="村庄海报" />
        <div class="poster-actions">
          <button class="poster-btn primary" @click="savePoster">💾 保存图片</button>
          <button class="poster-btn" @click="closePoster">关闭</button>
        </div>
        <p class="poster-hint">长按图片可保存或分享到社交平台</p>
      </div>
    </div>

    <AppToast ref="toastRef" />
  </section>
  <section v-else-if="error" class="vd empty-page">
    <p>{{ error }}。<router-link :to="backPath">返回{{ backLabel }}</router-link></p>
  </section>
  <section v-else class="vd empty-page">
    <div class="skeleton">
      <div class="sk-banner"></div>
      <div class="sk-container">
        <div class="sk-line sk-title"></div>
        <div class="sk-line sk-sub"></div>
        <div class="sk-line sk-sub short"></div>
        <div class="sk-row"><div class="sk-card"></div><div class="sk-card"></div><div class="sk-card"></div></div>
        <div class="sk-line sk-text"></div>
        <div class="sk-line sk-text"></div>
        <div class="sk-line sk-text short"></div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import * as echarts from 'echarts'
import AppToast from '@/components/AppToast.vue'
import DetailToc from '@/components/DetailToc.vue'
import AiCoverBadge from '@/components/AiCoverBadge.vue'
import { fetchVillage, fetchAllVillages, recordView, toggleFavorite } from '@/api/villages.js'
import { createGeoLoader } from '@/lib/geoLoader.js'
import { scatterGuidePoints, nearbyVillages, similarVillages, festivalTimeline } from '@/lib/encyclopedia.js'
import { generateVillagePoster, downloadDataUrl } from '@/lib/villagePoster.js'
import practiceData from '@/modules/practice/practice-data.json'
import { apiListPublished } from '@/modules/practice/mine/api.js'

const route = useRoute()
const village = ref(null)
const loading = ref(true)
const error = ref('')
// 该村真实已发布成果（按 villageId 精确关联）。
const publishedForVillage = ref([])

// 记住来源页：回退到进入本页前的那个百科子页，而非固定回全部村庄。
// history.state.back 是进入本页前的 fullPath；须在任何内部导航前读取（setup 时快照）。
const BACK_LABELS = [
  { prefix: '/villages/honors', label: '名村榜单' },
  { prefix: '/villages/atlas', label: '数据图鉴' },
  { prefix: '/villages', label: '乡村列表' },
]
// 允许回退的来源页：全部村庄 / 名村榜单 / 数据图鉴（含 query）。
// 来自另一个村详情页（/villages/:id）或站外/直接访问 → 回全部村庄。
const backPath = (() => {
  const from = window.history.state && window.history.state.back
  if (typeof from !== 'string') return '/villages'
  const base = from.split('?')[0]
  const ok = base === '/villages' || base === '/villages/honors' || base === '/villages/atlas'
  return ok ? from : '/villages'
})()
const backLabel = computed(() => {
  const base = backPath.split('?')[0]
  const hit = BACK_LABELS.find((b) => base === b.prefix || base.startsWith(b.prefix + '/'))
  return hit ? hit.label : '乡村列表'
})

// 展示用计数（收藏点击后本地即时更新，避免重拉整页）
const viewCount = ref(0)
const favCount = ref(0)

async function loadVillage(id) {
  loading.value = true
  error.value = ''
  liked.value = false
  faved.value = false
  try {
    village.value = await fetchVillage(id)
    if (!village.value) { error.value = '未找到该村庄'; return }
    viewCount.value = village.value.stats?.views || 0
    favCount.value = village.value.stats?.favorites || 0
    // 浏览量 +1（后端持久化）；成功则用返回值刷新展示
    const v = await recordView(id)
    if (typeof v === 'number') viewCount.value = v
    await nextTick()
    renderLocMap()
    loadAllVillagesForRec()
    loadPublishedForVillage(id)
  } catch (e) {
    error.value = e.message || '加载失败'
  } finally {
    loading.value = false
  }
}

onMounted(() => loadVillage(route.params.id))
watch(() => route.params.id, (id) => loadVillage(id))

const toastRef = ref(null)
const soon = () => toastRef.value?.show('功能即将上线')

/* ---- 一键导航 ---- */
function navigateToVillage() {
  const c = coord.value
  if (!c) return
  const name = encodeURIComponent(village.value?.name || '')
  const lng = c[0]
  const lat = c[1]
  // 移动端优先唤起高德地图 App
  if (/Mobi|Android/i.test(navigator.userAgent)) {
    const start = Date.now()
    window.location.href = `amapuri://route/plan/?dlat=${lat}&dlng=${lng}&dname=${name}&t=0`
    // 2s 超时降级到 Web 版
    setTimeout(() => {
      if (Date.now() - start < 2500) return
      window.open(`https://uri.amap.com/marker?position=${lng},${lat}&name=${name}`, '_blank')
    }, 2000)
  } else {
    window.open(`https://uri.amap.com/marker?position=${lng},${lat}&name=${name}`, '_blank')
  }
}

/* ---- 导览图下载 ---- */
function downloadGuideMap() {
  if (!locMap) {
    toastRef.value?.show('地图尚未加载，请稍后重试')
    return
  }
  try {
    const dataUrl = locMap.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#fff' })
    const link = document.createElement('a')
    link.download = `${village.value?.name || '乡村'}-导览图.png`
    link.href = dataUrl
    link.click()
  } catch {
    toastRef.value?.show('导览图生成失败，请重试')
  }
}

/* ---- 分享本页：优先系统分享，降级复制链接 ---- */
async function sharePage() {
  const url = window.location.href
  const title = village.value ? `${village.value.name} · 乡村百科` : '乡村百科'
  const text = village.value?.summary || ''
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url })
      return
    } catch {
      // 用户取消或失败 → 降级复制
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    toastRef.value?.show('链接已复制，去分享吧')
  } catch {
    toastRef.value?.show('复制失败，请手动复制地址栏链接')
  }
}

/* ---- 大图轮播 ---- */
// cover 是当前生效封面，必须优先于可能尚未同步的历史 gallery 数据。
const gallery = computed(() => {
  const items = Array.isArray(village.value?.gallery) ? village.value.gallery : []
  return [...new Set([village.value?.cover, ...items].filter(Boolean))]
})
const galleryIndex = ref(0)
let autoTimer = null
const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
function nextImg() { galleryIndex.value = (galleryIndex.value + 1) % gallery.value.length }
function prevImg() { galleryIndex.value = (galleryIndex.value - 1 + gallery.value.length) % gallery.value.length }
function startAuto() { if (reduceMotion || gallery.value.length < 2) return; stopAuto(); autoTimer = setInterval(nextImg, 5000) }
function stopAuto() { if (autoTimer) { clearInterval(autoTimer); autoTimer = null } }
const pauseAuto = stopAuto
const resumeAuto = startAuto
function onImgError(e) {
  const stage = e.target.parentElement
  if (stage) { stage.style.backgroundImage = 'none'; stage.classList.add('g-fallback') }
}

/* ---- 认证配色 ---- */
const certClass = computed(() => {
  const lvl = village.value?.certLevel
  return lvl === 'province' ? 'cert-province' : lvl === 'county' ? 'cert-county' : 'cert-township'
})

/* ---- 导览点位 + 多标注地图 ---- */
const guidePoints = computed(() => {
  if (!village.value) return []
  return scatterGuidePoints(village.value)
})

const activeGuideIdx = ref(-1)
const locMapEl = ref(null)
let locMap = null
const geoLoader = createGeoLoader()
const coord = computed(() => {
  const c = village.value?.coord
  return Array.isArray(c) && Number(c[0]) && Number(c[1]) ? [Number(c[0]), Number(c[1])] : null
})
const hasCoord = computed(() => !!coord.value)
const coordText = computed(() =>
  coord.value ? `${coord.value[1].toFixed(3)}°N, ${coord.value[0].toFixed(3)}°E` : '')

function focusGuidePoint(idx) {
  activeGuideIdx.value = idx
  const item = document.querySelector(`.gr-item:nth-child(${idx + 1})`)
  if (item) item.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

function highlightGuideMarker(idx) {
  if (!locMap) return
  if (idx < 0) {
    locMap.dispatchAction({ type: 'downplay', seriesIndex: 1 })
    return
  }
  locMap.dispatchAction({ type: 'highlight', seriesIndex: 1, dataIndex: idx })
}

async function renderLocMap() {
  if (!hasCoord.value || !locMapEl.value) return
  const gj = await geoLoader.load('100000')
  if (!gj || !locMapEl.value) return
  if (!locMap) {
    locMap = echarts.init(locMapEl.value)
    locMap.on('click', (params) => {
      if (params.seriesIndex === 1 && params.dataIndex != null) {
        activeGuideIdx.value = params.dataIndex
        focusGuidePoint(params.dataIndex)
      }
    })
  }
  echarts.registerMap('china-loc', gj)

  const pts = guidePoints.value
  const scatterData = pts.length
    ? pts.map((g) => ({ name: g.name, value: g.coord, note: g.note, idx: g.index }))
    : [{ name: village.value?.name, value: coord.value }]

  locMap.setOption({
    geo: {
      map: 'china-loc', roam: true, zoom: 6, center: coord.value,
      itemStyle: { areaColor: '#eef3e8', borderColor: '#cfe0be' },
      emphasis: { itemStyle: { areaColor: '#e0ecd4' }, label: { show: false } },
    },
    series: [
      // 村庄中心：大号波纹点
      {
        type: 'effectScatter', coordinateSystem: 'geo', zlevel: 2,
        rippleEffect: { scale: 3.5, brushType: 'stroke' },
        symbolSize: 16,
        itemStyle: { color: '#e07a5f', shadowBlur: 8, shadowColor: 'rgba(224,122,95,.5)' },
        data: [{ name: village.value?.name, value: coord.value }],
        label: { show: pts.length > 0, formatter: village.value?.name, position: 'top', color: '#4d6b3e', fontWeight: 700, fontSize: 12 },
      },
      // 导览点位：序号标记
      ...(pts.length ? [{
        type: 'scatter', coordinateSystem: 'geo', zlevel: 3,
        symbolSize: 20,
        itemStyle: { color: '#4d6b3e', borderColor: '#fff', borderWidth: 2, shadowBlur: 4, shadowColor: 'rgba(0,0,0,.15)' },
        data: scatterData,
        label: { show: true, formatter: (p) => String(p.data.idx), position: 'inside', color: '#fff', fontWeight: 700, fontSize: 10 },
        emphasis: { itemStyle: { color: '#e07a5f', borderColor: '#fff', borderWidth: 3 }, scale: 1.3 },
      }] : []),
    ],
    tooltip: {
      trigger: 'item',
      formatter: (p) => {
        if (p.seriesIndex === 0) return `📍 ${village.value?.name}`
        if (p.data.note) return `📍 ${p.name}<br/>${p.data.note}`
        return `📍 ${p.name}`
      },
    },
  })
}

/* ---- 路线式导览列表—地图联动 ---- */
// (focusGuidePoint, highlightGuideMarker 定义在上方 renderLocMap 块中)


/* ---- 社交平台 ---- */
// 数据只存布尔（该村是否入驻某平台），无具体主页 URL。
// 因此点击"已入驻"平台 → 打开该平台对村名的搜索页（新标签），是仅凭布尔位能提供的最实用跳转。
const SOCIAL_META = [
  { key: 'wechat', icon: '💬', label: '微信视频号', search: null },
  { key: 'douyin', icon: '🎵', label: '抖音', search: (q) => `https://www.douyin.com/search/${encodeURIComponent(q)}` },
  { key: 'kuaishou', icon: '⚡', label: '快手', search: (q) => `https://www.kuaishou.com/search/video?searchKey=${encodeURIComponent(q)}` },
  { key: 'xiaohongshu', icon: '📕', label: '小红书', search: (q) => `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(q)}` },
  { key: 'bilibili', icon: '📺', label: 'B站', search: (q) => `https://search.bilibili.com/all?keyword=${encodeURIComponent(q)}` },
  { key: 'gzh', icon: '📰', label: '微信公众号', search: null },
]
const socialList = computed(() => SOCIAL_META.map((s) => ({ ...s, on: !!(village.value?.socials && village.value.socials[s.key]) })))

function openSocial(s) {
  if (!s.on) return
  // 站内无 URL 的平台（微信生态无法直接深链）→ 提示
  if (!s.search) {
    toastRef.value?.show(`该村已入驻${s.label}，可在${s.label}内搜索“${village.value?.name}”`)
    return
  }
  window.open(s.search(village.value?.name || ''), '_blank', 'noopener')
}

/* ---- 页内导航 TOC ---- */
const TOC_PRESET = [
  { slug: 'toc-facts', label: '速览信息', icon: '🏔️' },
  { slug: 'toc-sections', label: '深入了解', icon: '📖' },
  { slug: 'toc-timeline', label: '历史沿革', icon: '📜' },
  { slug: 'toc-tags', label: '特色标签', icon: '🏷️' },
  { slug: 'toc-specialties', label: '特产美食', icon: '🍜' },
  { slug: 'toc-festivals', label: '民俗节庆', icon: '🎪' },
  { slug: 'toc-guide', label: '导览点位', icon: '🗺️' },
  { slug: 'toc-people', label: '乡村人物', icon: '👤' },
  { slug: 'toc-results', label: '实践成果', icon: '🎓' },
  { slug: 'toc-recommend', label: '探索更多', icon: '🧭' },
]

// 根据数据是否存在动态决定哪些 TOC 项可见
const CONDITIONAL_SLUGS = {
  'toc-facts': () => !!(village.value?.facts && Object.keys(village.value.facts).length),
  'toc-sections': () => hasSections.value,
  'toc-timeline': () => !!(village.value?.timeline && village.value.timeline.length),
  'toc-tags': () => true,
  'toc-specialties': () => !!(village.value?.specialties && village.value.specialties.length),
  'toc-festivals': () => !!(village.value?.festivals && village.value.festivals.length),
  'toc-guide': () => true,
  'toc-people': () => true,
  'toc-results': () => true, // 恒显示：有成果列成果，无成果显发起实践入口
  'toc-recommend': () => recommendTotal.value > 0,
}

const tocItems = computed(() => TOC_PRESET.filter((item) => {
  const fn = CONDITIONAL_SLUGS[item.slug]
  return fn ? fn() : true
}))

/* ---- Sections 叙事增强 ---- */
const FOLD_LIMIT = 150
const expandedSections = reactive(new Set())

function toggleSection(title) {
  if (expandedSections.has(title)) {
    expandedSections.delete(title)
  } else {
    expandedSections.add(title)
  }
}

// 从 facts 提取 KPI 磁贴数据：{ value, unit, label }
const FACTS_KPI_MAP = [
  { key: 'elevation', label: '海拔', parse: (v) => parseNumUnit(v, '米') },
  { key: 'founded', label: '建村年代', parse: (v) => parseNumUnit(v, '') },
  { key: 'scale', label: '村落规模', parse: (v) => parseNumUnit(v, '户') },
  { key: 'bestSeason', label: '最佳季节', parse: (v) => ({ value: '', unit: '', label: v }) },
]

function parseNumUnit(raw, defaultUnit) {
  if (!raw) return null
  const m = raw.match(/([\d.,]+)\s*(\S*)/)
  if (m) return { value: m[1], unit: m[2] || defaultUnit }
  return null
}

// sections 是对象 {标题: 正文}。空对象 {} 也是 truthy，不能直接用 v-if="village.sections"
// 判断，否则未富化的村庄会进入 sections 分支但渲染不出任何内容，且吞掉 intro 兜底。
const hasSections = computed(() => {
  const s = village.value?.sections
  return !!s && typeof s === 'object' && Object.keys(s).length > 0
})

const sectionKpis = computed(() => {
  const facts = village.value?.facts
  if (!facts) return []
  return FACTS_KPI_MAP
    .map(({ key, label, parse }) => {
      const parsed = parse(facts[key])
      if (!parsed) return null
      // bestSeason 是全文本
      if (key === 'bestSeason') return { value: facts[key].slice(0, 6), unit: '', label }
      return { value: parsed.value, unit: parsed.unit, label }
    })
    .filter(Boolean)
    .slice(0, 4)
})

// 渲染 section 文本：首字下沉 + 引用块检测
function renderSectionText(text) {
  if (!text) return ''
  let html = text
  // 引用块：检测「」或 "" 包裹的句子
  html = html.replace(/[「「]([^」」]+)[」」]/g, '<mark class="sec-quote">$1</mark>')
  html = html.replace(/""([^"]+)""/g, '<mark class="sec-quote">$1</mark>')
  return html
}

/* ---- 乡村人物 ---- */
const people = computed(() => village.value?.people || [])
const expandedPeople = reactive(new Set())

function togglePerson(i) {
  if (expandedPeople.has(i)) expandedPeople.delete(i)
  else expandedPeople.add(i)
}

// 从 sections/timeline 文本中检测是否提及人物
const PEOPLE_KEYWORDS = ['传承人', '匠人', '书记', '创始人', '氏', '族长', '村长', '返乡', '乡贤', '非遗']

const peopleHint = computed(() => {
  const v = village.value
  if (!v) return ''
  const pool = [
    ...Object.values(v.sections || {}),
    ...(v.timeline || []).map((t) => t.description || ''),
  ].join('')
  const hits = PEOPLE_KEYWORDS.filter((k) => pool.includes(k))
  if (hits.length) return `💡 文本中提及「${hits.slice(0, 3).join('」「')}」等相关人物，可优先搜索核实。`
  return ''
})

/* ---- 该村实践成果 ---- */
// 拉该村真实已发布成果（按 villageId）。失败/空则回落静态示例数据。
async function loadPublishedForVillage(id) {
  publishedForVillage.value = []
  try {
    const rows = await apiListPublished({ villageId: id, limit: 6 })
    publishedForVillage.value = rows.map((d) => ({
      id: 'pub-' + d.id,
      _real: true,
      _dossierId: d.id,
      title: d.title || '未命名成果',
      school: d.topic || '实践成果',
      cover: d.cover || '',
    }))
  } catch {
    publishedForVillage.value = []
  }
}

const relatedResults = computed(() => {
  // 优先展示真实已发布成果；没有真实成果时回落到静态示例（按村名匹配）。
  if (publishedForVillage.value.length) return publishedForVillage.value.slice(0, 3)
  if (!village.value) return []
  return (practiceData.results || []).filter((r) => r.village === village.value.name).slice(0, 3)
})

// 真实成果 → 跳该成果详情页（未生成时详情页自会给占位）；示例态 → 去公开长廊。
function goPractice(r) {
  if (r && r._real && r._dossierId) window.location.hash = `#/practice/result/${encodeURIComponent(r._dossierId)}`
  else window.location.hash = '#/practice'
}

// 「在此发起实践」：把本村暂存到 sessionStorage，跳「我的实践」中枢。
// 建档页（NewPracticeView）挂载时读取并预填目标村，跨「选队→建档」多跳不丢。
const PREFILL_KEY = 'sx.practice.prefillVillage'
function goStartPractice() {
  const v = village.value
  if (v) {
    try {
      sessionStorage.setItem(PREFILL_KEY, JSON.stringify({ villageId: v.id, village: v.name, province: v.province || '' }))
    } catch { /* 隐私模式：忽略，降级为不预填 */ }
  }
  window.location.hash = '#/practice/mine'
}

/* ---- 民俗节庆时间轴 ---- */
const festivalData = computed(() => festivalTimeline(village.value?.festivals || []))

/* ---- 关联推荐 ---- */
const allVillages = ref([])

async function loadAllVillagesForRec() {
  try {
    allVillages.value = await fetchAllVillages()
  } catch {
    allVillages.value = []
  }
}

const recommendedNearby = computed(() => {
  if (!village.value || !allVillages.value.length) return []
  return nearbyVillages(village.value, allVillages.value, 4)
})

const recommendedSimilar = computed(() => {
  if (!village.value || !allVillages.value.length) return []
  const nearbyIds = new Set(recommendedNearby.value.map((r) => r.village.id))
  const similar = similarVillages(village.value, allVillages.value, 8)
  // 排除已出现在附近的
  return similar.filter((r) => !nearbyIds.has(r.village.id)).slice(0, 4)
})

const recommendTotal = computed(() => recommendedNearby.value.length + recommendedSimilar.value.length)

function formatDistance(km) {
  if (km == null) return ''
  return km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(1)}km`
}

/* ---- 生成海报 ---- */
const posterUrl = ref('')
const posterLoading = ref(false)
async function makePoster() {
  if (!village.value || posterLoading.value) return
  posterLoading.value = true
  try {
    const url = await generateVillagePoster(village.value)
    if (url) {
      posterUrl.value = url
    } else {
      toastRef.value?.show('海报生成失败（封面图跨域），已用简版重试')
    }
  } catch {
    toastRef.value?.show('海报生成失败，请重试')
  } finally {
    posterLoading.value = false
  }
}
function savePoster() {
  if (posterUrl.value) downloadDataUrl(posterUrl.value, `${village.value?.name || '乡村'}-海报.png`)
}
function closePoster() { posterUrl.value = '' }

/* ---- 点赞收藏 ---- */
// liked 为纯前端喜好开关（无独立后端字段，不持久化）；faved 对接后端 favorites 计数
const liked = ref(false)
const faved = ref(false)
let favPending = false

async function toggleFav() {
  if (favPending || !village.value) return
  favPending = true
  const next = !faved.value
  // 乐观更新
  faved.value = next
  favCount.value = Math.max(0, favCount.value + (next ? 1 : -1))
  const result = await toggleFavorite(village.value.id, next ? 1 : -1)
  if (typeof result === 'number') {
    favCount.value = result
  } else {
    // 失败回滚
    faved.value = !next
    favCount.value = Math.max(0, favCount.value + (next ? -1 : 1))
    toastRef.value?.show('操作失败，请重试')
  }
  favPending = false
}

const onResize = () => locMap && locMap.resize()
onMounted(() => { startAuto(); window.addEventListener('resize', onResize) })
onBeforeUnmount(() => {
  stopAuto()
  window.removeEventListener('resize', onResize)
  if (locMap) { locMap.dispose(); locMap = null }
})

// ── 封面投稿 ──
import { getToken } from '@/modules/practice/mine/api.js'
const showCoverSubmit = ref(false)
const coverFileObj = ref(null)
const coverPreview = ref('')
const coverSubmitting = ref(false)
const coverSubmitMsg = ref('')
const coverSubmitErr = ref(false)
const coverFileInput = ref(null)

function onCoverFilePicked(e) {
  const file = e.target.files?.[0]
  if (!file) return
  coverFileObj.value = file
  coverSubmitMsg.value = ''
  // 本地预览
  const reader = new FileReader()
  reader.onload = (ev) => { coverPreview.value = ev.target.result }
  reader.readAsDataURL(file)
}

async function doCoverSubmit() {
  if (!coverFileObj.value || coverSubmitting.value || !village.value) return
  coverSubmitting.value = true
  coverSubmitMsg.value = ''
  coverSubmitErr.value = false
  try {
    // 1. 上传图片到实践材料存储
    const form = new FormData()
    form.append('file', coverFileObj.value)
    const token = getToken()
    const headers = {}
    if (token) headers.Authorization = `Bearer ${token}`
    const upRes = await fetch('/api/practice/media/upload', { method: 'POST', headers, body: form })
    const upData = await upRes.json()
    if (upData.error) throw new Error(upData.error)

    // 2. 提交封面投稿
    const h2 = { 'Content-Type': 'application/json' }
    if (token) h2.Authorization = `Bearer ${token}`
    const res = await fetch('/api/covers/submit', {
      method: 'POST',
      headers: h2,
      body: JSON.stringify({ villageId: village.value.id, url: upData.url || upData.media?.url }),
    })
    const data = await res.json()
    if (data.error) throw new Error(data.error)

    coverSubmitMsg.value = '✅ 投稿已提交，等待管理员审核。'
    coverFileObj.value = null
    coverPreview.value = ''
    setTimeout(() => { showCoverSubmit.value = false; coverSubmitMsg.value = '' }, 2000)
  } catch (err) {
    coverSubmitErr.value = true
    coverSubmitMsg.value = '投稿失败: ' + (err.message || '未知错误')
  } finally {
    coverSubmitting.value = false
  }
}
</script>

<style scoped>
/* ===== 基础布局 ===== */
.vd { padding-bottom: 4rem; position: relative; }
.container { max-width: 1200px; margin: 0 auto; padding: 0 clamp(1.5rem, 4vw, 3rem); }
.back { display: inline-block; margin: 1.6rem 0 .4rem; color: var(--color-primary); font-size: .9rem; }
.back:hover { color: var(--color-primary-dark); }
.empty-page { text-align: center; padding: 4rem 1rem; color: var(--color-text-light); }

/* 骨架屏 */
.skeleton { width: 100%; }
.sk-banner { width: 100%; height: 260px; background: linear-gradient(90deg, #e8e8e8 25%, #f5f5f5 50%, #e8e8e8 75%); background-size: 200% 100%; animation: sk-shimmer 1.5s infinite; }
.sk-container { max-width: 1200px; margin: 1.5rem auto; padding: 0 clamp(1.5rem, 4vw, 3rem); display: flex; flex-direction: column; gap: .8rem; }
.sk-line { height: 16px; border-radius: 4px; background: linear-gradient(90deg, #e8e8e8 25%, #f5f5f5 50%, #e8e8e8 75%); background-size: 200% 100%; animation: sk-shimmer 1.5s infinite; }
.sk-title { height: 36px; width: 40%; }
.sk-sub { height: 14px; width: 60%; }
.sk-sub.short { width: 30%; }
.sk-text { height: 14px; width: 100%; }
.sk-text.short { width: 70%; }
.sk-row { display: flex; gap: .8rem; margin: .6rem 0; }
.sk-card { flex: 1; height: 100px; border-radius: var(--radius); background: linear-gradient(90deg, #e8e8e8 25%, #f5f5f5 50%, #e8e8e8 75%); background-size: 200% 100%; animation: sk-shimmer 1.5s infinite; }
@keyframes sk-shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }

/* ===== 通用 block ===== */
.block { margin-top: 2rem; padding-top: 1.8rem; border-top: 1px solid var(--color-border); }
.b-title {
  font-size: clamp(1.15rem, 2vw, 1.35rem); color: var(--color-primary-dark);
  font-family: var(--sx-serif); margin: 0 0 1.2rem;
  display: flex; align-items: center; gap: .65rem;
}
.b-title::before {
  content: ''; width: 4px; height: 1.2em;
  background: var(--color-primary); border-radius: 2px; flex-shrink: 0;
}
.section-alt {
  background: var(--gradient-section-odd); border-radius: var(--radius-lg);
  padding: 1.8rem 2rem; margin: 0 -0.5rem; border-top: none;
}
@media (max-width: 760px) {
  .section-alt { padding: 1.4rem 1.2rem; margin: 0; border-radius: var(--radius); }
}

/* ===== 模块1 全宽大图轮播 ===== */
.gallery {
  position: relative; overflow: hidden; margin-bottom: 2rem;
  width: 100vw; margin-left: 50%; transform: translateX(-50%);
}
.g-stage {
  width: 100%; aspect-ratio: 21 / 8;
  background-size: cover; background-position: center; background-color: var(--color-primary);
}
.g-stage.g-fallback { background: linear-gradient(135deg, var(--color-primary-dark), var(--color-primary)); }
.g-probe { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.g-arrow {
  position: absolute; top: 50%; transform: translateY(-50%); z-index: 2;
  width: 48px; height: 48px; border-radius: 50%; border: none; cursor: pointer;
  background: rgba(0,0,0,.35); color: #fff; font-size: 2rem; line-height: 1;
  transition: background var(--transition-fast);
}
.g-arrow.left { left: clamp(.8rem, 3vw, 2rem); }
.g-arrow.right { right: clamp(.8rem, 3vw, 2rem); }
.g-arrow:hover { background: rgba(0,0,0,.55); }
.g-dots { position: absolute; bottom: 1.2rem; left: 50%; transform: translateX(-50%); display: flex; gap: .5rem; z-index: 2; }
.g-dots .dot { width: 10px; height: 10px; border-radius: 50%; border: 2px solid rgba(255,255,255,.6); cursor: pointer; padding: 0; background: transparent; transition: all var(--transition-fast); }
.g-dots .dot.active { background: #fff; border-color: #fff; width: 28px; border-radius: 50px; }
.fade-enter-active, .fade-leave-active { transition: opacity var(--transition); }
.fade-enter-from, .fade-leave-to { opacity: 0; }
@media (max-width: 600px) { .g-stage { aspect-ratio: 16 / 9; } }

/* ===== 模块2 基本信息 ===== */
.head { margin-bottom: 1.2rem; }
.head h1 { font-size: clamp(34px, 5vw, 52px); font-weight: 700; color: var(--color-primary-dark); font-family: var(--sx-serif); }
.loc { margin: .5rem 0 .8rem; color: var(--color-text-secondary); font-size: 1rem; }
.honors { display: flex; flex-wrap: wrap; gap: .5rem; }
.honor-badge { padding: .3rem .9rem; border-radius: 50px; background: var(--color-accent); color: var(--color-primary-dark); font-size: .82rem; font-weight: 600; }
.info-bar { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; margin-top: 1rem; }
.cert { padding: .35rem .9rem; border-radius: 50px; font-size: .82rem; font-weight: 700; background: #e8f5e9; }
.cert-township { color: var(--color-primary); }
.cert-county { color: #4a8fbf; background: #e3f2fd; }
.cert-province { color: #b8860b; background: #fdf3d8; }
.stat-pill { padding: .35rem .8rem; border-radius: 50px; font-size: .8rem; font-weight: 600; color: var(--color-text-secondary); background: var(--sx-paper-deep); }
.manager { display: inline-flex; align-items: center; gap: .5rem; }
.m-avatar { width: 32px; height: 32px; border-radius: 50%; background: var(--color-secondary); color: #fff; display: inline-flex; align-items: center; justify-content: center; font-weight: 700; font-size: .9rem; }
.m-text { font-size: .85rem; color: var(--color-text-secondary); }
.socials { display: inline-flex; gap: .5rem; margin-left: auto; }
.social { width: 32px; height: 32px; border: none; padding: 0; border-radius: 50%; background: var(--color-accent); display: inline-flex; align-items: center; justify-content: center; font-size: 1rem; cursor: pointer; transition: opacity var(--transition-fast), transform var(--transition-fast); }
.social:not(.off):hover { transform: scale(1.12); }
.social.off { opacity: .35; cursor: not-allowed; filter: grayscale(1); }

/* ===== 速览信息卡 facts ===== */
.facts-strip {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: .8rem;
  margin: 1.6rem 0 0;
}
.fact-card {
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 1.2rem .8rem;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: .35rem;
  transition: transform var(--transition-fast), box-shadow var(--transition-fast);
}
.fact-card:hover { transform: translateY(-3px); box-shadow: var(--shadow-card); }
.fact-icon { font-size: 1.8rem; line-height: 1; }
.fact-label { font-size: .74rem; color: var(--color-text-light); font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
.fact-value { font-size: .84rem; color: var(--color-text-secondary); font-weight: 500; line-height: 1.4; }
@media (max-width: 700px) { .facts-strip { grid-template-columns: repeat(3, 1fr); } }
@media (max-width: 420px) { .facts-strip { grid-template-columns: repeat(2, 1fr); } }

/* ===== KPI 数字磁贴 ===== */
.kpi-strip {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: .8rem;
  margin-bottom: 1.4rem;
}
.kpi-card {
  background: linear-gradient(135deg, var(--color-accent-soft), var(--color-accent));
  border-radius: var(--radius);
  padding: 1rem .8rem .9rem;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: .2rem;
  transition: transform var(--transition-fast), box-shadow var(--transition-fast);
}
.kpi-card:hover { transform: translateY(-2px); box-shadow: var(--shadow-sm); }
.kpi-value {
  font-size: 1.8rem;
  font-weight: 700;
  color: var(--color-primary-dark);
  font-family: var(--sx-serif);
  line-height: 1.1;
}
.kpi-unit { font-size: .85rem; font-weight: 500; margin-left: .1rem; color: var(--color-primary); }
.kpi-label { font-size: .72rem; color: var(--color-text-light); font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
@media (max-width: 600px) { .kpi-strip { grid-template-columns: repeat(2, 1fr); } }

/* ===== 分段正文 sections（双列） ===== */
.sec-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 1.2rem;
}
.sec-part {
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 1.3rem 1.3rem 1.1rem;
  transition: box-shadow var(--transition-fast);
  display: flex;
  flex-direction: column;
}
.sec-part:hover { box-shadow: var(--shadow-sm); }
.sec-title {
  font-size: .98rem; font-weight: 700; color: var(--color-primary-dark);
  font-family: var(--sx-serif); margin: 0 0 .5rem;
  padding-bottom: .4rem; border-bottom: 2px solid var(--color-accent);
}
.sec-body {
  position: relative;
  overflow: hidden;
  transition: max-height .4s ease;
}
.sec-body.folded { max-height: 140px; }
.sec-body.expandable:not(.folded) { max-height: none; }
.sec-fade {
  position: absolute;
  bottom: 0; left: 0; right: 0;
  height: 50px;
  background: linear-gradient(transparent, var(--color-card));
  pointer-events: none;
}
.sec-text {
  font-size: .9rem; line-height: 1.9; color: var(--color-text-secondary); text-indent: 2em;
}
.sec-text :deep(.sec-quote) {
  background: linear-gradient(90deg, var(--color-highlight-soft), transparent);
  padding: .15rem .4rem;
  border-radius: 3px;
  font-weight: 600;
  color: var(--color-highlight);
}
.sec-expand-btn {
  align-self: center;
  margin-top: .5rem;
  padding: .3rem 1rem;
  border: 1px solid var(--color-border);
  border-radius: 50px;
  background: var(--color-card);
  color: var(--color-primary);
  font-size: .78rem;
  cursor: pointer;
  transition: all var(--transition-fast);
}
.sec-expand-btn:hover { border-color: var(--color-primary); background: var(--color-accent); }
@media (max-width: 640px) { .sec-grid { grid-template-columns: 1fr; } }

/* ===== 「了解」区视觉分组条 ===== */
.explore-divider {
  max-width: 1200px;
  margin: 2.5rem auto 0;
  padding: 0 clamp(1.5rem, 4vw, 3rem);
  text-align: center;
  position: relative;
}
.explore-divider::before {
  content: '';
  position: absolute; left: clamp(1.5rem, 4vw, 3rem); right: clamp(1.5rem, 4vw, 3rem); top: 50%;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--color-primary), transparent);
}
.explore-divider-text {
  position: relative;
  display: inline-block;
  padding: .3rem 1.4rem;
  background: var(--color-page);
  font-size: .82rem;
  font-weight: 700;
  color: var(--color-primary);
  letter-spacing: .08em;
  text-transform: uppercase;
}

.intro { font-size: .98rem; line-height: 2; color: var(--color-text-secondary); text-indent: 2em; }

/* ===== 历史时间线 timeline ===== */
.timeline { position: relative; padding-left: 2.2rem; }
.timeline::before {
  content: ''; position: absolute; left: .7rem; top: 0; bottom: 0;
  width: 2px; background: linear-gradient(180deg, var(--color-primary), var(--color-secondary-soft)); border-radius: 1px;
}
.tl-node { position: relative; padding-bottom: 1.6rem; }
.tl-node:last-child { padding-bottom: 0; }
.tl-dot {
  position: absolute; left: calc(-2.2rem + .14rem); top: .5rem;
  width: 15px; height: 15px; border-radius: 50%;
  background: var(--color-card); border: 3px solid var(--color-primary); z-index: 1;
}
.tl-first .tl-dot {
  background: var(--color-highlight); border-color: var(--color-highlight);
  box-shadow: 0 0 0 5px var(--color-highlight-soft);
}
.tl-card {
  background: var(--color-card); border: 1px solid var(--color-border);
  border-radius: var(--radius-sm); padding: 1rem 1.1rem;
  transition: box-shadow var(--transition-fast);
}
.tl-card:hover { box-shadow: var(--shadow-sm); }
.tl-year {
  display: inline-block; font-size: .76rem; font-weight: 700;
  padding: .15rem .65rem; border-radius: 50px;
  background: var(--color-accent-soft); color: var(--color-primary-dark); margin-bottom: .4rem;
}
.tl-title { font-size: .96rem; font-weight: 700; color: var(--color-text); margin: 0 0 .3rem; font-family: var(--sx-serif); }
.tl-desc { font-size: .86rem; color: var(--color-text-secondary); line-height: 1.65; margin: 0; }

/* ===== 特产美食 specialties ===== */
.sp-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 1rem;
}
.sp-card {
  display: flex; flex-direction: column; align-items: center; text-align: center; gap: .6rem;
  padding: 1.4rem 1rem; border-radius: var(--radius);
  background: var(--color-card); border: 1px solid var(--color-border);
  transition: transform var(--transition-fast), box-shadow var(--transition-fast);
}
.sp-card:hover { transform: translateY(-3px); box-shadow: var(--shadow-card); }
.sp-icon-wrap {
  width: 56px; height: 56px; border-radius: 50%;
  background: linear-gradient(135deg, var(--color-accent), var(--color-accent-soft));
  display: flex; align-items: center; justify-content: center;
}
.sp-icon { font-size: 1.7rem; line-height: 1; }
.sp-body { min-width: 0; }
.sp-name { font-size: .92rem; font-weight: 700; color: var(--color-primary-dark); margin: 0 0 .15rem; font-family: var(--sx-serif); }
.sp-tag {
  display: inline-block; font-size: .68rem; font-weight: 600;
  padding: .1rem .5rem; border-radius: 50px;
  background: var(--color-highlight-soft); color: var(--color-highlight);
  margin-bottom: .3rem;
}
.sp-desc { font-size: .8rem; color: var(--color-text-secondary); line-height: 1.5; margin: 0; }

/* ===== 民俗节庆 festivals ===== */
.fe-countdown {
  text-align: center;
  font-size: .88rem; color: var(--color-text-secondary);
  background: linear-gradient(90deg, var(--color-highlight-soft), var(--color-accent));
  padding: .6rem 1rem; border-radius: var(--radius-sm);
  margin-bottom: 1.2rem;
}
.fe-countdown strong { color: var(--color-highlight); }
.fe-timeline {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  position: relative;
}
.fe-timeline::before {
  content: '';
  position: absolute; top: 8px; left: 0; right: 0;
  height: 2px;
  background: linear-gradient(90deg, var(--color-primary), var(--color-secondary-soft));
  border-radius: 1px;
}
.fe-tl-card {
  flex: 1 1 200px;
  min-width: 180px;
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  padding: 1.2rem .9rem .9rem;
  position: relative;
  transition: transform var(--transition-fast), box-shadow var(--transition-fast);
  display: flex; flex-direction: column; align-items: center; text-align: center; gap: .3rem;
}
.fe-tl-card:hover { transform: translateY(-2px); box-shadow: var(--shadow-card); }
.fe-tl-dot {
  position: absolute; top: 0; left: 50%; transform: translate(-50%, -50%);
  width: 14px; height: 14px; border-radius: 50%;
  background: var(--color-primary); border: 3px solid #fff;
  box-shadow: 0 0 0 3px var(--color-accent); z-index: 1;
}
.fe-time {
  display: inline-block;
  font-size: .72rem; font-weight: 700;
  padding: .15rem .55rem; border-radius: 50px;
  background: var(--color-highlight-soft); color: var(--color-highlight);
}
.fe-name { font-size: .94rem; font-weight: 700; color: var(--color-text); margin: 0; font-family: var(--sx-serif); }
.fe-desc { font-size: .82rem; color: var(--color-text-secondary); line-height: 1.55; margin: 0; }

/* ===== 特色标签（3列卡片式） ===== */
.tag-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: .8rem;
}
.tag-card {
  background: var(--color-card); border: 1px solid var(--color-border);
  border-radius: var(--radius-sm); padding: .9rem 1rem;
}
.cat-name { display: block; font-size: .82rem; font-weight: 700; color: var(--color-primary); margin-bottom: .5rem; }
.cat-tags { display: flex; flex-wrap: wrap; gap: .35rem; }
.mini-tag { padding: .2rem .7rem; border-radius: 50px; background: var(--sx-paper-deep); color: var(--color-text-secondary); font-size: .78rem; transition: background var(--transition-fast); }
.mini-tag:hover { background: var(--color-accent); color: var(--color-primary-dark); }
@media (max-width: 760px) { .tag-grid { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 480px) { .tag-grid { grid-template-columns: 1fr; } }

/* ===== 导览点位 ===== */
.guide-layout { display: grid; grid-template-columns: 1fr 1fr; gap: 1.6rem; align-items: start; }
.loc-map-wrap { position: sticky; top: 88px; }
.loc-map { width: 100%; height: 320px; border-radius: var(--radius); overflow: hidden; background: var(--color-card); border: 1px solid var(--color-border); }
.loc-coord { margin: .6rem 0 0; font-size: .8rem; color: var(--color-text-light); text-align: center; }
@media (max-width: 760px) {
  .guide-layout { grid-template-columns: 1fr; }
  .loc-map-wrap { position: static; }
  .loc-map { height: 240px; }
}

/* 路线式导览列表 */
.guide-route {
  list-style: none; padding: 0; margin: 0;
  display: flex; flex-direction: column;
  position: relative;
}
.guide-route::before {
  content: '';
  position: absolute;
  left: 14px; top: 18px; bottom: 18px;
  width: 2px;
  background: linear-gradient(180deg, var(--color-primary), var(--color-secondary-soft));
  border-radius: 1px;
}
.gr-item {
  display: flex; gap: 1rem; align-items: flex-start;
  padding: .7rem .8rem; border-radius: var(--radius-sm); cursor: pointer;
  transition: background var(--transition-fast);
  position: relative; z-index: 1;
}
.gr-item:hover { background: var(--color-accent); }
.gr-item.active { background: var(--color-accent); }
.gr-dot {
  flex-shrink: 0; width: 28px; height: 28px; border-radius: 50%;
  background: var(--color-card); border: 3px solid var(--color-primary);
  color: var(--color-primary); display: flex; align-items: center; justify-content: center;
  font-size: .82rem; font-weight: 700; z-index: 1;
  transition: all var(--transition-fast);
}
.gr-item.active .gr-dot {
  background: var(--color-primary); color: #fff;
  box-shadow: 0 0 0 5px var(--color-accent);
}
.gr-body { min-width: 0; }
.gr-name { font-weight: 600; color: var(--color-text); font-size: .95rem; margin: 0 0 .2rem; }
.gr-note { font-size: .85rem; color: var(--color-text-light); margin: 0 0 .3rem; }
.gr-stay {
  display: inline-block; font-size: .72rem; font-weight: 600;
  padding: .12rem .55rem; border-radius: 50px;
  background: var(--color-accent-soft); color: var(--color-text-light);
}

/* ===== 乡村人物 ===== */
.people-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 1rem; }
.person-card { display: flex; flex-direction: column; gap: .7rem; padding: 1.1rem; background: var(--color-card); border: 1px solid var(--color-border); border-radius: var(--radius); transition: box-shadow var(--transition-fast); }
.person-card:hover { box-shadow: var(--shadow-sm); }
.p-head { display: flex; align-items: center; gap: .8rem; }
.p-avatar { flex-shrink: 0; width: 46px; height: 46px; border-radius: 50%; background: var(--color-primary); color: #fff; display: flex; align-items: center; justify-content: center; font-family: var(--sx-serif); font-size: 1.25rem; }
.p-story-wrap { position: relative; overflow: hidden; }
.p-story-wrap.folded { max-height: 100px; }
.p-story { font-size: .84rem; color: var(--color-text-secondary); line-height: 1.7; margin: 0; }
.p-quote {
  font-family: var(--sx-serif); font-size: .9rem; color: var(--color-primary-dark);
  font-style: italic; margin: 0; padding: .4rem .7rem;
  border-left: 3px solid var(--color-primary);
  background: var(--color-accent);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  line-height: 1.6;
}
.p-name { font-weight: 600; color: var(--color-text); }
.p-role { font-size: .82rem; color: var(--color-text-light); margin-top: .15rem; }
.people-empty { padding: 1.6rem; text-align: center; background: var(--color-card); border: 1px dashed var(--color-border); border-radius: var(--radius); }
.pe-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1rem; }
.pe-card {
  padding: 1.2rem 1rem; border-radius: var(--radius-sm);
  background: var(--color-page); border: 1px solid var(--color-border);
  text-align: center; display: flex; flex-direction: column; align-items: center; gap: .4rem;
}
.pe-card-icon { font-size: 1.8rem; }
.pe-card-title { font-weight: 700; color: var(--color-primary-dark); font-size: .9rem; margin: 0; }
.pe-card-desc { font-size: .8rem; color: var(--color-text-secondary); line-height: 1.6; margin: 0; }
.pe-hint { font-size: .82rem; color: var(--color-text-light); margin: .5rem 0 0; }
@media (max-width: 500px) { .pe-cards { grid-template-columns: 1fr; } }

/* ===== 实践成果 ===== */
.res-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
.res-head .b-title { margin: 0; }
.res-cta {
  flex-shrink: 0; border: 1px solid var(--color-primary); background: var(--color-primary); color: #fff;
  padding: .5rem 1.2rem; border-radius: 50px; font-size: .88rem; font-weight: 600; cursor: pointer;
  transition: all var(--transition);
}
.res-cta:hover { background: var(--color-primary-dark); border-color: var(--color-primary-dark); transform: translateY(-1px); }
.res-empty { padding: 2rem; text-align: center; color: var(--color-text-light); background: var(--color-card); border: 1px dashed var(--color-border); border-radius: var(--radius); font-size: .9rem; line-height: 1.7; }
.res-cover { position: relative; }
.res-real { position: absolute; left: .5rem; top: .5rem; padding: .1rem .55rem; border-radius: 50px; background: var(--color-primary); color: #fff; font-size: .7rem; font-weight: 600; }
.res-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 1rem; }
.res-card { background: var(--color-card); border: 1px solid var(--color-border); border-radius: var(--radius); overflow: hidden; cursor: pointer; box-shadow: var(--shadow-card); transition: transform var(--transition), box-shadow var(--transition); }
.res-card:hover { transform: translateY(-4px); box-shadow: var(--shadow-card-hover); }
.res-cover { aspect-ratio: 16/9; background-size: cover; background-position: center; background-color: var(--color-primary); }
.res-body { padding: .9rem 1rem; }
.res-title { font-size: .92rem; font-weight: 600; color: var(--color-text); line-height: 1.4; }
.res-school { font-size: .82rem; color: var(--color-primary); font-weight: 600; margin-top: .35rem; }

/* ===== 推荐村落 ===== */
.rec-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1rem;
}
.rec-card {
  position: relative;
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  overflow: hidden;
  cursor: pointer;
  transition: transform var(--transition), box-shadow var(--transition);
}
.rec-card:hover { transform: translateY(-3px); box-shadow: var(--shadow-card); }
.rec-chip {
  position: absolute; top: .5rem; left: .5rem; z-index: 1;
  padding: .18rem .6rem; border-radius: 50px;
  font-size: .68rem; font-weight: 700;
  color: #fff;
}
.rec-chip.nearby { background: var(--color-primary); }
.rec-chip.similar { background: var(--color-secondary); }
.rec-cover {
  aspect-ratio: 16/10;
  background-size: cover; background-position: center;
  background-color: var(--color-accent);
  display: flex; align-items: center; justify-content: center;
}
.rec-cover-fb {
  font-size: 2rem; font-weight: 700; color: var(--color-primary);
  font-family: var(--sx-serif);
}
.rec-body { padding: .7rem .9rem .85rem; }
.rec-name {
  font-size: .9rem; font-weight: 700; color: var(--color-text);
  font-family: var(--sx-serif); margin: 0 0 .25rem;
}
.rec-meta { font-size: .76rem; color: var(--color-text-light); margin: 0 0 .3rem; display: flex; gap: .3rem; flex-wrap: wrap; }
.rec-tag {
  padding: .1rem .45rem; border-radius: 50px;
  background: var(--color-accent); color: var(--color-primary-dark); font-size: .7rem; font-weight: 600;
}
.rec-summary {
  font-size: .78rem; color: var(--color-text-secondary); line-height: 1.5;
  margin: 0;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
@media (max-width: 900px) { .rec-grid { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 480px) { .rec-grid { grid-template-columns: 1fr; } }

/* ===== 工具条 ===== */
.actions { display: flex; flex-wrap: wrap; gap: .9rem; }
.act-btn { padding: .75rem 1.5rem; border: 1px solid var(--color-border); border-radius: 50px; background: var(--color-card); color: var(--color-text-secondary); font-size: .92rem; cursor: pointer; transition: all var(--transition); }
.act-btn:hover { border-color: var(--color-primary); color: var(--color-primary); background: #f8fdf6; }
.act-btn:disabled { opacity: .55; cursor: default; }

/* ===== 海报预览弹层 ===== */
.poster-mask { position: fixed; inset: 0; z-index: 200; display: flex; align-items: center; justify-content: center; padding: 1.5rem; background: rgba(0,0,0,.6); backdrop-filter: blur(3px); }
.poster-box { display: flex; flex-direction: column; align-items: center; gap: 1rem; max-height: 92vh; }
.poster-img { max-width: min(90vw, 380px); max-height: 74vh; border-radius: var(--radius); box-shadow: 0 20px 60px rgba(0,0,0,.4); }
.poster-actions { display: flex; gap: .8rem; }
.poster-btn { padding: .7rem 1.6rem; border: 1px solid rgba(255,255,255,.5); border-radius: 50px; background: rgba(255,255,255,.12); color: #fff; font-size: .92rem; cursor: pointer; transition: all var(--transition); }
.poster-btn:hover { background: rgba(255,255,255,.24); }
.poster-btn.primary { background: var(--color-primary); border-color: var(--color-primary); }
.poster-btn.primary:hover { background: var(--color-primary-dark); }
.poster-hint { font-size: .8rem; color: rgba(255,255,255,.8); margin: 0; }

/* ===== 浮动点赞收藏 ===== */
.float-actions { position: fixed; right: 1.6rem; bottom: 2.5rem; display: flex; flex-direction: column; gap: .8rem; z-index: 100; }
.fa-btn { display: flex; flex-direction: column; align-items: center; gap: .1rem; width: 60px; height: 60px; border-radius: 50%; border: 1px solid var(--color-border); background: var(--color-card); box-shadow: var(--shadow-card); cursor: pointer; font-size: 1.25rem; color: var(--color-text-secondary); transition: transform var(--transition); }
.fa-btn span { font-size: .64rem; }
.fa-btn:hover { transform: scale(1.08); }
.fa-btn.on { border-color: var(--color-highlight); color: var(--color-highlight); }
.fa-btn.on .fa-icon { animation: pulse-heart .3s ease; }
@keyframes pulse-heart { 0% { transform: scale(1); } 50% { transform: scale(1.35); } 100% { transform: scale(1); } }
@media (max-width: 640px) {
  .float-actions { right: .8rem; bottom: 1.2rem; gap: .5rem; }
  .fa-btn { width: 44px; height: 44px; font-size: 1.1rem; }
  .fa-btn span { display: none; }
}

/* ===== 封面投稿 ===== */
.cover-submit-btn {
  position: absolute; right: clamp(.8rem, 3vw, 2rem); top: 1.2rem; z-index: 3;
  padding: .5rem 1rem; border: none; border-radius: 50px;
  background: rgba(255,255,255,.88); color: var(--color-primary-dark);
  font-size: .85rem; font-weight: 600; cursor: pointer;
  backdrop-filter: blur(8px); box-shadow: 0 2px 12px rgba(0,0,0,.12);
  transition: all .2s; font-family: inherit;
}
.cover-submit-btn:hover { background: #fff; transform: translateY(-2px); box-shadow: 0 4px 20px rgba(0,0,0,.18); }
:deep(.detail-ai-badge) { right: 6.5rem; }

.cover-modal-mask {
  position: fixed; inset: 0; z-index: 300;
  display: flex; align-items: center; justify-content: center;
  background: rgba(0,0,0,.5); backdrop-filter: blur(3px); padding: 1rem;
}
.cover-modal {
  background: var(--color-card); border-radius: 16px; padding: 1.8rem;
  max-width: 440px; width: 100%; box-shadow: 0 20px 60px rgba(0,0,0,.25);
}
.cover-modal h3 { margin: 0 0 .3rem; font-family: var(--sx-serif); color: var(--color-primary-dark); }
.cover-modal-desc { font-size: .85rem; color: var(--color-text-secondary); margin: 0 0 1rem; }
.cover-modal-file { font-size: .85rem; margin-bottom: .8rem; }
.cover-modal-preview { margin-bottom: .8rem; }
.cover-modal-preview img { width: 100%; max-height: 240px; object-fit: cover; border-radius: 10px; border: 1px solid var(--color-border); }
.cover-modal-actions { display: flex; gap: .6rem; justify-content: flex-end; }
.cover-modal-btn {
  padding: .55rem 1.3rem; border: none; border-radius: 8px; cursor: pointer;
  font-size: .88rem; font-weight: 500; font-family: inherit; transition: all .15s;
}
.cover-modal-btn.cancel { background: var(--color-bg); color: var(--color-text-secondary); }
.cover-modal-btn.cancel:hover { background: var(--color-border); }
.cover-modal-btn.submit { background: var(--color-primary); color: #fff; }
.cover-modal-btn.submit:hover:not(:disabled) { filter: brightness(.9); }
.cover-modal-btn.submit:disabled { opacity: .4; cursor: not-allowed; }
.cover-modal-msg { margin: .8rem 0 0; font-size: .84rem; color: #5a8a4f; }
.cover-modal-msg.err { color: #c44; }
</style>
