import { appStore } from '../state.js';
import { Router } from '../router.js';

export class GoalCreateView {
    constructor(container) {
        this.container = container;
        this.state = {
            icon: '🚀',
            horizon: 30,
            intensity: 'steady'
        };
    }

    mount() {
        this.container.innerHTML = `
            <header class="app-header">
                <div class="logo">New Goal</div>
                <button class="btn-text" id="btn-cancel">Cancel</button>
            </header>

            <div class="glass-card form-card" style="padding-bottom: 40px;">
                
                <!-- 1. Emoji Icon -->
                <div class="form-group">
                    <label class="section-label">Choose an Icon</label>
                    <div class="emoji-grid" id="emoji-grid">
                        ${this.renderEmojiBtn('🚀')}
                        ${this.renderEmojiBtn('💪')}
                        ${this.renderEmojiBtn('🧠')}
                        ${this.renderEmojiBtn('💰')}
                        ${this.renderEmojiBtn('❤️')}
                        ${this.renderEmojiBtn('🎨')}
                        ${this.renderEmojiBtn('📚')}
                        ${this.renderEmojiBtn('🏃')}
                        ${this.renderEmojiBtn('🧘')}
                        ${this.renderEmojiBtn('🌱')}
                    </div>
                </div>

                <!-- 2. Goal Title -->
                <div class="form-group">
                    <label class="section-label">What is your main objective?</label>
                    <input type="text" id="goal-title" placeholder="e.g. Run a Marathon" autofocus>
                </div>

                <!-- 3. Horizon -->
                <div class="form-group">
                    <label class="section-label">Time Horizon (Days)</label>
                    <div class="segment-control">
                        <button class="segment-btn active" data-value="30">30</button>
                        <button class="segment-btn" data-value="90">90</button>
                        <button class="segment-btn" data-value="180">180</button>
                        <button class="segment-btn" data-value="365">365</button>
                    </div>
                </div>

                <!-- 4. Intensity -->
                <div class="form-group">
                    <label class="section-label">Intensity Level</label>
                    <div class="intensity-options">
                        
                        <div class="intensity-card active" data-value="steady">
                            <div class="intensity-icon">🐢</div>
                            <div class="intensity-info">
                                <span class="intensity-title">Steady</span>
                                <span class="intensity-desc">Once every 2 days. Consistent progress.</span>
                            </div>
                        </div>

                        <div class="intensity-card" data-value="strong">
                            <div class="intensity-icon">🐅</div>
                            <div class="intensity-info">
                                <span class="intensity-title">Strong</span>
                                <span class="intensity-desc">Every single day. Serious commitment.</span>
                            </div>
                        </div>

                        <div class="intensity-card" data-value="extreme">
                            <div class="intensity-icon">🦅</div>
                            <div class="intensity-info">
                                <span class="intensity-title">Extreme</span>
                                <span class="intensity-desc">3x per day. Total immersion.</span>
                            </div>
                        </div>

                    </div>
                </div>

                <button class="btn-primary" id="btn-create">
                    <span class="btn-text">Architect Goal</span>
                </button>
            </div>
        `;

        this.setupListeners();
    }

    renderEmojiBtn(emoji) {
        const isActive = this.state.icon === emoji ? 'active' : '';
        return `<button class="emoji-btn ${isActive}" data-emoji="${emoji}">${emoji}</button>`;
    }

    setupListeners() {
        // Emoji Selection
        this.container.querySelectorAll('.emoji-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const target = e.currentTarget;
                this.state.icon = target.dataset.emoji;

                // UI Update
                this.container.querySelectorAll('.emoji-btn').forEach(b => b.classList.remove('active'));
                target.classList.add('active');
            });
        });

        // Horizon Selection
        const segments = this.container.querySelectorAll('.segment-btn');
        segments.forEach(btn => {
            btn.addEventListener('click', () => {
                segments.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.state.horizon = parseInt(btn.dataset.value);
            });
        });

        // Intensity Selection
        const cards = this.container.querySelectorAll('.intensity-card');
        cards.forEach(card => {
            card.addEventListener('click', () => {
                cards.forEach(c => c.classList.remove('active'));
                card.classList.add('active');
                this.state.intensity = card.dataset.value;
            });
        });

        // Cancel
        this.container.querySelector('#btn-cancel').addEventListener('click', () => {
            // Basic error handling/check if imported
            if (Router && Router.navigate) {
                Router.navigate('daily');
            } else {
                // Fallback if Router isn't directly available in scope (though it is imported)
                window.location.hash = 'daily';
            }
        });

        // Create
        this.container.querySelector('#btn-create').addEventListener('click', () => {
            const title = this.container.querySelector('#goal-title').value;
            if (!title) {
                // Shake animation or alert could go here
                this.container.querySelector('#goal-title').style.borderColor = 'red';
                return;
            }

            const newGoal = {
                id: Date.now().toString(),
                title: title,
                icon: this.state.icon,
                horizon: this.state.horizon,
                intensity: this.state.intensity,
                createdAt: new Date().toISOString(),
                active: true, // For now, all created are active
                // Future: add 'steps' or 'aiPlan' wrapper
            };

            appStore.addGoal(newGoal);
            Router.navigate('daily');
        });
    }
}
