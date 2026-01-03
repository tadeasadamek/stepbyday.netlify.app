import { Router } from './router.js';
import { DailyView } from './views/daily.js';
import { RoadmapView } from './views/roadmap.js';
import { GoalCreateView } from './views/goal-create.js';
import { GoalDetailView } from './views/goal-detail.js';
import { SettingsView } from './views/settings.js';

// Define Routes
const routes = {
    'daily': DailyView,
    'roadmap': RoadmapView,
    'create': GoalCreateView,
    'goal-detail': GoalDetailView,
    'settings': SettingsView
};

document.addEventListener('DOMContentLoaded', () => {
    // Initialize Router
    new Router(routes);
    console.log("App initialized");

    // Navigation listeners (Footer)
    document.querySelectorAll('.nav-item').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const route = btn.dataset.view;
            if (route) Router.navigate(route);
        });
    });
});
