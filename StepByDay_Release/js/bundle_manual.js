
// 1. Storage
class Storage {
    static get(key, fallback = null) {
        const val = localStorage.getItem(key);
        return val ? JSON.parse(val) : fallback;
    }

    static set(key, value) {
        localStorage.setItem(key, JSON.stringify(value));
    }

    static load() {
        return this.get('stepbyday_state', {
            goals: [],
            history: {}, // { "YYYY-MM-DD": { completed: bool, ... } }
            tasks: {}, // { goalId: { "YYYY-MM-DD": [ {id, text, completed} ] } }
            obstacles: {}, // { goalId: [ {id, trigger, solution} ] }
            settings: {
                theme: 'nature', // 'nature' or 'dark'
                geminiKey: ''
            }
        });
    }

    static save(state) {
        this.set('stepbyday_state', state);
    }

    static clear() {
        localStorage.removeItem('stepbyday_state');
    }
}

// 2. State
class Store {
    constructor() {
        this.state = Storage.load();
        this.listeners = [];
    }

    getState() {
        return this.state;
    }

    setState(update) {
        const newState = typeof update === 'function'
            ? update(this.state)
            : update;

        this.state = {
            ...this.state,
            ...newState
        };

        Storage.save(this.state);
        this.notify();
    }

    subscribe(listener) {
        this.listeners.push(listener);
        return () => {
            this.listeners = this.listeners.filter(l => l !== listener);
        };
    }

    notify() {
        this.listeners.forEach(listener => listener(this.state));
    }

    // Actions
    addGoal(goal) {
        this.setState(prev => {
            const isActive = prev.goals.length === 0;
            return {
                goals: [...prev.goals, { ...goal, active: isActive }]
            };
        });
    }

    setActiveGoal(id) {
        this.setState(prev => ({
            goals: prev.goals.map(g => ({
                ...g,
                active: g.id === id
            }))
        }));
    }

    markDayComplete(date, data = {}) {
        this.setState(prev => ({
            history: {
                ...prev.history,
                [date]: {
                    completed: true,
                    timestamp: Date.now(),
                    ...data
                }
            }
        }));
    }

    unmarkDayComplete(date) {
        this.setState(prev => {
            const newHistory = { ...prev.history };
            delete newHistory[date];
            return { history: newHistory };
        });
    }

    setDailyTasks(goalId, date, tasks) {
        this.setState(prev => ({
            tasks: {
                ...prev.tasks,
                [goalId]: {
                    ...prev.tasks[goalId],
                    [date]: tasks
                }
            }
        }));
    }

    toggleTask(goalId, date, taskId) {
        this.setState(prev => {
            const goalTasks = prev.tasks[goalId] || {};
            const dayTasks = goalTasks[date] || [];

            const newDayTasks = dayTasks.map(t =>
                t.id === taskId ? { ...t, completed: !t.completed } : t
            );

            return {
                tasks: {
                    ...prev.tasks,
                    [goalId]: {
                        ...goalTasks,
                        [date]: newDayTasks
                    }
                }
            };
        });
    }

    addObstacle(goalId, trigger, solution) {
        this.setState(prev => {
            const currentObstacles = prev.obstacles || {};
            const goalObstacles = currentObstacles[goalId] || [];

            return {
                obstacles: {
                    ...currentObstacles,
                    [goalId]: [
                        ...goalObstacles,
                        { id: Date.now(), trigger, solution }
                    ]
                }
            };
        });
    }

    removeObstacle(goalId, obstacleId) {
        this.setState(prev => {
            const currentObstacles = prev.obstacles || {};
            const goalObstacles = currentObstacles[goalId] || [];

            return {
                obstacles: {
                    ...currentObstacles,
                    [goalId]: goalObstacles.filter(o => o.id !== obstacleId)
                }
            };
        });
    }

    getStreak() {
        const history = this.state.history;
        const dates = Object.keys(history).sort();
        if (dates.length === 0) return 0;

        let streak = 0;
        const today = new Date().toLocaleDateString('en-CA');
        const yesterdayDate = new Date();
        yesterdayDate.setDate(yesterdayDate.getDate() - 1);
        const yesterday = yesterdayDate.toLocaleDateString('en-CA');

        let currentCheck = history[today] ? today : yesterday;
        if (!history[currentCheck]) return 0;

        while (history[currentCheck]) {
            streak++;
            const d = new Date(currentCheck);
            d.setDate(d.getDate() - 1);
            currentCheck = d.toLocaleDateString('en-CA');
        }
        return streak;
    }

    getConsistency() {
        const history = this.state.history;
        const keys = Object.keys(history);
        if (keys.length === 0) return 0;

        const activeGoal = this.state.goals.find(g => g.active);
        if (!activeGoal) return 0;

        const start = new Date(activeGoal.createdAt);
        const now = new Date();
        const diffTime = Math.abs(now - start);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) || 1;

        const completedCount = keys.length;
        return Math.min(Math.round((completedCount / diffDays) * 100), 100);
    }
}
const appStore = new Store();

// 3. AI Service (Local Intelligence Engine)

class LocalIntelligence {
    static getPlan(goal, dayNumber, history) {
        const category = this.detectCategory(goal.title);
        const subject = this.detectSubject(goal.title);

        // 1. Adaptive Difficulty
        const lastRating = this.getLastRating(history);
        const adaptiveMult = this.getAdaptiveMultiplier(lastRating);

        // 2. Frequency Check (Steady = Rest if yesterday was active)
        if (goal.intensity === 'steady' && this.wasActiveYesterday(history)) {
            return this.generateRestDay(subject);
        }

        const intensityMult = this.getIntensityMultiplier(goal.intensity);
        const progressMult = this.getProgressMultiplier(dayNumber, goal.horizon);

        return this.generateTasks(category, subject, intensityMult * adaptiveMult, progressMult, dayNumber, goal.intensity);
    }

