<!-- src/modules/builder/GuidePage.vue -->
<template>
  <div class="guide-root">
    <!-- Top bar -->
    <header class="guide-topbar">
      <button class="guide-back-btn" @click="goBack">← 返回编辑台</button>
      <h1 class="guide-title">📖 可视化搭建器 — 使用指南</h1>
      <span class="guide-spacer"></span>
    </header>

    <!-- Content -->
    <div class="guide-content">
      <article ref="articleRef" class="guide-article" v-html="html" @click="onArticleClick"></article>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { marked } from 'marked'
import mdRaw from '@/../docs/builder-使用-guide.md?raw'

const router = useRouter()
const articleRef = ref(null)

const renderer = new marked.Renderer()
renderer.heading = function ({ text, depth }) {
  const id = text.replace(/<[^>]*>/g, '')  // 去除内嵌标签，保留纯文本作为 id
  return `<h${depth} id="${id}">${text}</h${depth}>\n`
}

marked.setOptions({ renderer })

const html = computed(() => marked(mdRaw))

function onArticleClick(e) {
  const anchor = e.target.closest('a[href^="#"]')
  if (!anchor) return
  e.preventDefault()
  const id = decodeURIComponent(anchor.getAttribute('href').slice(1))
  const el = document.getElementById(id)
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

function goBack() {
  if (window.opener) {
    window.close()
  } else {
    router.push('/builder')
  }
}
</script>

<style scoped>
/* ============ 沿用编辑台科技蓝变量 ============ */
.guide-root {
  --color-bg: #f2f6f8;
  --color-primary: #2c7da0;
  --color-primary-dark: #245a73;
  --color-primary-deep: #1a3f50;
  --color-card: rgba(255,255,255,0.92);
  --color-text: #1c2834;
  --color-text-secondary: #627586;
  --color-text-light: #687b8b;
  --color-border: rgba(44,125,160,0.12);
  --color-accent: rgba(44,125,160,0.10);

  min-height: 100vh;
  background:
    radial-gradient(circle at top left, rgba(88,164,176,0.22), transparent 30%),
    radial-gradient(circle at bottom right, rgba(236,184,101,0.22), transparent 34%),
    linear-gradient(145deg, #f2f6f8, #edf2f7, #f8fbfd);
}

/* ============ 顶部栏 ============ */
.guide-topbar {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: .75rem 1.5rem;
  background: var(--color-card);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border-bottom: 1px solid var(--color-border);
  position: sticky;
  top: 0;
  z-index: 10;
}
.guide-back-btn {
  padding: .4rem .9rem;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-card);
  cursor: pointer;
  font-size: .82rem;
  font-weight: 600;
  color: var(--color-text-secondary);
  transition: all .15s;
  white-space: nowrap;
}
.guide-back-btn:hover {
  border-color: var(--color-primary);
  color: var(--color-primary);
}
.guide-title {
  font-size: 1.15rem;
  font-weight: 700;
  color: var(--color-primary-dark);
  margin: 0;
}
.guide-spacer { flex: 1; }

/* ============ 内容区 ============ */
.guide-content {
  max-width: 860px;
  margin: 2rem auto 4rem;
  padding: 0 clamp(1rem, 4vw, 2rem);
}
.guide-article {
  background: var(--color-card);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid var(--color-border);
  border-radius: 24px;
  padding: 2.5rem clamp(1.5rem, 4vw, 3rem);
  box-shadow: 0 4px 24px rgba(36,90,115,0.08);
}

/* ============ Markdown 内容样式 ============ */
.guide-article :deep(h1) {
  font-size: 1.8rem;
  color: var(--color-primary-dark);
  margin: 0 0 .3rem;
  padding-bottom: .6rem;
  border-bottom: 2px solid var(--color-border);
}
.guide-article :deep(h2) {
  font-size: 1.35rem;
  color: var(--color-primary-dark);
  margin: 2.2rem 0 .8rem;
  padding-bottom: .35rem;
  border-bottom: 1px solid var(--color-border);
}
.guide-article :deep(h3) {
  font-size: 1.1rem;
  color: var(--color-primary);
  margin: 1.6rem 0 .5rem;
}
.guide-article :deep(h4) {
  font-size: 1rem;
  color: var(--color-text);
  margin: 1.2rem 0 .4rem;
}

.guide-article :deep(p) {
  line-height: 1.75;
  margin: .7rem 0;
  color: var(--color-text);
}

.guide-article :deep(ul), .guide-article :deep(ol) {
  padding-left: 1.5rem;
  line-height: 1.7;
  color: var(--color-text);
}
.guide-article :deep(li) { margin: .25rem 0; }

/* ============ 表格 ============ */
.guide-article :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 1rem 0 1.5rem;
  font-size: .9rem;
}
.guide-article :deep(thead) {
  background: var(--color-primary-dark);
  color: #fff;
}
.guide-article :deep(th) {
  padding: .55rem .8rem;
  text-align: left;
  font-weight: 600;
  font-size: .82rem;
  letter-spacing: .03em;
  text-transform: uppercase;
}
.guide-article :deep(td) {
  padding: .5rem .8rem;
  border-bottom: 1px solid var(--color-border);
  color: var(--color-text);
}
.guide-article :deep(tr:nth-child(even) td) {
  background: rgba(44,125,160,0.03);
}
.guide-article :deep(tr:hover td) {
  background: rgba(44,125,160,0.06);
}

/* ============ 代码块 ============ */
.guide-article :deep(code) {
  font-family: 'Consolas', 'Monaco', 'Courier New', monospace;
  font-size: .85rem;
  background: rgba(44,125,160,0.07);
  padding: .15em .4em;
  border-radius: 4px;
  color: var(--color-primary-deep);
}
.guide-article :deep(pre) {
  background: #1a2a35;
  padding: 1rem 1.2rem;
  border-radius: 10px;
  overflow-x: auto;
  margin: 1rem 0;
}
.guide-article :deep(pre code) {
  background: transparent;
  color: #e0e8f0;
  padding: 0;
  font-size: .82rem;
  line-height: 1.6;
}

/* ============ 分隔线 & 引用 ============ */
.guide-article :deep(hr) {
  border: none;
  border-top: 1px solid var(--color-border);
  margin: 2rem 0;
}
.guide-article :deep(blockquote) {
  border-left: 3px solid var(--color-primary);
  margin: 1rem 0;
  padding: .4rem 1rem;
  background: var(--color-accent);
  border-radius: 0 8px 8px 0;
  color: var(--color-text-secondary);
}

/* ============ 强调 ============ */
.guide-article :deep(strong) { color: var(--color-primary-dark); }
.guide-article :deep(a) {
  color: var(--color-primary);
  text-decoration: underline;
}
</style>
