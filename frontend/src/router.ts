import { createRouter, createWebHistory } from 'vue-router'

const RouteOverview = () => import('./components/RouteOverview.vue')
const DataManager = () => import('./components/DataManager.vue')
const AccountingOverview = () => import('./components/AccountingOverview.vue')
const BackupView = () => import('./components/BackupView.vue')

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: { name: 'routes' } },
    { path: '/routes', name: 'routes', component: RouteOverview },
    { path: '/search', redirect: (to) => ({ name: 'routes', query: to.query }) },
    { path: '/manage', name: 'manage', component: DataManager },
    { path: '/accounting', name: 'accounting', component: AccountingOverview, props: { scope: 'overview' } },
    { path: '/accounting/expired', name: 'accounting-expired', component: AccountingOverview, props: { scope: 'expired' } },
    { path: '/backup', name: 'backup', component: BackupView },
    { path: '/:pathMatch(.*)*', redirect: { name: 'routes' } },
  ],
  scrollBehavior(to, _from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.name === 'routes') return { left: 0, top: Number(sessionStorage.getItem('dx-glxt:routes-scroll') || 0) }
    return { left: 0, top: 0 }
  },
})