    static getLastRating(history) {
        const dates = Object.keys(history).sort();
        if (dates.length === 0) return 3; // Default
        const lastDate = dates[dates.length - 1];
        return history[lastDate].rating || 3;
    }

    static wasActiveYesterday(history) {
        const today = new Date();
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);
        const k = yesterday.toLocaleDateString('en-CA');
        return !!history[k];
    }

    static getAdaptiveMultiplier(rating) {
        // 1 (Hard) -> 0.8 (Recovery/Easier)
        // 5 (Easy) -> 1.2 (Push harder)
        if (rating <= 2) return 0.8;
        if (rating >= 4) return 1.2;
        return 1.0;
    }

    static detectCategory(title) {
        const t = title.toLowerCase();
        if (t.match(/run|jog|marathon|sprint|cardio|walk/)) return 'running';
        if (t.match(/gym|lift|weight|muscle|strength|workout|fitness/)) return 'strength';
        if (t.match(/read|book|study|learn|course|exam/)) return 'learning';
        if (t.match(/code|program|dev|build|project|app|web/)) return 'coding';
        if (t.match(/write|blog|journal|novel|script/)) return 'writing';
        if (t.match(/medit|mindful|breath|yoga|calm/)) return 'mindfulness';
        return 'general';
    }

    static detectSubject(title) {
        const acc = title.split(' ');
        const stopWords = ['learn', 'master', 'study', 'practice', 'build', 'create', 'write', 'run', 'do', 'go', 'to', 'a', 'an', 'the', 'expert', 'in', 'with', 'for', 'of', 'my'];
        const subjectWords = acc.filter(w => !stopWords.includes(w.toLowerCase()));
        return subjectWords.join(' ') || 'the goal';
    }

    static getIntensityMultiplier(intensity) {
        switch (intensity) {
            case 'steady': return 0.7;
            case 'extreme': return 1.5;
            case 'strong': default: return 1.0;
        }
    }

    static getProgressMultiplier(day, horizon) {
        return 1.0 + ((day / horizon) * 0.5);
    }

    static generateRestDay(subject) {
        return [
            { text: `Active Recovery: Light walk or stretch related to ${subject}`, type: 'action' },
            { text: `Reflection: Visualize your success with ${subject}`, type: 'reflection' },
            { text: `Rest & Restore: Ensure 8h sleep`, type: 'action' }
        ];
    }

    static generateTasks(category, subject, iMult, pMult, day, intensity) {
        const combinedMult = iMult * pMult;

        // Day 1 Kickoff
        if (day === 1) {
            return [
                { text: `Define your roadmap/curriculum for ${subject}`, type: 'action' },
                { text: `Set up your environment/gear for ${subject}`, type: 'action' },
                { text: `Complete the first 15 mins of basic ${subject} work`, type: 'action' }
            ];
        }

        const templates = {
            running: [
                { text: `Warm up: ${Math.round(5 * iMult)} mins dynamic stretching`, type: 'action' },
                { text: `Run: ${Math.max(1, (2 * combinedMult).toFixed(1))} km focus on ${subject}`, type: 'action' },
                { text: `Cool down: ${Math.round(5 * iMult)} mins walk & stretch`, type: 'action' }
            ],
            strength: [
                { text: `Warm up: ${Math.round(5 * iMult)} mins cardio`, type: 'action' },
                { text: `Workout: ${Math.round(20 * combinedMult)} mins focusing on ${subject}`, type: 'action' },
                { text: `Post-workout protein & stretch`, type: 'action' }
            ],
            learning: [
                { text: `Review ${subject} concepts from yesterday`, type: 'action' },
                { text: `Deep Study: ${Math.round(20 * combinedMult)} mins of ${subject} material`, type: 'action' },
                { text: `Summarize 3 new things about ${subject}`, type: 'reflection' }
            ],
            coding: [
                { text: `Plan: Define the next feature for ${subject}`, type: 'action' },
                { text: `Deep Work: ${Math.round(45 * combinedMult)} mins coding ${subject}`, type: 'action' },
                { text: `Commit code & update log`, type: 'action' }
            ],
            writing: [
                { text: `Brainstorm ideas for ${subject} (${Math.round(5 * iMult)} mins)`, type: 'action' },
                { text: `Write ${Math.round(300 * combinedMult)} words of ${subject}`, type: 'action' },
                { text: `Review flow and tone of ${subject}`, type: 'reflection' }
            ],
            mindfulness: [
                { text: `Prepare quiet space for ${subject}`, type: 'action' },
                { text: `Practice: ${Math.round(10 * combinedMult)} mins of ${subject}`, type: 'action' },
                { text: `Journal: Effect of ${subject} on mood`, type: 'reflection' }
            ],
            general: [
                { text: `Define absolute top priority for ${subject} today`, type: 'reflection' },
                { text: `Deep Work Session: ${Math.round(30 * combinedMult)} mins on ${subject}`, type: 'action' },
                { text: `Review progress on ${subject}`, type: 'reflection' }
            ]
        };

        let plan = templates[category] || templates['general'];

        // Extreme Mode: Add Evening Session (3x Volume logic - represented as extra session)
        if (intensity === 'extreme') {
            plan = [
                { text: '[Morning] ' + plan[0].text, type: plan[0].type },
                { text: '[Afternoon] ' + plan[1].text, type: plan[1].type },
                { text: '[Evening] ' + plan[1].text.replace('Run:', 'Review:').replace('Workout:', 'Mobility:') + ' (Extra Session)', type: 'action' },
                { text: '[Evening] ' + plan[2].text, type: plan[2].type }
            ];
        }

        return plan;
    }
}

