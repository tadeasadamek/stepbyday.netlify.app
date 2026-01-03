/**
 * Storage Service
 * Handles persistence to localStorage
 */
const STORAGE_KEY = 'stepbyday_data_v1';

const defaultData = {
    user: {
        name: 'User',
        onboardingCompleted: false
    },
    goals: [], // { id, title, motive, horizon, createdAt, active: true, intensity: 'steady', icon: '🚀' }
    tasks: {}, // { goalId: { dateString: [ { id, text, completed, type } ] } }
    roadmap: {}, // { goalId: { months: [], weeks: [], days: [] } }
    history: {}, // { dateString: { completed: boolean, note: string } }
    settings: {
        theme: 'nature',
        notifications: true
    }
};

export class Storage {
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
