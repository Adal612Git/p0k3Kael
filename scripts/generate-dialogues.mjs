import fs from 'fs';
import path from 'path';

/**
 * Script for generating NPC dialogues using local Ollama.
 * Run with: npm run gen-dialogues
 */

const OLLAMA_URL = 'http://localhost:11434/api/generate';
const MODEL = 'llama3.2:3b';
const OUTPUT_PATH = path.join(process.cwd(), 'public/data/dialogues.json');

const npcSeeds = [
    {
        key: 'mom_greeting',
        name: 'Mom',
        context: 'At Pallet Town, home of Kael Voss. Kael is leaving on his journey after his father Damien disappeared 5 years ago.',
        personality: 'Caring but worried, knows world is dangerous.',
        extra: 'She hints that Damien did not just leave, but was part of something darker.'
    },
    {
        key: 'neighbor_hint',
        name: 'Neighbor Boy',
        context: 'Outside Kael house.',
        personality: 'Childish, observant.',
        extra: 'Mentioned seeing a wounded fire-type pokemon near Oak Laboratoy.'
    }
];

async function generateDialogue(seed) {
    console.log(`Generating dialogue for: ${seed.name}...`);
    try {
        const prompt = `
      You are writing a script for a dark Pokemon fangame called "Pokemon MEGA".
      Character Name: ${seed.name}
      Personality: ${seed.personality}
      Context: ${seed.context}
      Goal: ${seed.extra}
      Write ONE short, impactful dialogue line (max 30 words) for this character to say to the protagonist Kael.
      Language: Spanish.
      No introduction, just the dialogue text.
    `;

        const response = await fetch(OLLAMA_URL, {
            method: 'POST',
            body: JSON.stringify({
                model: MODEL,
                prompt: prompt,
                stream: false
            })
        });

        if (!response.ok) throw new Error('Ollama not responding');
        const data = await response.json();
        return data.response.trim().replace(/^"|"$/g, '');
    } catch (err) {
        console.warn(`Could not connect to Ollama for ${seed.name}. Using default seed text.`);
        return "Hola Kael, ten cuidado fuera."; // Fallback
    }
}

async function main() {
    const finalDialogues = {};

    for (const seed of npcSeeds) {
        const text = await generateDialogue(seed);
        finalDialogues[seed.key] = text;
    }

    // Ensure directory exists
    const dir = path.dirname(OUTPUT_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    fs.writeFileSync(OUTPUT_PATH, JSON.stringify(finalDialogues, null, 2));
    console.log(`\n✅ Dialogues saved to: ${OUTPUT_PATH}`);
}

main().catch(console.error);