class AIService {
    static async generateDailyPlan(goal, dayNumber) {
        const state = appStore.getState();
        const apiKey = state.settings && state.settings.geminiKey;

        // MVP: Default to Local Intelligence first if no key
        if (!apiKey) {
            console.log("Using Local Intelligence Engine...");
            await new Promise(resolve => setTimeout(resolve, 800));

            const tasks = LocalIntelligence.getPlan(goal, dayNumber, state.history);


            return {
                date: new Date().toLocaleDateString('en-CA'),
                tasks: tasks.map((t, idx) => ({
                    id: Date.now() + '-' + idx,
                    text: t.text,
                    type: t.type,
                    completed: false
                }))
            };
        }

        // If Key exists, try Cloud AI
        try {
            console.log("Calling Cloud AI with Enhanced Context...");
            const userName = state.userProfile ? state.userProfile.name : 'User';
            const category = goal.category ? goal.category : 'General';

            const prompt = `
                Role: You are an expert ${category} coach for ${userName}.
                Goal: "${goal.title}" (${category}).
                Context: Day ${dayNumber} of ${goal.horizon}. Intensity: ${goal.intensity}.
                User Profile: ${userName} is focusing on ${category}.
                Task: Generate 3 specific, actionable, high-impact steps for today.
                Constraint: Steps must be relevant to ${category} and fit the ${goal.intensity} intensity level.
                Output: JSON Array of objects { text: string, type: 'action'|'reflection' }
            `;

            const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${apiKey}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
            });

            const data = await response.json();
            if (!data.candidates) throw new Error("No response");

            const text = data.candidates[0].content.parts[0].text.replace(/```json/g, '').replace(/```/g, '').trim();
            const tasksData = JSON.parse(text);

            return {
                date: new Date().toLocaleDateString('en-CA'),
                tasks: tasksData.map((t, idx) => ({
                    id: Date.now() + '-' + idx,
                    text: t.text,
                    type: t.type || 'action',
                    completed: false
                }))
            };

        } catch (error) {
            console.warn("Cloud AI failed, falling back to Local Intelligence:", error);
            // Fallback to local
            const tasks = LocalIntelligence.getPlan(goal, dayNumber);
            return {
                date: new Date().toLocaleDateString('en-CA'),
                tasks: tasks.map((t, idx) => ({
                    id: Date.now() + '-' + idx,
                    text: t.text,
                    type: t.type,
                    completed: false
                }))
            };
        }
    }
}



// 4. Onboarding View
class OnboardingView {
    constructor(container) {
        this.container = container;
        this.step = 0;
        this.userName = '';
    }

    mount() {
        this.render();
    }

    render() {
        if (this.step === 0) {
            this.container.innerHTML = `
                <main class="daily-screen" style="display: flex; flex-direction: column; justify-content: center; height: 100vh; padding: 40px; text-align: center;">
                    <div class="logo animate-fade-up" style="font-size: 32px; margin-bottom: 24px;">stepby.day</div>
                    <div class="animate-fade-up" style="animation-delay: 0.2s;">
                        <h1 style="font-size: 24px; font-weight: 600; color: var(--color-primary); margin-bottom: 16px;">Architect Your Life</h1>
                        <p style="color: var(--color-text-subtle); line-height: 1.6; margin-bottom: 40px;">
                            Turn vague ambitions into precise daily actions. Powered by intelligent physics.
                        </p>
                        <button class="btn-primary" id="btn-start">Get Started</button>
                    </div>
                </main>
            `;
            this.container.querySelector('#btn-start').addEventListener('click', () => {
                this.step++;
                this.render();
            });
        } else if (this.step === 1) {
            this.container.innerHTML = `
                 <main class="daily-screen" style="display: flex; flex-direction: column; justify-content: center; height: 100vh; padding: 40px;">
                    <div class="glass-card animate-fade-up" style="padding: 40px;">
                        <h2 style="font-size: 20px; text-align: center; margin-bottom: 24px;">What should we call you?</h2>
                        <input type="text" id="input-name" placeholder="Your Name" style="width: 100%; border: none; background: rgba(0,0,0,0.05); padding: 16px; border-radius: 12px; font-size: 16px; text-align: center; margin-bottom: 24px;">
                        <button class="btn-primary" id="btn-next">Continue</button>
                    </div>
                </main>
            `;

            const input = this.container.querySelector('#input-name');
            input.focus();

            this.container.querySelector('#btn-next').addEventListener('click', () => {
                const name = input.value.trim();
                if (name) {
                    this.userName = name;
                    this.step++;
                    this.render();
                } else {
                    input.style.border = '1px solid red';
                }
            });
        } else if (this.step === 2) {
            this.container.innerHTML = `
                 <main class="daily-screen" style="display: flex; flex-direction: column; justify-content: center; height: 100vh; padding: 40px; text-align: center;">
                    <div class="animate-fade-up">
                        <div style="font-size: 48px; margin-bottom: 24px;">🧠</div>
                        <h2 style="font-size: 22px; margin-bottom: 16px;">The Philosophy</h2>
                        <div style="text-align: left; background: rgba(255,255,255,0.5); padding: 24px; border-radius: 16px; margin-bottom: 32px;">
                            <div style="margin-bottom: 16px;">
                                <strong>🐢 Steady</strong>: Consistency beats intensity.
                            </div>
                            <div style="margin-bottom: 16px;">
                                <strong>🦅 Extreme</strong>: 3x daily volume for rapid growth.
                            </div>
                            <div>
                                <strong>🌙 Reflection</strong>: Feedback loops adapt the plan to you.
                            </div>
                        </div>
                        <button class="btn-primary" id="btn-finish">Begin Journey</button>
                    </div>
                </main>
            `;

            this.container.querySelector('#btn-finish').addEventListener('click', () => {
                // Save Profile
                appStore.setState(prev => ({
                    userProfile: { name: this.userName, onboarded: true }
                }));
                Router.navigate('create');
            });
        }
    }
}

