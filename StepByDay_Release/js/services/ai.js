
import { appStore } from '../state.js';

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
        // Remove common verbs/articles to find the "noun" or "topic"
        const acc = title.split(' ');
        const stopWords = ['learn', 'master', 'study', 'practice', 'build', 'create', 'write', 'run', 'do', 'go', 'to', 'a', 'an', 'the', 'expert', 'in', 'with', 'for', 'of', 'my'];

        const subjectWords = acc.filter(w => !stopWords.includes(w.toLowerCase()));
        return subjectWords.join(' ') || 'the goal'; // Fallback
    }

    static getIntensityMultiplier(intensity) {
        switch (intensity) {
            case 'steady': return 0.7; // Easer
            case 'extreme': return 1.5; // Harder
            case 'strong': default: return 1.0; // Standard
        }
    }

    static getProgressMultiplier(day, horizon) {
        // Start at 1.0, increase to 1.5 by end of horizon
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

        // Special: Day 1 Kickoff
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
                { text: `Run: ${Math.max(1, (2 * combinedMult).toFixed(1))} km focus on ${subject}`, type: 'action' }, // e.g. "Run 3km focus on Marathon"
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

        // Add random variation sometimes? 
        return plan;
    }
}

export class AIService {
    static async generateDailyPlan(goal, dayNumber) {
        const state = appStore.getState();
        const apiKey = state.settings && state.settings.geminiKey;

        // MVP: Default to Local Intelligence first if no key
        if (!apiKey) {
            console.log("Using Local Intelligence Engine...");
            // Simulate "thinking" time for better UX
            await new Promise(resolve => setTimeout(resolve, 800));

            // Pass History for Adaptive Logic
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
            console.log("Calling Cloud AI...");
            const prompt = `
                Role: You are an expert productivity coach.
                Goal: "${goal.title}"
                Context: Day ${dayNumber} of ${goal.horizon}. Intensity: ${goal.intensity}.
                Task: Generate 3 specific, actionable steps for today.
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
