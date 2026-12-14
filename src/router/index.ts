import { createRouter, createWebHashHistory } from 'vue-router'
import RequirementsListPage from '../pages/RequirementsListPage.vue'
import RequirementFormPage from '../pages/RequirementFormPage.vue'
import RequirementDetailPage from '../pages/RequirementDetailPage.vue'
import ScorePage from '../pages/ScorePage.vue'
import ResultPage from '../pages/ResultPage.vue'
import TemplatesPage from '../pages/TemplatesPage.vue'
import TemplateFormPage from '../pages/TemplateFormPage.vue'
import NotFoundPage from '../pages/NotFoundPage.vue'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/requirements' },
    {
      path: '/requirements',
      name: 'requirements',
      component: RequirementsListPage,
      meta: { title: '采购需求' },
    },
    {
      path: '/requirements/new',
      name: 'requirement-new',
      component: RequirementFormPage,
      meta: { title: '新建采购需求' },
    },
    {
      path: '/requirements/:id',
      name: 'requirement-detail',
      component: RequirementDetailPage,
      meta: { title: '采购需求详情' },
    },
    {
      path: '/requirements/:id/edit',
      name: 'requirement-edit',
      component: RequirementFormPage,
      meta: { title: '编辑采购需求' },
    },
    {
      path: '/requirements/:id/score',
      name: 'requirement-score',
      component: ScorePage,
      meta: { title: '评分表' },
    },
    {
      path: '/requirements/:id/result',
      name: 'requirement-result',
      component: ResultPage,
      meta: { title: '评分结果' },
    },
    {
      path: '/templates',
      name: 'templates',
      component: TemplatesPage,
      meta: { title: '评分模板配置' },
    },
    {
      path: '/templates/new',
      name: 'template-new',
      component: TemplateFormPage,
      meta: { title: '新建评分模板' },
    },
    {
      path: '/templates/:id/edit',
      name: 'template-edit',
      component: TemplateFormPage,
      meta: { title: '编辑评分模板' },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: NotFoundPage,
      meta: { title: '页面不存在' },
    },
  ],
  scrollBehavior() {
    return { top: 0 }
  },
})

export default router