// 4. Router
class Router {

    constructor(routes) {
        this.routes = routes;
        this.currentView = null;
        this.container = document.getElementById('app-content');
        window.addEventListener('hashchange', () => this.handleRoute());
        this.handleRoute();
    }

    handleRoute() {
        const hash = window.location.hash || '#daily';
        const parts = hash.slice(1).split('/');
        const routeName = parts[0];
        const routeParam = parts[1];

        let ViewClass = this.routes[routeName];
        if (!ViewClass) {
            ViewClass = this.routes['daily'];
        }

        if (this.currentView) {
            if (this.currentView.destroy) this.currentView.destroy();
        }

        this.container.innerHTML = '';
        this.currentView = new ViewClass(this.container, routeParam);
        this.currentView.mount();

        this.updateNav(routeName);
    }

    updateNav(route) {
        document.querySelectorAll('.nav-item').forEach(btn => {
            if (btn.dataset.view === route) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        });
    }

    static navigate(route) {
        window.location.hash = route;
    }
}

// 5. Views
const filterIcons = {
    all: '∞',
    health: '❤️',
    wealth: '💰',
    wisdom: '🧠',
    relationship: '🤝',
    hobby: '🎨',
    other: '✨'
};

class DailyView {
    constructor(container) {
        this.container = container;
        this.unsubscribe = null;
        this.filter = 'all'; // State for category filter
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
            // Filtering Logic
            const filteredGoals = this.filter === 'all'
                ? goals
                : goals.filter(g => (g.category || 'other') === this.filter);

            const goalsHtml = filteredGoals.length > 0
                ? filteredGoals.map(goal => {
                    const tasks = (state.tasks && state.tasks[goal.id] && state.tasks[goal.id][today]) || [];
                    return this.renderGoalItem(goal, tasks);
                }).join('')
                : '<div style="text-align:center; padding: 40px; color: var(--color-text-subtle); font-style: italic;">No goals in this area yet.</div>';

            contentHtml = `
                <div class="animate-fade-up">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
                        <h2 class="section-label" style="font-size: 16px; margin: 0;">Your Goals</h2>
                        <button class="btn-text" id="btn-add-more" style="font-size: 14px; padding: 0;">+ New</button>
                    </div>

                    <!-- Filter Bar -->
                    <div class="scroll-container" style="margin: -10px -20px 20px -20px; padding: 10px 20px; overflow-x: auto; white-space: nowrap; -webkit-overflow-scrolling: touch;">
                        ${this.renderFilterChip('all', 'All', 'infinity')}
                        ${this.renderFilterChip('health', 'Health', '❤️')}
                        ${this.renderFilterChip('wealth', 'Wealth', '💰')}
                        ${this.renderFilterChip('wisdom', 'Wisdom', '🧠')}
                        ${this.renderFilterChip('relationship', 'Social', '🤝')}
                        ${this.renderFilterChip('hobby', 'Hobby', '🎨')}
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

    renderFilterChip(id, label, icon) {
        const isActive = this.filter === id;
        const bg = isActive ? 'var(--color-primary)' : 'rgba(255,255,255,0.5)';
        const color = isActive ? '#fff' : 'var(--color-primary)';
        return `
            <button class="filter-chip" data-id="${id}" 
                style="display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; margin-right: 8px; border-radius: 20px; border: none; background: ${bg}; color: ${color}; font-size: 12px; font-weight: 500; cursor: pointer; transition: all 0.2s ease;">
                <span>${filterIcons[id] || ''}</span>
                ${label}
            </button>
        `;
    } // Helper needed? Yes. Let's just inline logic or add helper above.
    // Correction: filterIcons not defined. Using icon arg.


    renderGoalItem(goal, tasks) {
        const intensityMap = {
            'steady': 'Steady (2 days)',
            'strong': 'Strong (Daily)',
            'extreme': 'Extreme (3x Daily)'
        };
        const intensityLabel = intensityMap[goal.intensity] || goal.intensity || 'Normal';

        const categoryColors = {
            'health': '#ef4444',
            'wealth': '#eab308',
            'wisdom': '#3b82f6',
            'relationship': '#ec4899',
            'hobby': '#8b5cf6',
            'other': '#64748b'
        };
        const catColor = categoryColors[goal.category || 'other'] || '#64748b';
        const catLabel = (goal.category || 'Other').charAt(0).toUpperCase() + (goal.category || 'Other').slice(1);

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

            // Filter Chips
            this.container.querySelectorAll('.filter-chip').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.filter = btn.dataset.id;
                    this.render(appStore.getState());
                });
            });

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

class RoadmapView {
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

                    <div class="timeline" style="padding: 0 10px;">
                        ${this.renderTimeline(dayCurrent, dayTotal)}
                    </div>
                </div>
            </main>
        `;
    }

