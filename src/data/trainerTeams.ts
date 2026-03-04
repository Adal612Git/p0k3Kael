export interface TrainerTeamMember {
    pokeId: number;
    level: number;
}

export const TRAINER_TEAM_TEMPLATES: Record<string, TrainerTeamMember[]> = {
    ace_mila: [
        { pokeId: 4, level: 10 },
        { pokeId: 60, level: 10 },
        { pokeId: 118, level: 11 },
    ],
    archon_kaelus: [
        { pokeId: 19, level: 20 },
        { pokeId: 130, level: 20 },
        { pokeId: 149, level: 21 },
        { pokeId: 248, level: 22 },
    ],
    bugboy: [
        { pokeId: 16, level: 7 },
        { pokeId: 10, level: 7 },
    ],
    canyon_warden: [
        { pokeId: 7, level: 12 },
        { pokeId: 74, level: 12 },
        { pokeId: 66, level: 13 },
    ],
    dojo_apprentice: [
        { pokeId: 4, level: 15 },
        { pokeId: 66, level: 15 },
        { pokeId: 67, level: 16 },
    ],
    dojo_master: [
        { pokeId: 7, level: 17 },
        { pokeId: 68, level: 17 },
        { pokeId: 107, level: 18 },
        { pokeId: 106, level: 18 },
    ],
    grove_scout: [
        { pokeId: 13, level: 10 },
        { pokeId: 43, level: 10 },
        { pokeId: 48, level: 11 },
    ],
    grove_twin: [
        { pokeId: 43, level: 11 },
        { pokeId: 14, level: 11 },
        { pokeId: 12, level: 12 },
    ],
    port_courier: [
        { pokeId: 129, level: 13 },
        { pokeId: 72, level: 13 },
        { pokeId: 90, level: 14 },
    ],
    rival: [
        { pokeId: 4, level: 7 },
        { pokeId: 19, level: 7 },
    ],
    ruins_sage: [
        { pokeId: 4, level: 14 },
        { pokeId: 63, level: 14 },
        { pokeId: 92, level: 15 },
    ],
    ruins_sentinel: [
        { pokeId: 7, level: 15 },
        { pokeId: 95, level: 15 },
        { pokeId: 111, level: 16 },
    ],
    scout: [
        { pokeId: 7, level: 8 },
        { pokeId: 19, level: 8 },
    ],
    shrine_oracle: [
        { pokeId: 4, level: 16 },
        { pokeId: 122, level: 16 },
        { pokeId: 131, level: 17 },
        { pokeId: 134, level: 17 },
    ],
    tower_cadet: [
        { pokeId: 43, level: 14 },
        { pokeId: 81, level: 14 },
        { pokeId: 100, level: 15 },
    ],
};

export function getTrainerTeamTemplate(trainerId: string): TrainerTeamMember[] | null {
    const team = TRAINER_TEAM_TEMPLATES[trainerId];
    if (!team || team.length <= 0) return null;
    return team.map((m) => ({ pokeId: m.pokeId, level: m.level }));
}

