import { createRouter, createWebHistory } from 'vue-router'
import BackupView from './components/BackupView.vue'
import DataManager from './components/DataManager.vue'
import SearchView from './components/SearchView.vue'
import { lastSearchQuery, searchScrollKey } from './navigationState'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: () => ({ name: 'search', query: lastSearchQuery.value ? { q: lastSearchQuery.value } : {} }) },
    { path: '/search', name: 'search', component: SearchView },
    { path: '/manage', name: 'manage', component: DataManager },
    { path: '/backup', name: 'backup', component: BackupView },
    { path: '/:pathMatch(.*)*', redirect: { name: 'search' } },
  ],
  scrollBehavior(to, _from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.name === 'search') {
      const query = typeof to.query.q === 'string' ? to.query.q : ''
      const stored = Number(sessionStorage.getItem(searchScrollKey(query)) || 0)
      return { left: 0, top: stored }
    }
    return { left: 0, top: 0 }
  },
})
