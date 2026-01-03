import { Storage } from './storage.js';

/**
 * Global State Store
 * Simple pub/sub for app state.
 */
class Store {
    constructor() {
        this.state = Storage.load();
        this.listeners = [];
    }

    getState() {
        return this.state;
    }

    /**
     * Update state and notify listeners.
     * Auto-persists to localStorage.
     * @param {Function|Object} update - Partial state or function receiving current state
     */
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
            // If this is the first goal, make it active automatically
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
                    ...data // rating, note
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

    // Task Management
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

    // Stats Generators
    getStreak() {
        const history = this.state.history;
        const dates = Object.keys(history).sort();
        if (dates.length === 0) return 0;

        let streak = 0;
        // Simple logic: check backwards from today or yesterday
        const today = new Date().toLocaleDateString('en-CA');
        const yesterdayDate = new Date();
        yesterdayDate.setDate(yesterdayDate.getDate() - 1);
        const yesterday = yesterdayDate.toLocaleDateString('en-CA');

        let currentCheck = history[today] ? today : yesterday;

        // If neither today nor yesterday is done, streak is broken (0) unless we want to be lenient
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

        // Count active goal duration? For MVP just total completed dates
        // A better metric: Completed / (Days since Goal Start)
        const activeGoal = this.state.goals.find(g => g.active);
        if (!activeGoal) return 0;

        const start = new Date(activeGoal.createdAt);
        const now = new Date();
        const diffTime = Math.abs(now - start);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) || 1; // Avoid 0

        const completedCount = keys.length;

        // If goal started today, diffDays is 1. If completedCount is 1, consistency is 100%.
        return Math.min(Math.round((completedCount / diffDays) * 100), 100);
    }
}

export const appStore = new Store();
