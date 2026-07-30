import PracticeView from './PracticeView.vue'
import TeamsView from './mine/TeamsView.vue'
import TeamWorkbench from './mine/TeamWorkbench.vue'
import NewPracticeView from './mine/NewPracticeView.vue'
import PracticeDetailView from './detail/PracticeDetailView.vue'
import PracticeDetailEditor from './detail/PracticeDetailEditor.vue'

export default [
  { path: '/practice', name: 'practice', component: PracticeView },
  // 实践详情页（公开，游客可访问）：按已发布档案渲染 detailPage
  { path: '/practice/result/:dossierId', name: 'practice-result', component: PracticeDetailView },
  // 我的实践：队伍中枢（列表）→ 某队工作台 → 该队建档
  { path: '/practice/mine', name: 'practice-mine', component: TeamsView },
  { path: '/practice/mine/team/:teamId', name: 'practice-mine-team', component: TeamWorkbench },
  { path: '/practice/mine/team/:teamId/new', name: 'practice-mine-new', component: NewPracticeView },
  // 详情页编辑器（队员）
  { path: '/practice/mine/team/:teamId/dossier/:dossierId/detail-edit', name: 'practice-detail-edit', component: PracticeDetailEditor },
]
