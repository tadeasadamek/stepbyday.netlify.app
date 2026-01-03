import { appStore } from '../state.js';
import { Router } from '../router.js';

export class ReflectionView {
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
                        <span class="btn-text">Complete Day</span>
                    </button>
                </div>
            </main>
        `;

        this.bindEvents(today);
    }

    bindEvents(today) {
        // Rating Selection
        this.container.querySelectorAll('.rating-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                this.state.rating = parseInt(btn.dataset.val);
                this.render(); // Re-render to update active state
                // Note: Re-rendering clears text, better to update DOM directly or save text state
            });
        });

        // Save text state on input (to survive re-renders if we did)
        const textarea = this.container.querySelector('#reflection-note');
        textarea.value = this.state.note;
        textarea.addEventListener('input', (e) => {
            this.state.note = e.target.value;
        });

        // Close
        this.container.querySelector('#btn-close').addEventListener('click', () => {
            Router.navigate('daily');
        });

        // Submit
        this.container.querySelector('#btn-submit').addEventListener('click', () => {
            // Save to history
            appStore.markDayComplete(today, {
                rating: this.state.rating,
                note: this.state.note
            });

            // Navigate back to daily (which will show "Done" state)
            Router.navigate('daily');
        });
    }
}
