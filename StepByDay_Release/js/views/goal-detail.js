import { appStore } from '../state.js';
import { Router } from '../router.js';
import { AIService } from '../services/ai.js';

export class GoalDetailView {
    constructor(container, goalId) {
        this.container = container;
        this.goalId = goalId;
        this.unsubscribe = null;
        this.isGenerating = false;
    }

    mount() {
        this.render(appStore.getState());
        this.unsubscribe = appStore.subscribe(state => this.render(state));
    }

    destroy() {
        if (this.unsubscribe) this.unsubscribe();
    }

    render(state) {
        const goal = state.goals.find(g => g.id === this.goalId);

        // Handle case where goal is not found (e.g. deleted or invalid ID)
        if (!goal) {
            this.container.innerHTML = '<div style="padding: 20px;">Goal not found</div>';
            return;
        }

        const today = new Date().toLocaleDateString('en-CA');
        const tasks = (state.tasks && state.tasks[this.goalId] && state.tasks[this.goalId][today]) || [];

        const hasPlan = tasks.length > 0;
        const completedCount = tasks.filter(t => t.completed).length;
        const totalCount = tasks.length;
        const progress = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);

        // Calculate Day Number
        const start = new Date(goal.createdAt);
        const now = new Date();
        const diffTime = Math.abs(now - start);
        const dayCurrent = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        this.container.innerHTML = `
            <main class="daily-screen">
                <header class="app-header animate-fade-up">
                    <button class="btn-text" id="btn-back">← Back</button>
                    <div class="logo" style="font-size: 18px;">${goal.title}</div>
                    <div style="width: 40px;"></div> <!-- Spacer -->
                </header>

                <div class="glass-card animate-fade-up" style="margin-bottom: 24px; text-align: center;">
                    <div class="goal-icon" style="margin: 0 auto 16px; width: 64px; height: 64px; font-size: 32px;">
                        ${goal.icon || '🎯'}
                    </div>
                     <h2 class="section-label" style="font-size: 14px; margin-bottom: 8px;">DAY ${dayCurrent} / ${goal.horizon}</h2>
                    <div style="font-size: 12px; color: var(--color-muted); text-transform: uppercase; letter-spacing: 1px;">
                        ${goal.intensity} Mode
                    </div>
                    
                    ${hasPlan ? `
                    <div class="progress-bar-container" style="margin-top: 20px; background: rgba(0,0,0,0.05); height: 6px; border-radius: 3px; overflow: hidden;">
                        <div style="width: ${progress}%; background: var(--color-accent); height: 100%; transition: width 0.5s ease;"></div>
                    </div>
                    ` : ''}
                </div>

                <div class="animate-fade-up" style="animation-delay: 0.1s;">
                    <h3 class="section-label">Today's Protocol</h3>
                    
                    ${!hasPlan ? this.renderEmptyState() : this.renderTasks(tasks)}
                </div>
            </main>
        `;

        this.setupListeners(goal, today, dayCurrent);
    }

    renderEmptyState() {
        if (this.isGenerating) {
            return `
                <div class="glass-card" style="text-align: center; padding: 40px 20px;">
                    <div class="spinner"></div> <!-- We need to add CSS for this -->
                    <p style="margin-top: 16px; color: var(--color-primary); font-weight: 500;">
                        Architecting your optimal path...
                    </p>
                </div>
            `;
        }

        return `
            <div class="glass-card" style="text-align: center; padding: 40px 20px;">
                <p style="margin-bottom: 24px; color: var(--color-text-subtle);">
                    No mission set for today. Let the AI architect your next steps.
                </p>
                <button class="btn-primary" id="btn-generate">
                    Generate Daily Plan
                </button>
            </div>
        `;
    }

    renderTasks(tasks) {
        return `
            <div class="task-list">
                ${tasks.map(task => `
                    <div class="task-item ${task.completed ? 'completed' : ''}" data-id="${task.id}">
                        <div class="checkbox ${task.completed ? 'checked' : ''}">
                            ${task.completed ? '✓' : ''}
                        </div>
                        <div class="task-content">
                            <span class="task-text">${task.text}</span>
                            <span class="task-type">${task.type}</span>
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    }

    setupListeners(goal, today, dayCurrent) {
        // Back
        this.container.querySelector('#btn-back').addEventListener('click', () => {
            Router.navigate('daily');
        });

        // Generate
        const btnGenerate = this.container.querySelector('#btn-generate');
        if (btnGenerate) {
            btnGenerate.addEventListener('click', async () => {
                this.isGenerating = true;
                this.render(appStore.getState()); // Re-render to show loading

                try {
                    const plan = await AIService.generateDailyPlan(goal, dayCurrent);
                    appStore.setDailyTasks(goal.id, today, plan.tasks);
                } catch (e) {
                    console.error(e);
                    alert("Failed to generate plan");
                } finally {
                    this.isGenerating = false;
                    // Render handled by store subscription normally, 
                    // but if error occurred we might need to reset manually if state didn't change
                    // In success case, setDailyTasks triggers notify() which triggers render()
                }
            });
        }

        // Check Task
        this.container.querySelectorAll('.task-item').forEach(item => {
            item.addEventListener('click', () => {
                const taskId = item.dataset.id;
                appStore.toggleTask(goal.id, today, taskId);
            });
        });
    }
}
