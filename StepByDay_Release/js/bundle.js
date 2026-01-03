/**
 * BUNDLED APPLICATION
 */

/* =========================================
   STORAGE
   ========================================= */
const STORAGE_KEY = 'stepbyday_data_v1';

const defaultData = {
    user: { name: 'User', onboardingCompleted: false },
    goals: [],
    tasks: {},
    roadmap: {},
    history: {},
    settings: {
        theme: 'nature',
        notifications: true,
        geminiKey: ''
    }
};

class Storage {
    static load() {
        try {
            const data = localStorage.getItem(STORAGE_KEY);
            return data ? { ...defaultData, ...JSON.parse(data) } : defaultData;
        } catch (e) {
            console.error('Failed to load data', e);
            return defaultData;
        }
    }

    static save(data) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        } catch (e) {
            console.error('Failed to save data', e);
        }
    }

    static clear() {
        localStorage.removeItem(STORAGE_KEY);
    }
}

/* =========================================
   STATE
   ========================================= */
class Store {
    constructor() {
        this.state = Storage.load();
        this.listeners = [];
    }

    getState() { return this.state; }

    setState(update) {
        const newState = typeof update === 'function' ? update(this.state) : update;
        this.state = { ...this.state, ...newState };
        Storage.save(this.state);
        this.notify();
    }

    subscribe(listener) {
        this.listeners.push(listener);
        return () => { this.listeners = this.listeners.filter(l => l !== listener); };
    }

    notify() { this.listeners.forEach(listener => listener(this.state)); }

    addGoal(goal) {
        this.setState(prev => ({ goals: [...prev.goals, goal] }));
    }

