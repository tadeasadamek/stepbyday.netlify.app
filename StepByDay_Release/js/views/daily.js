import { appStore } from '../state.js';
import { Router } from '../router.js';

export class DailyView {
    constructor(container) {
        this.container = container;
        this.unsubscribe = null;
    }

    mount() {
        this.render(appStore.getState());
        this.unsubscribe = appStore.subscribe(state => {
            this.render(state);
        });
    }

    destroy() {
        if (this.unsubscribe) this.unsubscribe();
    }

    render(state) {
        const goals = state.goals || [];
        const today = new Date().toLocaleDateString('en-CA');

        const dateDisplay = new Date().toLocaleDateString('en-US', {
            weekday: 'long', month: 'long', day: 'numeric'
        });

        let contentHtml = '';

        if (goals.length === 0) {
            contentHtml = `
                <section class="glass-card main-focus empty-state animate-fade-up">
                    <div class="focus-label">✨ NO ACTIVE GOAL</div>
                    <h1 class="focus-action">Start your journey</h1>
                    <p class="focus-context">Define a vision. We will architect the path one step at a time.</p>
                    <button class="btn-primary" id="btn-start-goal">👉 Create Goal</button>
                </section>
            `;
        } else {
            const goalsHtml = goals.map(goal => {
                const tasks = (state.tasks && state.tasks[goal.id] && state.tasks[goal.id][today]) || [];
                return this.renderGoalItem(goal, tasks);
            }).join('');

            contentHtml = `
                <div class="animate-fade-up">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
                        <h2 class="section-label" style="font-size: 16px; margin: 0;">Your Goals</h2>
                        <button class="btn-text" id="btn-add-more" style="font-size: 14px; padding: 0;">+ New</button>
                    </div>

                    <div class="goal-list">
                        ${goalsHtml}
                    </div>
                </div>

                <section class="glass-card stats-strip animate-fade-up" style="animation-delay: 0.1s; margin-top: 32px;">
                    <div class="stat-item">
                        <span class="label">Consistency</span>
                        <span class="value">🔥 ${appStore.getConsistency()}%</span>
                    </div>
                    <div class="stat-item">
                        <span class="label">Streak</span>
                        <span class="value">⚡ ${appStore.getStreak()}d</span>
                    </div>
                </section>
            `;
        }

        this.container.innerHTML = `
            <main class="daily-screen">
                <header class="app-header animate-fade-up">
                    <div class="logo">stepby.day</div>
                    <div style="flex:1"></div>
                    <button class="btn-text" id="btn-reflect" style="font-size: 13px;">Journal</button>
                </header>
                ${contentHtml}
            </main>
        `;

        this.bindEvents(goals.length === 0);
    }

    renderGoalItem(goal, tasks) {
        const intensityMap = {
            'steady': 'Steady (2 days)',
            'strong': 'Strong (Daily)',
            'extreme': 'Extreme (3x Daily)'
        };
        const intensityLabel = intensityMap[goal.intensity] || goal.intensity || 'Normal';

        let tasksHtml = '';
        if (tasks.length > 0) {
            tasksHtml = `
                <div class="mini-task-list" style="margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--glass-border);">
                    ${tasks.map(t => `
                        <div class="mini-task-item" data-goal-id="${goal.id}" data-task-id="${t.id}" style="display: flex; align-items: flex-start; gap: 10px; margin-bottom: 8px; cursor: pointer;">
                            <div class="checkbox ${t.completed ? 'checked' : ''}" style="width: 20px; height: 20px; font-size: 12px; margin-top: 1px;">
                                ${t.completed ? '✓' : ''}
                            </div>
                            <span style="font-size: 14px; line-height: 1.4; flex: 1; color: var(--color-primary); ${t.completed ? 'text-decoration: line-through; opacity: 0.6;' : ''}">
                                ${t.text}
                            </span>
                        </div>
                    `).join('')}
                </div>
            `;
        } else {
            tasksHtml = `
                <div style="margin-top: 12px; font-size: 12px; color: var(--color-muted); display: flex; align-items: center; gap: 6px;">
                    <span>✨</span> Ready for AI Plan
                </div>
            `;
        }

        return `
            <div class="goal-item" data-id="${goal.id}" style="display: block;">
                <div style="display: flex; align-items: flex-start; gap: 16px;">
                    <div class="goal-icon" style="font-size: 24px; background: var(--color-surface); width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; border-radius: 12px;">${goal.icon || '🎯'}</div>
                    <div class="goal-content" style="flex: 1;">
                        <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                            <div>
                                <div class="goal-title" style="font-size: 17px; margin-bottom: 4px;">${goal.title}</div>
                                <div class="goal-meta">
                                    <span class="goal-tag">${goal.horizon} Days</span>
                                    <span class="goal-tag" style="background: var(--color-surface); color: var(--color-accent);">${intensityLabel}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                ${tasksHtml}
            </div>
        `;
    }

    bindEvents(isEmpty) {
        if (isEmpty) {
            const btn = document.getElementById('btn-start-goal');
            if (btn) btn.addEventListener('click', () => Router.navigate('create'));
        } else {
            const btnAdd = document.getElementById('btn-add-more');
            if (btnAdd) btnAdd.addEventListener('click', () => Router.navigate('create'));

            this.container.querySelectorAll('.goal-item').forEach(item => {
                item.addEventListener('click', (e) => {
                    if (e.target.closest('.mini-task-item') || e.target.closest('.checkbox')) return;
                    const goalId = item.dataset.id;
                    Router.navigate(`goal-detail/${goalId}`);
                });
            });

            this.container.querySelectorAll('.mini-task-item').forEach(taskItem => {
                taskItem.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const goalId = taskItem.dataset.goalId;
                    const taskId = taskItem.dataset.taskId;
                    const today = new Date().toLocaleDateString('en-CA');
                    appStore.toggleTask(goalId, today, taskId);
                });
            });
        }

        const btnReflect = document.getElementById('btn-reflect');
        if (btnReflect) btnReflect.addEventListener('click', () => Router.navigate('reflection'));
    }
}