    renderTimeline(current, total) {
        const milestones = [
            { day: 1, label: 'The Beginning', icon: '🌱' },
            { day: 7, label: 'First Week', icon: '🔥' },
            { day: 21, label: 'Habit Formed', icon: '🧠' },
            { day: 30, label: 'Month One', icon: '🛡️' },
            { day: 66, label: 'Rewired', icon: '💎' },
            { day: 90, label: 'Lifestyle', icon: '👑' }
        ].filter(m => m.day <= total);

        if (!milestones.find(m => m.day === total)) {
            milestones.push({ day: total, label: 'Victory', icon: '🏆' });
        }

        return `
            <div class="roadmap-path">
                ${milestones.map((m, idx) => {
            const isReached = current >= m.day;
            const isNext = !isReached && (idx === 0 || current >= milestones[idx - 1].day);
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

class GoalDetailView {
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

        const start = new Date(goal.createdAt);
        const now = new Date();
        const diffTime = Math.abs(now - start);
        const dayCurrent = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        this.container.innerHTML = `
            <main class="daily-screen">
                <header class="app-header animate-fade-up">
                    <button class="btn-text" id="btn-back">← Back</button>
                    <div class="logo" style="font-size: 18px;">${goal.title}</div>
                    <div style="width: 40px;"></div>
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

                <!-- Safety Net Section -->
                <div class="animate-fade-up" style="animation-delay: 0.2s; margin-top: 32px;">
                    <h3 class="section-label">Psychological Safety Net</h3>
                    <div class="glass-card" style="padding: 20px;">
                        ${this.renderObstacles(state)}
                    </div>
                </div>
            </main>
        `;

        this.setupListeners(goal, today, dayCurrent);
    }

    renderObstacles(state) {
        const obstacles = (state.obstacles && state.obstacles[this.goalId]) || [];

        const listHtml = obstacles.map(obs => `
            <div style="background: rgba(255,255,255,0.05); padding: 12px; border-radius: 12px; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
                <div>
                    <div style="font-size: 13px; color: var(--color-primary); margin-bottom: 2px;">
                        <span style="opacity: 0.7;">IF</span> <b>${obs.trigger}</b>
                    </div>
                    <div style="font-size: 13px; color: var(--color-accent); font-weight: 600;">
                        <span style="opacity: 0.7; color: var(--color-primary); font-weight: 400;">THEN</span> ${obs.solution}
                    </div>
                </div>
                <button class="btn-delete-obs" data-id="${obs.id}" style="background: none; border: none; font-size: 16px; cursor: pointer; opacity: 0.5;">×</button>
            </div>
        `).join('');

        const suggestions = [
            { t: 'I feel too tired', s: 'I will do just 2 minutes' },
            { t: 'I have no time', s: 'I will wake up 15 mins early' },
            { t: 'I feel unmotivated', s: 'I will look at my vision board' }
        ];

        return `
            <div id="obstacles-list">
                ${listHtml}
                ${obstacles.length === 0 ? '<div style="font-size: 13px; color: var(--color-text-subtle); font-style: italic; margin-bottom: 16px;">No safety nets yet. Plan for failure to ensure success.</div>' : ''}
            </div>

            <div style="margin-top: 16px; border-top: 1px solid var(--glass-border); padding-top: 16px;">
                <div class="suggestion-container">
                    <span style="font-size: 11px; color: var(--color-text-subtle); display: flex; align-items: center;">Suggestions:</span>
                    ${suggestions.map(s => `
                        <div class="suggestion-chip" data-t="${s.t}" data-s="${s.s}">${s.t}</div>
                    `).join('')}
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px;">
                    <input type="text" id="obs-trigger" class="input-glass" placeholder="If I encounter..." autocomplete="off">
                    <input type="text" id="obs-solution" class="input-glass" placeholder="Then I will..." autocomplete="off">
                </div>
                <button id="btn-add-obs" style="width: 100%; background: var(--color-surface); color: var(--color-primary); border: 1px solid var(--color-muted); padding: 12px; border-radius: 12px; font-size: 13px; font-weight: 600; cursor: pointer; transition: all 0.2s ease;">
                    + Add Safety Net
                </button>
            </div>
        `;
    }

    renderEmptyState() {
        if (this.isGenerating) {
            return `
                <div class="glass-card" style="text-align: center; padding: 40px 20px;">
                    <div class="spinner"></div>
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
        this.container.querySelector('#btn-back').addEventListener('click', () => {
            Router.navigate('daily');
        });

        const btnGenerate = this.container.querySelector('#btn-generate');
        if (btnGenerate) {
            btnGenerate.addEventListener('click', async () => {
                this.isGenerating = true;
                this.render(appStore.getState());

                try {
                    const plan = await AIService.generateDailyPlan(goal, dayCurrent);
                    appStore.setDailyTasks(goal.id, today, plan.tasks);
                } catch (e) {
                    console.error(e);
                    alert("Failed to generate plan");
                } finally {
                    this.isGenerating = false;
                }
            });
        }

        this.container.querySelectorAll('.task-item').forEach(item => {
            item.addEventListener('click', () => {
                const taskId = item.dataset.id;
                appStore.toggleTask(goal.id, today, taskId);
            });
        });

        // Obstacle Listeners
        const btnAddObs = this.container.querySelector('#btn-add-obs');
        const triggerIn = this.container.querySelector('#obs-trigger');
        const solutionIn = this.container.querySelector('#obs-solution');

        if (btnAddObs) {
            btnAddObs.addEventListener('click', () => {
                const trigger = triggerIn.value.trim();
                const solution = solutionIn.value.trim();

                if (trigger && solution) {
                    appStore.addObstacle(goal.id, trigger, solution);
                }
            });
        }

        // Suggestions
        this.container.querySelectorAll('.suggestion-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                triggerIn.value = chip.dataset.t;
                solutionIn.value = chip.dataset.s;
                solutionIn.focus();
            });
        });

        this.container.querySelectorAll('.btn-delete-obs').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = parseInt(btn.dataset.id);
                appStore.removeObstacle(goal.id, id);
            });
        });
    }
}

