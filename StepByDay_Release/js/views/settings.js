import { appStore } from '../state.js';
import { Storage } from '../storage.js';
import { Router } from '../router.js';

export class SettingsView {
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

        const goalsHtml = goals.map(goal => `
            <div class="glass-card goal-card ${goal.active ? 'active-goal' : ''}" data-id="${goal.id}" style="padding: 16px; margin-bottom: 12px; cursor: pointer; border: 1px solid ${goal.active ? 'var(--color-accent)' : 'transparent'};">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <div style="font-weight: 600; font-size: 15px; color: var(--color-primary);">${goal.title}</div>
                        <div style="font-size: 12px; color: var(--color-text-subtle); margin-top: 4px;">
                            ${goal.horizon} days • ${goal.intensity}
                        </div>
                    </div>
                    ${goal.active ? '<span style="color: var(--color-accent);">● Active</span>' : ''}
                </div>
            </div>
        `).join('');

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
        // Goal Switching
        this.container.querySelectorAll('.goal-card').forEach(card => {
            card.addEventListener('click', () => {
                const id = card.dataset.id;
                appStore.setActiveGoal(id);
                // Optional: Navigate to daily? Or just stay here?
                // Let's stay here so they see the separate "Active" state update
            });
        });

        // New Goal
        this.container.querySelector('#btn-new-goal').addEventListener('click', () => {
            Router.navigate('create');
        });

        // Save API Key
        this.container.querySelector('#btn-save').addEventListener('click', () => {
            const key = this.container.querySelector('#api-key').value.trim();
            appStore.setState(prev => ({
                settings: { ...prev.settings, geminiKey: key }
            }));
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
                appStore.setState(prev => ({
                    settings: { ...prev.settings, theme: newTheme }
                }));
            });
        }

        // Reset
        this.container.querySelector('#btn-reset').addEventListener('click', () => {
            if (confirm('Are you sure you want to delete all goals and history? This cannot be undone.')) {
                Storage.clear();
                window.location.reload();
            }
        });
    }
}
