<template>
  <span class="ai-cover-badge" aria-label="该封面由 AI 生成">
    <span aria-hidden="true">✦</span> AI 生成
  </span>
</template>

<style scoped>
.ai-cover-badge {
  position: absolute;
  right: .65rem;
  bottom: .65rem;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  gap: .28rem;
  padding: .28rem .58rem;
  border: 1px solid rgba(255, 255, 255, .28);
  border-radius: 999px;
  background: rgba(24, 30, 27, .72);
  color: #fff;
  font-size: .68rem;
  font-weight: 600;
  line-height: 1;
  letter-spacing: .02em;
  box-shadow: 0 2px 8px rgba(0, 0, 0, .18);
  backdrop-filter: blur(6px);
  pointer-events: none;
}
</style>
