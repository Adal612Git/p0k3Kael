/**
 * DialogueManager — loads dialogues.json and provides paginated text.
 * Each key maps to a string[] where each element is one dialog box page.
 *
 * Usage:
 *   await DialogueManager.load();
 *   const pages = DialogueManager.get('mom_greeting'); // string[]
 */
export class DialogueManager {
    private static _data: Record<string, string[]> = {};
    private static _loaded = false;

    static async load(): Promise<void> {
        if (this._loaded) return;
        try {
            const res = await fetch('/data/dialogues.json');
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const raw: Record<string, string | string[]> = await res.json();
            // Normalise: support both old string format and new array format
            for (const [key, val] of Object.entries(raw)) {
                this._data[key] = Array.isArray(val) ? val : [val];
            }
            this._loaded = true;
        } catch (err) {
            console.warn('DialogueManager: could not load dialogues.json', err);
        }
    }

    /** Returns an array of dialog pages for the given key. */
    static get(key: string): string[] {
        const pages = this._data[key];
        if (!pages) {
            console.warn(`DialogueManager: key "${key}" not found`);
            return ['...'];
        }
        return pages;
    }

    static has(key: string): boolean {
        return Array.isArray(this._data[key]);
    }
}
