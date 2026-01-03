import { appStore } from '../state.js';

export class RoadmapView {
    constructor(container) {
        this.container = container;
        this.unsubscribe = null;
    }

    mount() {
        this.render(appStore.getState());
        this.unsubscribe = appStore.subscribe(state => this.render(state));
    }

    destroy() {
        if (this.unsubscribe) this.unsubscribe();
    }

    render(state) {
        const activeGoal = state.goals.find(g => g.active);

        if (!activeGoal) {
            this.container.innerHTML = `
                <main class="daily-screen">
                    <header class="app-header animate-fade-up">
                        <div class="logo">Roadmap</div>
                    </header>
                    <div class="glass-card main-focus" style="text-align:center; padding: 48px; margin-top: 20px;">
                        <span style="font-size: 48px; display: block; margin-bottom: 16px;">🗺️</span>
                        <h2 class="focus-action" style="font-size: 20px;">Journey Not Started</h2>
                        <p class="focus-context">Create a goal in the Daily view to see your path.</p>
                    </div>
                </main>
            `;
            return;
        }

        const start = new Date(activeGoal.createdAt);
        const now = new Date();
        const diffTime = Math.abs(now - start);
        const dayCurrent = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        const dayTotal = activeGoal.horizon;
        const percent = Math.min((dayCurrent / dayTotal) * 100, 100).toFixed(1);

        this.container.innerHTML = `
            <main class="daily-screen">
                <header class="app-header animate-fade-up">
                    <div class="logo">Roadmap</div>
                    <div style="font-size: 13px; opacity: 0.7;">Day ${dayCurrent} of ${dayTotal}</div>
                </header>

                <div class="animate-fade-up">
                    <!-- Header Card -->
                    <div class="glass-card" style="margin-bottom: 32px; text-align: center; padding: 32px 20px;">
                         <div class="goal-icon" style="margin: 0 auto 16px; width: 56px; height: 56px; font-size: 28px;">
                            ${activeGoal.icon || '🎯'}
                        </div>
                        <h2 style="font-size: 18px; margin-bottom: 8px;">${activeGoal.title}</h2>
                        <div style="font-size: 12px; color: var(--color-accent); text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">
                            ${percent}% Completed
                        </div>
                        
                        <div class="progress-bar-container" style="margin-top: 20px; background: rgba(0,0,0,0.05); height: 8px; border-radius: 4px; overflow: hidden;">
                            <div style="width: ${percent}%; background: var(--color-accent); height: 100%; transition: width 1s ease;"></div>
                        </div>
                    </div>

                    <!-- Visual Timeline -->
                    <div class="timeline" style="padding: 0 10px;">
                        ${this.renderTimeline(dayCurrent, dayTotal)}
                    </div>
                </div>
            </main>
        `;
    }

    renderTimeline(current, total) {
        // Milestones
        const milestones = [
            { day: 1, label: 'The Beginning', icon: '🌱' },
            { day: 7, label: 'First Week', icon: '🔥' },
            { day: 21, label: 'Habit Formed', icon: '🧠' },
            { day: 30, label: 'Month One', icon: '🛡️' },
            { day: 66, label: 'Rewired', icon: '💎' },
            { day: 90, label: 'Lifestyle', icon: '👑' }
        ].filter(m => m.day <= total);

        // Ensure end marker exists
        if (!milestones.find(m => m.day === total)) {
            milestones.push({ day: total, label: 'Victory', icon: '🏆' });
        }

        return `
            <div class="roadmap-path">
                ${milestones.map((m, idx) => {
            const isReached = current >= m.day;
            const isNext = !isReached && (idx === 0 || current >= milestones[idx - 1].day);

            // Alternating sides for winding effect
            const side = idx % 2 === 0 ? 'left' : 'right';

            return `
                        <div class="path-node ${side} ${isReached ? 'reached' : ''} ${isNext ? 'next' : ''}">
                            <div class="node-content">
                                <span class="node-day">Day ${m.day}</span>
                                <span class="node-label">${m.label}</span>
                            </div>
                            <div class="node-marker">
                                <span class="node-icon">${m.icon}</span>
                            </div>
                        </div>
                        ${idx < milestones.length - 1 ? `<div class="path-connector ${side} ${isReached ? 'active' : ''}"></div>` : ''}
                    `;
        }).join('')}
            </div>
        `;
    }
}