class GoalCreateView {
    constructor(container) {
        this.container = container;
        this.state = {
            icon: '🚀',
            horizon: 30,
            intensity: 'steady',
            category: 'health'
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

                <!-- 3. Life Area -->
                <div class="form-group">
                    <label class="section-label">Life Area</label>
                    <div class="category-grid" style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;">
                        ${this.renderCategoryBtn('health', 'Health', '❤️', '#ef4444')}
                        ${this.renderCategoryBtn('wealth', 'Wealth', '💰', '#eab308')}
                        ${this.renderCategoryBtn('wisdom', 'Wisdom', '🧠', '#3b82f6')}
                        ${this.renderCategoryBtn('relationship', 'Social', '🤝', '#ec4899')}
                        ${this.renderCategoryBtn('hobby', 'Hobby', '🎨', '#8b5cf6')}
                        ${this.renderCategoryBtn('other', 'Other', '✨', '#64748b')}
                    </div>
                </div>

                <!-- 4. Horizon -->
                <div class="form-group">
                    <label class="section-label">Time Horizon (Days)</label>
                    <div class="segment-control">
                        <button class="segment-btn active" data-value="30">30</button>
                        <button class="segment-btn" data-value="90">90</button>
                        <button class="segment-btn" data-value="180">180</button>
                        <button class="segment-btn" data-value="365">365</button>
                    </div>
                </div>

                <!-- 5. Intensity -->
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

    renderCategoryBtn(id, label, icon, color) {
        const isActive = this.state.category === id;
        const style = isActive ? `border-color: ${color}; background: ${color}20;` : '';
        return `
            <div class="category-card ${isActive ? 'active' : ''}" data-id="${id}" 
                style="padding: 12px; border: 1px solid var(--glass-border); border-radius: 12px; text-align: center; cursor: pointer; transition: all 0.2s ease; ${style}">
                <div style="font-size: 20px; margin-bottom: 4px;">${icon}</div>
                <div style="font-size: 11px; font-weight: 500; color: var(--color-primary);">${label}</div>
            </div>
        `;
    }

    setupListeners() {
        this.container.querySelectorAll('.emoji-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const target = e.currentTarget;
                this.state.icon = target.dataset.emoji;
                this.container.querySelectorAll('.emoji-btn').forEach(b => b.classList.remove('active'));
                target.classList.add('active');
            });
        });

        this.container.querySelectorAll('.category-card').forEach(card => {
            card.addEventListener('click', () => {
                const id = card.dataset.id;
                this.state.category = id;
                this.mount(); // Re-render to update styles
            });
        });

        const segments = this.container.querySelectorAll('.segment-btn');
        segments.forEach(btn => {
            btn.addEventListener('click', () => {
                segments.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.state.horizon = parseInt(btn.dataset.value);
            });
        });

        const cards = this.container.querySelectorAll('.intensity-card');
        cards.forEach(card => {
            card.addEventListener('click', () => {
                cards.forEach(c => c.classList.remove('active'));
                card.classList.add('active');
                this.state.intensity = card.dataset.value;
            });
        });

        this.container.querySelector('#btn-cancel').addEventListener('click', () => {
            Router.navigate('daily');
        });

        this.container.querySelector('#btn-create').addEventListener('click', () => {
            const title = this.container.querySelector('#goal-title').value;
            if (!title) {
                this.container.querySelector('#goal-title').style.borderColor = 'red';
                return;
            }

            const newGoal = {
                id: Date.now().toString(),
                title: title,
                icon: this.state.icon,
                category: this.state.category,
                horizon: this.state.horizon,
                intensity: this.state.intensity,
                createdAt: new Date().toISOString(),
                active: true,
            };

            appStore.addGoal(newGoal);
            Router.navigate('daily');
        });
    }
}

class ReflectionView {
    constructor(container) {
        this.container = container;
        this.state = {
            rating: 5,
            note: ''
        };
    }

    mount() {
        this.render();
    }

    render() {
        const today = new Date().toLocaleDateString('en-CA');
        // Check if already completed?

        this.container.innerHTML = `
            <main class="daily-screen">
                <header class="app-header animate-fade-up">
                    <div class="logo">Reflection</div>
                    <button class="btn-text" id="btn-close">Close</button>
                </header>

                <div class="glass-card animate-fade-up" style="text-align: center; padding: 32px 20px;">
                    <div style="font-size: 48px; margin-bottom: 16px;">🌙</div>
                    <h2 class="section-label" style="font-size: 18px; margin-bottom: 8px;">Day Complete</h2>
                    <p style="color: var(--color-text-subtle); margin-bottom: 32px; line-height: 1.5;">
                        "The unexamined life is not worth living."<br>
                        How was your focus today?
                    </p>

                    <!-- Rating -->
                    <div class="rating-container" style="display: flex; justify-content: center; gap: 12px; margin-bottom: 32px;">
                        ${[1, 2, 3, 4, 5].map(n => `
                            <button class="rating-btn ${this.state.rating === n ? 'active' : ''}" data-val="${n}" 
                                style="width: 40px; height: 40px; border-radius: 50%; border: 1px solid rgba(0,0,0,0.1); background: ${this.state.rating === n ? 'var(--color-primary)' : 'rgba(255,255,255,0.5)'}; color: ${this.state.rating === n ? '#fff' : 'var(--color-primary)'}; font-weight: 600; cursor: pointer; transition: all 0.2s ease;">
                                ${n}
                            </button>
                        `).join('')}
                    </div>

                    <!-- Journal -->
                    <div class="form-group" style="text-align: left;">
                        <label class="section-label">Learnings & Thoughts</label>
                        <textarea id="reflection-note" rows="4" 
                            style="width: 100%; padding: 16px; border-radius: 16px; border: 1px solid rgba(0,0,0,0.05); background: rgba(255,255,255,0.5); font-family: 'Inter', sans-serif; resize: none;"
                            placeholder="What went well? What could be better?"></textarea>
                    </div>

                    <button class="btn-primary" id="btn-submit" style="margin-top: 16px;">
                        <span class="btn-text" style="color: white;">Complete Day</span>
                    </button>
                </div>
            </main>
        `;

        this.bindEvents(today);
    }

