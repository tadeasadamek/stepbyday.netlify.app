/**
 * Simple Router for Single Page Application
 */
export class Router {
    constructor(routes) {
        this.routes = routes;
        this.currentView = null;
        this.container = document.getElementById('app-content');

        // Handle navigation
        window.addEventListener('hashchange', () => this.handleRoute());
        this.handleRoute();
    }

    handleRoute() {
        const hash = window.location.hash || '#daily';

        // Handle routes with parameters (e.g. goal-detail/123)
        const parts = hash.slice(1).split('/');
        const routeName = parts[0];
        const routeParam = parts[1];

        // Dynamic Loading of Views for better separation (optional for MVP, but good practice)
        // For now, we assume views are registered in 'routes'

        let ViewClass = this.routes[routeName];
        if (!ViewClass) {
            // Fallback to daily
            ViewClass = this.routes['daily'];
        }

        if (this.currentView) {
            if (this.currentView.destroy) this.currentView.destroy();
        }

        this.container.innerHTML = '';
        // Pass param if it exists (e.g. goalId)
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
