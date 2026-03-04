import { Game } from './engine/Game';
import { DialogueManager } from './engine/DialogueManager';

async function bootstrap() {
    const game = await Game.create();

    // Load dialogues + assets in parallel
    await Promise.all([
        game.loadAssets(),
        DialogueManager.load(),
    ]);

    // Start with legal disclaimer, then title / slot menu.
    const { LegalDisclaimerScene } = await import('./scenes/LegalDisclaimerScene');
    await game.start(new LegalDisclaimerScene());
}

bootstrap().catch((err) => {
    console.error('Failed to start Pokemon MEGA:', err);
});