    bindEvents(today) {
        this.container.querySelectorAll('.rating-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                this.state.rating = parseInt(btn.dataset.val);
                this.render();
            });
        });

        const textarea = this.container.querySelector('#reflection-note');
        if (textarea) {
            textarea.value = this.state.note;
            textarea.addEventListener('input', (e) => {
                this.state.note = e.target.value;
            });
        }

        this.container.querySelector('#btn-close').addEventListener('click', () => {
            Router.navigate('daily');
        });

        this.container.querySelector('#btn-submit').addEventListener('click', () => {
            appStore.markDayComplete(today, {
                rating: this.state.rating,
                note: this.state.note
            });
            Router.navigate('daily');
        });
    }
}

class HistoryView {
    constructor(container) {
        this.container = container;
    }

    mount() {
        const state = appStore.getState();
        const history = state.history || {};
        const dates = Object.keys(history).sort().reverse();

        const listHtml = dates.map(date => {
            const entry = history[date];
            // Format: "Mon, Jan 2"
            const d = new Date(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
            return `
                <div class="glass-card" style="margin-bottom: 12px; padding: 16px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <span style="font-weight: 600; color: var(--color-primary);">${d}</span>
                        <div style="display: flex; gap: 2px;">
                            ${[1, 2, 3, 4, 5].map(n => `
                                <span style="font-size: 12px; opacity: ${n <= entry.rating ? 1 : 0.2};">★</span>
                            `).join('')}
                        </div>
                    </div>
                    ${entry.note ? `
                        <div style="font-size: 14px; color: var(--color-text-subtle); line-height: 1.5; border-left: 2px solid var(--color-accent); padding-left: 12px;">
                            ${entry.note}
                        </div>
                    ` : '<span style="font-size: 12px; opacity: 0.5;">No notes</span>'}
                </div>
            `;
        }).join('');

        this.container.innerHTML = `
            <main class="daily-screen">
                <header class="app-header animate-fade-up">
                    <button class="btn-text" id="btn-back">← Back</button>
                    <div class="logo">Journal History</div>
                    <div style="width: 24px;"></div>
                </header>

                <div class="animate-fade-up" style="animation-delay: 0.1s; padding-bottom: 80px;">
                    ${dates.length ? listHtml : `
                        <div style="text-align: center; padding: 60px 20px; color: var(--color-text-subtle);">
                            <div style="font-size: 48px; margin-bottom: 16px; opacity: 0.5;">📜</div>
                            <p>No reflections yet.</p>
                            <p style="font-size: 13px; margin-top: 8px;">Complete your daily tasks to unlock the journal.</p>
                        </div>
                    `}
                </div>
            </main>
        `;

        this.container.querySelector('#btn-back').addEventListener('click', () => {
            Router.navigate('settings');
        });
    }
}

class SettingsView {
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
        const goals = state.goals || [];
        const settings = state.settings || {};

        const getCategoryDetails = (category) => {
            switch (category) {
                case 'health': return { label: 'Health', color: '#10B981' }; // Emerald
                case 'career': return { label: 'Career', color: '#3B82F6' }; // Blue
                case 'personal': return { label: 'Personal', color: '#F59E0B' }; // Amber
                case 'finance': return { label: 'Finance', color: '#EF4444' }; // Red
                default: return { label: 'General', color: '#6B7280' }; // Gray
            }
        };

        const goalsHtml = goals.map(goal => {
            const { label: catLabel, color: catColor } = getCategoryDetails(goal.category);
            const intensityLabel = goal.intensity === 'high' ? 'High Intensity' : goal.intensity === 'medium' ? 'Medium Intensity' : 'Low Intensity';
            return `
            <div class="glass-card goal-card ${goal.active ? 'active-goal' : ''}" data-id="${goal.id}" style="padding: 16px; margin-bottom: 12px; cursor: pointer; border: 1px solid ${goal.active ? 'var(--color-accent)' : 'transparent'};">
                <div style="display: flex; align-items: flex-start; gap: 16px;">
                     <div class="goal-icon" style="flex-shrink: 0; width: 48px; height: 48px; font-size: 24px; position: relative;">
                        ${goal.icon}
                        <div style="position: absolute; bottom: -2px; right: -2px; width: 12px; height: 12px; border-radius: 50%; background: ${catColor}; border: 2px solid #fff;"></div>
                    </div>
                    <div style="flex: 1;">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <h3 style="font-size: 16px; margin: 0; color: var(--color-primary);">${goal.title}</h3>
                            <span style="font-size: 10px; padding: 2px 8px; border-radius: 10px; background: ${catColor}20; color: ${catColor}; font-weight: 600;">${catLabel}</span>
                        </div>
                        <div style="font-size: 12px; color: var(--color-text-subtle); margin-top: 4px;">
                            ${intensityLabel} • ${goal.horizon} Days
                        </div>
                    </div>
                    ${goal.active ? '<span style="color: var(--color-accent);">● Active</span>' : ''}
                </div>
            </div>
        `}).join('');