    markDayComplete(date, data = {}) {
        this.setState(prev => ({
            history: {
                ...prev.history,
                [date]: { completed: true, timestamp: Date.now(), ...data }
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
                [goalId]: { ...prev.tasks[goalId], [date]: tasks }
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

            // Check if we just completed a task
            const task = newDayTasks.find(t => t.id === taskId);
            if (task && task.completed) {
                this.triggerCelebration();
            }

            return {
                tasks: {
                    ...prev.tasks,
                    [goalId]: { ...goalTasks, [date]: newDayTasks }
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
        return Math.round((completedCount / diffDays) * 100);
    }

    /* --- ADDED FOR PHASE 3: CELEBRATION --- */
    triggerCelebration() {
        for (let i = 0; i < 30; i++) {
            const confetti = document.createElement('div');
            confetti.classList.add('confetti');
            confetti.style.left = Math.random() * 100 + 'vw';
            confetti.style.animationDuration = (Math.random() * 2 + 2) + 's';
            confetti.style.background = ['#4A7C59', '#C8B4A0', '#1A1E23'][Math.floor(Math.random() * 3)];
            document.body.appendChild(confetti);
            setTimeout(() => confetti.remove(), 4000);
        }
    }
}
const appStore = new Store();

/* =========================================
   AI SERVICE
   ========================================= */
class AIService {
    static async generateDailyPlan(goal) {
        const state = appStore.getState();
        const apiKey = state.settings && state.settings.geminiKey;

        if (!apiKey) {
            console.log("No API Key, using mock...");
            await new Promise(resolve => setTimeout(resolve, 1500));
            return {
                date: new Date().toLocaleDateString('en-CA'),
                tasks: this.getMockTasks(goal.title)
            };
        }

        try {
            // Context: Get previous day's reflection
            const history = state.history || {};
            const dates = Object.keys(history).sort();
            const lastDate = dates[dates.length - 1];
            const lastEntry = lastDate ? history[lastDate] : null;

            let reflectionContext = "";
            if (lastEntry) {
                reflectionContext = `
                CONTEXT FROM PREVIOUS DAY (${lastDate}):
                - User Rating: ${lastEntry.rating || 'N/A'}/5
                - User Note: "${lastEntry.note || 'No note'}"
                - INSTRUCTION: Use this feedback. If rating was low or note expressed fatigue/failure, REDUCE intensity. If high, maintain or slightly increase.
                `;
            }

            const prompt = `
                Role: You are an expert productivity coach and goal architect.
                Task: Create a daily action plan for the following goal.
                Goal: "${goal.title}"
                Intensity Level: "${goal.intensity}" (Steady is light, Strong is standard, Extreme is hard).
                Horizon: ${goal.horizon} days.
                Current Day: Day ${Object.keys(state.tasks[goal.id] || {}).length + 1}
                ${reflectionContext}
                Output Format: STRICT JSON ONLY. Return an array of objects. each object: { "text": string, "type": "action"|"reflection" }
            `;

            const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp:generateContent?key=${apiKey}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
            });

            const data = await response.json();
            if (!data.candidates || data.candidates.length === 0) throw new Error("No response");

            const text = data.candidates[0].content.parts[0].text;
            const cleanText = text.replace(/```json/g, '').replace(/```/g, '').trim();
            const tasksData = JSON.parse(cleanText);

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
            console.error("AI Error:", error);
            alert("AI Error: " + error.message + ". Falling back to offline plan.");
            return {
                date: new Date().toLocaleDateString('en-CA'),
                tasks: this.getMockTasks(goal.title)
            };
        }
    }

    static getMockTasks(title) {
        const t = title.toLowerCase();
        if (t.includes('run')) return [
            { id: '1', text: 'Warm up: 5 mins dynamic stretching', type: 'action', completed: false },
            { id: '2', text: 'Run: 3km at conversational pace', type: 'action', completed: false },
            { id: '3', text: 'Log your energy levels', type: 'reflection', completed: false }
        ];
        return [
            { id: '1', text: 'Define the single most important step for today', type: 'reflection', completed: false },
            { id: '2', text: 'Execute the first 30 mins of deep work', type: 'action', completed: false },
            { id: '3', text: 'Review progress', type: 'reflection', completed: false }
        ];
    }
}

/* =========================================
   ROUTER
   ========================================= */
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
        let ViewClass = this.routes[routeName] || this.routes['daily'];

        if (this.currentView && this.currentView.destroy) this.currentView.destroy();

        this.container.innerHTML = '';
        this.currentView = new ViewClass(this.container, routeParam);
        this.currentView.mount();

        this.updateNav(routeName);
    }

    updateNav(route) {
        document.querySelectorAll('.nav-item').forEach(btn => {
            if (btn.dataset.view === route) btn.classList.add('active');
            else btn.classList.remove('active');
        });
    }

    static navigate(route) { window.location.hash = route; }
}

/* =========================================
   VIEW: SETTINGS
   ========================================= */
class SettingsView {
    constructor(container) {
        this.container = container;
        this.state = appStore.getState().settings || {};
    }

    mount() { this.render(); }

    render() {
        this.container.innerHTML = `
            <main class="daily-screen">
                <header class="app-header animate-fade-up">
                    <div class="logo">Settings</div>
                </header>

                <div class="glass-card animate-fade-up" style="margin-bottom: 24px;">
                    <h3 class="section-label">Intelligence</h3>
                    <div class="form-group" style="margin-bottom: 16px;">
                        <label style="display: block; font-size: 13px; color: var(--color-text-subtle); margin-bottom: 8px;">Gemini API Key</label>
                        <input type="password" id="api-key" 
                            style="width: 100%; padding: 12px; border-radius: 12px; border: 1px solid rgba(0,0,0,0.1); background: rgba(255,255,255,0.5); font-family: monospace;"
                            placeholder="Enter your API Key"
                            value="${this.state.geminiKey || ''}">
                    </div>
                    <button class="btn-primary" id="btn-save" style="margin-top: 16px;">Save Settings</button>
                    <div id="save-msg" style="text-align: center; margin-top: 10px; height: 20px; font-size: 13px; color: var(--color-accent);"></div>
                </div>

                <div class="glass-card animate-fade-up" style="animation-delay: 0.1s;">
                    <h3 class="section-label">Application</h3>
                    <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 0;">
                        <span style="font-size: 15px; color: var(--color-primary);">Dark Mode</span>
                        <div class="toggle-container">
                            <input type="checkbox" id="toggle-dark" ${this.state.theme === 'dark' ? 'checked' : ''} style="width: 20px; height: 20px;">
                        </div>
                    </div>
                     <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 0; border-top: 1px solid rgba(0,0,0,0.05);">
                        <span style="font-size: 15px; color: #ef4444;">Reset App Data</span>
                         <button class="btn-text" id="btn-reset" style="color: #ef4444;">Reset</button>
                    </div>
                </div>
            </main>
        `;
        this.bindEvents();
    }

    bindEvents() {
        this.container.querySelector('#btn-save').addEventListener('click', () => {
            const key = this.container.querySelector('#api-key').value.trim();
            appStore.setState(prev => ({ settings: { ...prev.settings, geminiKey: key } }));
            const msg = this.container.querySelector('#save-msg');
            msg.textContent = "Settings Saved!";
            setTimeout(() => { msg.textContent = ""; }, 2000);
        });

        // Dark Mode
        const toggle = this.container.querySelector('#toggle-dark');
        if (toggle) {
            toggle.addEventListener('change', (e) => {
                const isDark = e.target.checked;
                const newTheme = isDark ? 'dark' : 'nature';
                document.documentElement.setAttribute('data-theme', newTheme);
                appStore.setState(prev => ({ settings: { ...prev.settings, theme: newTheme } }));
            });
        }

        this.container.querySelector('#btn-reset').addEventListener('click', () => {
            if (confirm('Are you sure you want to delete all goals and history?')) {
                Storage.clear();
                window.location.reload();
            }
        });
    }
}

/* =========================================
   VIEW: REFLECTION
   ========================================= */
class ReflectionView {
    constructor(container) {
        this.container = container;
        this.state = { rating: 5, note: '' };
    }

    mount() { this.render(); }

    render() {
        const today = new Date().toLocaleDateString('en-CA');
        this.container.innerHTML = `
            <main class="daily-screen">
                <header class="app-header animate-fade-up">
                    <div class="logo">Reflection</div>
                    <button class="btn-text" id="btn-close">Close</button>
                </header>

                <div class="glass-card animate-fade-up" style="text-align: center; padding: 32px 20px;">
                    <div style="font-size: 48px; margin-bottom: 16px;">🌙</div>
                    <h2 class="section-label" style="font-size: 18px; margin-bottom: 8px;">Day Complete</h2>
                    <p style="color: var(--color-text-subtle); margin-bottom: 32px; line-height: 1.5;">How was your focus?</p>

                    <div class="rating-container" style="display: flex; justify-content: center; gap: 12px; margin-bottom: 32px;">
                        ${[1, 2, 3, 4, 5].map(n => `
                            <button class="rating-btn" data-val="${n}" 
                                style="width: 40px; height: 40px; border-radius: 50%; border: 1px solid rgba(0,0,0,0.1); background: ${this.state.rating === n ? 'var(--color-primary)' : 'rgba(255,255,255,0.5)'}; color: ${this.state.rating === n ? '#fff' : 'var(--color-primary)'}; font-weight: 600;">
                                ${n}
                            </button>
                        `).join('')}
                    </div>

                    <div class="form-group" style="text-align: left;">
                        <textarea id="reflection-note" rows="4" style="width: 100%; padding: 16px; border-radius: 16px;" placeholder="Thoughts..."></textarea>
                    </div>

                    <button class="btn-primary" id="btn-submit">Complete Day</button>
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
        textarea.value = this.state.note;
        textarea.addEventListener('input', (e) => { this.state.note = e.target.value; });

        this.container.querySelector('#btn-close').addEventListener('click', () => Router.navigate('daily'));
        this.container.querySelector('#btn-submit').addEventListener('click', () => {
            appStore.markDayComplete(today, { rating: this.state.rating, note: this.state.note });
            Router.navigate('daily');
        });
    }
}

/* =========================================
   VIEW: DAILY
   ========================================= */
class DailyView {
    constructor(container) {
        this.container = container;
        this.unsubscribe = null;
    }

    mount() {
        this.render(appStore.getState());
        this.unsubscribe = appStore.subscribe(state => this.render(state));
    }

    destroy() { if (this.unsubscribe) this.unsubscribe(); }

    render(state) {
        const goals = state.goals || [];
        const today = new Date().toLocaleDateString('en-CA');
        let contentHtml = '';

        if (goals.length === 0) {
            contentHtml = `
                <section class="glass-card main-focus empty-state animate-fade-up">
                    <div class="focus-label">✨ NO ACTIVE GOAL</div>
                    <h1 class="focus-action">Start your journey</h1>
                    <button class="btn-primary" id="btn-start-goal">Create Goal</button>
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
                        <button class="btn-text" id="btn-add-more" style="font-size: 14px;">+ New</button>
                    </div>
                    <div class="goal-list">${goalsHtml}</div>
                </div>
                <section class="glass-card stats-strip animate-fade-up" style="margin-top: 32px;">
                    <div class="stat-item"><span class="label">Consistency</span><span class="value">🔥 ${appStore.getConsistency()}%</span></div>
                    <div class="stat-item"><span class="label">Streak</span><span class="value">⚡ ${appStore.getStreak()}d</span></div>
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
        let tasksHtml = '';
        if (tasks.length > 0) {
            tasksHtml = `
                <div class="mini-task-list" style="margin-top: 16px; padding-top: 12px; border-top: 1px solid rgba(0,0,0,0.05);">
                    ${tasks.map(t => `
                        <div class="mini-task-item" data-goal-id="${goal.id}" data-task-id="${t.id}" style="display: flex; gap: 10px; margin-bottom: 8px; cursor: pointer;">
                            <div class="checkbox ${t.completed ? 'checked' : ''}">${t.completed ? '✓' : ''}</div>
                            <span style="font-size: 14px; flex: 1; color: var(--color-primary); ${t.completed ? 'text-decoration: line-through; opacity: 0.6;' : ''}">${t.text}</span>
                        </div>
                    `).join('')}
                </div>
            `;
        } else {
            tasksHtml = `<div style="margin-top: 12px; font-size: 12px; color: var(--color-muted);">✨ Ready for AI Plan</div>`;
        }

        return `
            <div class="goal-item" data-id="${goal.id}" style="display: block;">
                <div style="display: flex; align-items: flex-start; gap: 16px;">
                    <div class="goal-icon">${goal.icon || '🎯'}</div>
                    <div class="goal-content">
                        <div class="goal-title">${goal.title}</div>
                        <div class="goal-meta"><span class="goal-tag">${goal.horizon} Days</span></div>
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
                    Router.navigate(`goal-detail/${item.dataset.id}`);
                });
            });

            this.container.querySelectorAll('.mini-task-item').forEach(taskItem => {
                taskItem.addEventListener('click', (e) => {
                    e.stopPropagation();
                    appStore.toggleTask(taskItem.dataset.goalId, new Date().toLocaleDateString('en-CA'), taskItem.dataset.taskId);
                });
            });
        }
        const btnReflect = document.getElementById('btn-reflect');
        if (btnReflect) btnReflect.addEventListener('click', () => Router.navigate('reflection'));
    }
}

/* =========================================
   VIEW: GOAL DETAIL
   ========================================= */
class GoalDetailView {
    constructor(container, goalId) {
        this.container = container;
        this.goalId = goalId;
        this.isGenerating = false;
    }

    mount() {
        this.render(appStore.getState());
        this.unsubscribe = appStore.subscribe(state => this.render(state));
    }
    destroy() { if (this.unsubscribe) this.unsubscribe(); }

    render(state) {
        const goal = state.goals.find(g => g.id === this.goalId);
        if (!goal) return;
        const today = new Date().toLocaleDateString('en-CA');
        const tasks = (state.tasks && state.tasks[this.goalId] && state.tasks[this.goalId][today]) || [];
        const hasPlan = tasks.length > 0;

        this.container.innerHTML = `
            <main class="daily-screen">
                <header class="app-header animate-fade-up">
                    <button class="btn-text" id="btn-back">← Back</button>
                    <div class="logo" style="font-size: 18px;">${goal.title}</div>
                    <div style="width: 40px;"></div>
                </header>
                <div class="glass-card animate-fade-up" style="margin-bottom: 24px; text-align: center;">
                    <div class="goal-icon" style="margin: 0 auto 16px; width: 64px; height: 64px; font-size: 32px;">${goal.icon || '🎯'}</div>
                    <h2 class="section-label">DAY 1 / ${goal.horizon}</h2>
                </div>
                <div class="animate-fade-up">
                    <h3 class="section-label">Today's Protocol</h3>
                    ${!hasPlan ? this.renderEmptyState() : this.renderTasks(tasks)}
                </div>
            </main>
        `;
        this.setupListeners(goal, today);
    }

    renderEmptyState() {
        if (this.isGenerating) return `<div class="glass-card" style="text-align: center; padding: 40px;"><div class="spinner"></div><p>Architecting...</p></div>`;
        return `<div class="glass-card" style="text-align: center; padding: 40px;"><p>No plan yet.</p><button class="btn-primary" id="btn-generate">Generate Daily Plan</button></div>`;
    }

    renderTasks(tasks) {
        return `<div class="task-list">${tasks.map(task => `
            <div class="task-item ${task.completed ? 'completed' : ''}" data-id="${task.id}">
                <div class="checkbox ${task.completed ? 'checked' : ''}">${task.completed ? '✓' : ''}</div>
                <div class="task-content">
                    <span class="task-text">${task.text}</span>
                    <span class="task-type">${task.type}</span>
                </div>
            </div>`).join('')}</div>`;
    }

    setupListeners(goal, today) {
        this.container.querySelector('#btn-back').addEventListener('click', () => Router.navigate('daily'));
        const btnGenerate = this.container.querySelector('#btn-generate');
        if (btnGenerate) {
            btnGenerate.addEventListener('click', async () => {
                this.isGenerating = true;
                this.render(appStore.getState());
                try {
                    const plan = await AIService.generateDailyPlan(goal);
                    appStore.setDailyTasks(goal.id, today, plan.tasks);
                } catch (e) {
                    alert("Failed to generate plan");
                } finally {
                    this.isGenerating = false;
                }
            });
        }
        this.container.querySelectorAll('.task-item').forEach(item => {
            item.addEventListener('click', () => appStore.toggleTask(goal.id, today, item.dataset.id));
        });
    }
}

/* =========================================
   VIEW: GOAL CREATE
   ========================================= */
class GoalCreateView {
    constructor(container) {
        this.container = container;
        this.state = { icon: '🚀', horizon: 30, intensity: 'steady' };
    }

    mount() {
        this.container.innerHTML = `
            <header class="app-header">
                <div class="logo">New Goal</div>
                <button class="btn-text" id="btn-cancel">Cancel</button>
            </header>
            <div class="glass-card form-card">
                <div class="form-group"><label class="section-label">Icon</label><div class="emoji-grid">${['🚀', '💪', '🧠', '💰', '❤️', '🎨', '📚', '🏃', '🧘', '🌱'].map(e => `<button class="emoji-btn ${this.state.icon === e ? 'active' : ''}" data-emoji="${e}">${e}</button>`).join('')}</div></div>
                <div class="form-group"><label class="section-label">Goal</label><input type="text" id="goal-title" placeholder="e.g. Run a Marathon"></div>
                <div class="form-group"><label class="section-label">Horizon</label><div class="segment-control">${[30, 90, 180, 365].map(d => `<button class="segment-btn ${this.state.horizon === d ? 'active' : ''}" data-value="${d}">${d}</button>`).join('')}</div></div>
                <button class="btn-primary" id="btn-create">Architect Goal</button>
            </div>
        `;
        this.setupListeners();
    }

    setupListeners() {
        this.container.querySelectorAll('.emoji-btn').forEach(btn => btn.addEventListener('click', (e) => {
            this.state.icon = e.currentTarget.dataset.emoji;
            this.mount();
        }));
        this.container.querySelectorAll('.segment-btn').forEach(btn => btn.addEventListener('click', (e) => {
            this.state.horizon = parseInt(e.currentTarget.dataset.value);
            this.mount();
        }));
        this.container.querySelector('#btn-cancel').addEventListener('click', () => Router.navigate('daily'));
        this.container.querySelector('#btn-create').addEventListener('click', () => {
            const title = this.container.querySelector('#goal-title').value;
            if (!title) return;
            appStore.addGoal({
                id: Date.now().toString(),
                title: title,
                icon: this.state.icon,
                horizon: this.state.horizon,
                intensity: this.state.intensity,
                createdAt: new Date().toISOString(),
                active: true,
            });
            Router.navigate('daily');
        });
    }
}

/* =========================================
   VIEW: ROADMAP
   ========================================= */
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
                    <!-- Header Card -->
                    <div class="glass-card" style="margin-bottom: 32px; text-align: center; padding: 32px 20px;">
                         <div class="goal-icon" style="margin: 0 auto 16px; width: 56px; height: 56px; font-size: 28px;">
                            ${activeGoal.icon || '🎯'}
                        </div>
                        <h2 style="font-size: 18px; margin-bottom: 8px;">${activeGoal.title}</h2>
                        <div style="font-size: 12px; color: var(--color-accent); text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">
                            ${percent}% Completed
                        </div>
                        
                        <div class="progress-bar-container" style="margin-top: 20px; background: var(--color-muted); height: 8px; border-radius: 4px; overflow: hidden;">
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

const routes = {
    'daily': DailyView,
    'roadmap': RoadmapView,
    'create': GoalCreateView,
    'goal-detail': GoalDetailView,
    'settings': SettingsView,
    'reflection': ReflectionView
};

document.addEventListener('DOMContentLoaded', () => {
    const state = appStore.getState();
    if (state.settings && state.settings.theme) document.documentElement.setAttribute('data-theme', state.settings.theme);
    new Router(routes);
    document.querySelectorAll('.nav-item').forEach(btn => btn.addEventListener('click', (e) => {
        const route = btn.dataset.view;
        if (route) Router.navigate(route);
    }));
});
