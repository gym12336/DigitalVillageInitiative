import VillageListView from './VillageListView.vue'
import VillageDetailView from './VillageDetailView.vue'
import HonorsView from './HonorsView.vue'
import EncyclopediaView from './EncyclopediaView.vue'

export default [
  { path: '/villages', name: 'village-list', component: VillageListView },
  // 两个横向页放在 :id 动态段之前，避免 honors/atlas 被当作村 id 捕获
  { path: '/villages/honors', name: 'village-honors', component: HonorsView },
  { path: '/villages/atlas', name: 'village-atlas', component: EncyclopediaView },
  { path: '/villages/:id', name: 'village-detail', component: VillageDetailView },
]