        this.container.innerHTML = `
            <main class="daily-screen">
                <header class="app-header animate-fade-up">
                    <div class="logo">Settings</div>
                </header>

                <div class="animate-fade-up" style="margin-bottom: 24px;">
                    <h3 class="section-label">Your Journeys</h3>
                    <div class="goal-list">
                        ${goals.length > 0 ? goalsHtml : '<p style="text-align:center; color:var(--color-text-subtle); padding: 20px;">No goals created yet.</p>'}
                    </div>
                    <button class="btn-primary" id="btn-new-goal" style="margin-top: 12px;">
                        Create New Goal
                    </button>
                </div>

                <div class="animate-fade-up" style="margin-bottom: 24px;">
                    <h3 class="section-label">Data & Review</h3>
                    <div class="glass-card" id="btn-history" style="padding: 16px; display: flex; align-items: center; justify-content: space-between; cursor: pointer;">
                        <span style="color: var(--color-primary); font-weight: 500;">📜 View Journal History</span>
                        <span style="color: var(--color-text-subtle);">→</span>
                    </div>
                </div>
            
                <div class="glass-card animate-fade-up" style="margin-bottom: 24px; animation-delay: 0.1s;">
                    <h3 class="section-label">Intelligence</h3>
                    
                    <div class="form-group" style="margin-bottom: 16px;">
                        <label style="display: block; font-size: 13px; color: var(--color-text-subtle); margin-bottom: 8px;">Gemini API Key</label>
                        <input type="password" id="api-key" 
                            style="width: 100%; padding: 12px; border-radius: 12px; border: 1px solid var(--glass-border); background: var(--glass-bg); font-family: monospace;"
                            placeholder="Enter your API Key"
                            value="${settings.geminiKey || ''}">
                        <p style="font-size: 11px; color: var(--color-muted); margin-top: 8px;">
                            Required for AI features. Key is stored locally on your device.
                        </p>
                    </div>

                    <button class="btn-primary" id="btn-save">
                        Save Settings
                    </button>
                    <div id="save-msg" style="text-align: center; margin-top: 10px; height: 20px; font-size: 13px; color: var(--color-accent);"></div>
                </div>

                <div class="glass-card animate-fade-up" style="animation-delay: 0.2s; margin-bottom: 40px;">
                    <h3 class="section-label">Application</h3>
                    <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 0;">
                        <span style="font-size: 15px; color: var(--color-primary);">Dark Mode</span>
                        <div class="toggle-container">
                            <input type="checkbox" id="toggle-dark" ${settings.theme === 'dark' ? 'checked' : ''}>
                            <label for="toggle-dark"></label>
                        </div>
                    </div>
                     <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 0; border-top: 1px solid var(--glass-border);">
                        <span style="font-size: 15px; color: var(--color-primary);">Reset App Data</span>
                         <button class="btn-text" id="btn-reset" style="color: #ef4444;">Reset</button>
                    </div>
                </div>
            </main>
        `;

        this.bindEvents();
    }

    bindEvents() {
        this.container.querySelectorAll('.goal-card').forEach(card => {
            card.addEventListener('click', () => {
                const id = card.dataset.id;
                appStore.setActiveGoal(id);
            });
        });

        this.container.querySelector('#btn-new-goal').addEventListener('click', () => {
            Router.navigate('create');
        });

        this.container.querySelector('#btn-save').addEventListener('click', () => {
            const key = this.container.querySelector('#api-key').value.trim();
            appStore.setState(prev => ({
                settings: { ...prev.settings, geminiKey: key }
            }));
            const msg = this.container.querySelector('#save-msg');
            msg.textContent = "Settings Saved!";
            setTimeout(() => { msg.textContent = ""; }, 2000);
        });

        const toggle = this.container.querySelector('#toggle-dark');
        if (toggle) {
            toggle.addEventListener('change', (e) => {
                const isDark = e.target.checked;
                const newTheme = isDark ? 'dark' : 'nature';
                document.documentElement.setAttribute('data-theme', newTheme);
                appStore.setState(prev => ({
                    settings: { ...prev.settings, theme: newTheme }
                }));
            });
        }

        this.container.querySelector('#btn-reset').addEventListener('click', () => {
            if (confirm('Are you sure? This will delete all goals and history.')) {
                appStore.setState({ goals: [], history: {}, tasks: {} });
                location.reload();
            }
        });

        const btnHistory = this.container.querySelector('#btn-history');
        if (btnHistory) {
            btnHistory.addEventListener('click', () => {
                Router.navigate('history');
            });
        }
    }
}

// 6. Init
document.addEventListener('DOMContentLoaded', () => {
    const routes = {
        'daily': DailyView,
        'roadmap': RoadmapView,
        'create': GoalCreateView,
        'goal-detail': GoalDetailView,
        'settings': SettingsView,
        'reflection': ReflectionView,
        'history': HistoryView,
        'onboarding': OnboardingView
    };

    new Router(routes);

    // Init Theme
    const state = appStore.getState();
    if (state.settings && state.settings.theme) {
        document.documentElement.setAttribute('data-theme', state.settings.theme);
    }

    // Check Onboarding
    if (!state.userProfile || !state.userProfile.onboarded) {
        Router.navigate('onboarding');
    }

    // UI Polish: Hide Nav on Scroll
    let lastScrollY = window.scrollY;
    const bottomNav = document.querySelector('.glass-nav');

    if (bottomNav) {
        window.addEventListener('scroll', () => {
            const currentScrollY = window.scrollY;

            // Only hide if we've scrolled down a bit (> 50px) to avoid twitching at top
            if (currentScrollY > lastScrollY && currentScrollY > 50) {
                bottomNav.classList.add('nav-hidden');
            } else {
                bottomNav.classList.remove('nav-hidden');
            }

            lastScrollY = currentScrollY;
        }, { passive: true });
    }

    // Navigation listeners (Footer)
    document.querySelectorAll('.nav-item').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const route = btn.dataset.view;
            if (route) Router.navigate(route);
        });
    });
});
