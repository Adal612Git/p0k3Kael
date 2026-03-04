export interface QuestObjectiveDef {
    id: string;
    text: string;
    eventId: string;
}

export interface QuestDef {
    id: string;
    title: string;
    description: string;
    objectives: QuestObjectiveDef[];
    autoStart?: boolean;
    requiresQuestCompleted?: string;
    startEventId?: string;
    reward?: QuestRewardDef;
}

export interface QuestRuntimeState {
    started: boolean;
    currentObjective: number;
    completed: boolean;
    completedAt: number;
}

export interface QuestUpdate {
    type: 'started' | 'objective' | 'completed' | 'reward';
    questId: string;
    title: string;
    text: string;
}

export interface QuestRewardDef {
    xp?: number;
    credits?: number;
    items?: Record<string, number>;
    healParty?: boolean;
    unlockEvent?: string;
    message?: string;
}

export interface QuestObjectiveEntry {
    id: string;
    text: string;
    done: boolean;
}

export interface QuestJournalEntry {
    id: string;
    title: string;
    description: string;
    started: boolean;
    completed: boolean;
    currentObjectiveText: string;
    objectives: QuestObjectiveEntry[];
}

export type QuestStateMap = Record<string, QuestRuntimeState>;

const QUESTS: QuestDef[] = [
    {
        id: 'kael_intro',
        title: 'Primer Paso',
        description: 'Alinea briefing inicial con Lina y activa tu salida operativa.',
        autoStart: true,
        objectives: [
            { id: 'speak_lina', text: 'Habla con Lina en Pallet Town para recibir contexto de mision.', eventId: 'talk_npc_mom' },
        ],
        reward: {
            xp: 14,
            healParty: true,
            items: { potion: 1 },
            message: 'Lina te ayuda a reagrupar al equipo.',
        },
    },
    {
        id: 'lab_visit',
        title: 'Notas de Campo',
        description: 'Sincroniza datos de campo con el laboratorio para habilitar rutas posteriores.',
        requiresQuestCompleted: 'kael_intro',
        objectives: [
            { id: 'visit_lab', text: 'Llega al laboratorio Ilex.', eventId: 'visit_map_ilex_lab' },
            { id: 'talk_assistant', text: 'Habla con Asistente Vea para registrar estado de campo.', eventId: 'talk_npc_lab_assist' },
        ],
        reward: {
            xp: 20,
            credits: 80,
            items: { pokeball: 1 },
            message: 'Recibiste apoyo de investigacion del laboratorio.',
        },
    },
    {
        id: 'route_trial',
        title: 'Prueba de Ruta',
        description: 'Supera el filtro tactico de Ruta Norte para entrar a fases superiores.',
        requiresQuestCompleted: 'lab_visit',
        objectives: [
            { id: 'visit_route', text: 'Explora la Ruta Norte y valida controles de campo.', eventId: 'visit_map_route_north' },
            { id: 'defeat_scout', text: 'Derrota al Scout Reo para desbloquear paso oficial.', eventId: 'defeat_trainer_scout' },
        ],
        reward: {
            xp: 32,
            credits: 110,
            unlockEvent: 'pass_route_lakeside',
            items: { potion: 1 },
            message: 'Tu pase de ruta fue validado.',
        },
    },
    {
        id: 'clinic_check',
        title: 'Control Medico',
        description: 'Asegura estabilidad del equipo antes del tramo de riesgo medio.',
        requiresQuestCompleted: 'route_trial',
        objectives: [
            { id: 'visit_clinic', text: 'Entra a la clinica del campo.', eventId: 'visit_map_field_clinic' },
            { id: 'talk_nurse', text: 'Habla con Nurse Aya para cerrar chequeo de equipo.', eventId: 'talk_npc_nurse_clinic' },
        ],
        reward: {
            xp: 18,
            healParty: true,
            credits: 60,
            items: { pokeball: 2 },
            message: 'Chequeo clinico completo.',
        },
    },
    {
        id: 'home_ledger',
        title: 'Bitacora Familiar',
        description: 'Comparte avances con tu circulo cercano para consolidar el plan.',
        requiresQuestCompleted: 'route_trial',
        startEventId: 'talk_npc_brother',
        objectives: [
            { id: 'talk_brother', text: 'Habla con Niko en casa.', eventId: 'talk_npc_brother' },
            { id: 'talk_officer', text: 'Reporta al Oficial Taren en Pallet Town.', eventId: 'talk_npc_briefing_officer' },
        ],
        reward: {
            xp: 26,
            credits: 95,
            items: { pokeball: 2 },
            message: 'La bitacora local quedo actualizada con tu progreso.',
        },
    },
    {
        id: 'supply_run',
        title: 'Linea de Suministros',
        description: 'Conecta con la tienda local para mantener una reserva operativa minima.',
        requiresQuestCompleted: 'kael_intro',
        startEventId: 'talk_npc_merchant',
        objectives: [
            { id: 'talk_merchant', text: 'Habla con el Mercader de Pallet Town.', eventId: 'talk_npc_merchant' },
            { id: 'buy_item', text: 'Compra al menos un objeto en la tienda.', eventId: 'buy_any_item' },
        ],
        reward: {
            xp: 18,
            credits: 75,
            items: { potion: 1, pokeball: 1 },
            message: 'Cadena de suministros inicial completada.',
        },
    },
    {
        id: 'route_field_briefing',
        title: 'Briefing de Ruta',
        description: 'Consolida protocolo basico de exploracion en Ruta Norte para reducir errores operativos.',
        requiresQuestCompleted: 'route_trial',
        startEventId: 'talk_npc_route_instructor',
        objectives: [
            { id: 'talk_instructor', text: 'Habla con Instructor Ren en Ruta Norte.', eventId: 'talk_npc_route_instructor' },
            { id: 'talk_camper', text: 'Habla con Eli, el campista de Ruta Norte.', eventId: 'talk_npc_camper' },
            { id: 'talk_hiker', text: 'Habla con Rudo, el hiker de Ruta Norte.', eventId: 'talk_npc_hiker' },
        ],
        reward: {
            xp: 24,
            credits: 90,
            items: { potion: 1, pokeball: 1 },
            message: 'Briefing de ruta cerrado. Tu lectura de terreno mejora.',
        },
    },
    {
        id: 'lakeside_clearance',
        title: 'Paso al Canon',
        description: 'Consolida lectura de mapa en lago y canon para abrir sector de ruinas.',
        requiresQuestCompleted: 'clinic_check',
        objectives: [
            { id: 'visit_lakeside', text: 'Llega a la ruta lakeside.', eventId: 'visit_map_route_lakeside' },
            { id: 'defeat_ace', text: 'Derrota a Ace Mila.', eventId: 'defeat_trainer_ace_mila' },
            { id: 'visit_canyon', text: 'Cruza al Canon Norte.', eventId: 'visit_map_route_canyon' },
            { id: 'defeat_warden', text: 'Derrota al Warden Sol en el Canon Norte.', eventId: 'defeat_trainer_canyon_warden' },
        ],
        reward: {
            xp: 44,
            credits: 140,
            unlockEvent: 'pass_route_canyon',
            items: { super_potion: 1 },
            message: 'Desbloqueaste el pase del Canon Norte.',
        },
    },
    {
        id: 'ruins_recon',
        title: 'Reconocimiento de Ruinas',
        description: 'Limpia resistencias de campo y entrega reporte para abrir Santuario.',
        requiresQuestCompleted: 'lakeside_clearance',
        objectives: [
            { id: 'visit_ruins', text: 'Llega a la Ruta de Ruinas.', eventId: 'visit_map_route_ruins' },
            { id: 'defeat_sage', text: 'Derrota a Sage Orik.', eventId: 'defeat_trainer_ruins_sage' },
            { id: 'defeat_sentinel', text: 'Derrota a Sentinel Voss.', eventId: 'defeat_trainer_ruins_sentinel' },
            { id: 'report_archivist', text: 'Reporta a Archivista Lyra.', eventId: 'talk_npc_archivist' },
        ],
        reward: {
            xp: 62,
            credits: 220,
            unlockEvent: 'pass_ruins_depth',
            items: { super_potion: 2, pokeball: 2 },
            message: 'Lyra desbloqueo el sello del santuario.',
        },
    },
    {
        id: 'lake_ledger',
        title: 'Registro del Lago',
        description: 'Completa entrevistas de campo para mejorar rutas tacticas del lago.',
        requiresQuestCompleted: 'lakeside_clearance',
        startEventId: 'talk_npc_angler',
        objectives: [
            { id: 'talk_angler', text: 'Habla con Dane en la zona lakeside.', eventId: 'talk_npc_angler' },
            { id: 'talk_runner', text: 'Habla con Dara en Ruta Norte.', eventId: 'talk_npc_quest_runner' },
        ],
        reward: {
            xp: 30,
            credits: 120,
            items: { super_potion: 1, pokeball: 1 },
            message: 'Datos del lago consolidados. La ruta queda mejor documentada.',
        },
    },
    {
        id: 'grove_patrol',
        title: 'Patrulla del Bosque',
        description: 'Valida la nueva senda de Moss Grove y documenta riesgos de fauna.',
        requiresQuestCompleted: 'route_trial',
        startEventId: 'visit_map_moss_grove',
        objectives: [
            { id: 'visit_grove', text: 'Llega a Moss Grove desde Ruta Norte.', eventId: 'visit_map_moss_grove' },
            { id: 'talk_ranger', text: 'Habla con Ranger Sio para recibir instrucciones de patrulla.', eventId: 'talk_npc_grove_ranger' },
            { id: 'defeat_scout', text: 'Derrota a Scout Venn y confirma la seguridad de sendero.', eventId: 'defeat_trainer_grove_scout' },
        ],
        reward: {
            xp: 38,
            credits: 130,
            items: { great_ball: 2, super_potion: 1 },
            message: 'Patrulla del bosque completada. Se habilitan reportes avanzados de fauna.',
        },
    },
    {
        id: 'dock_manifest',
        title: 'Manifiesto del Puerto',
        description: 'Ordena el flujo logistico de Tide Port para habilitar soporte medico.',
        requiresQuestCompleted: 'lakeside_clearance',
        startEventId: 'visit_map_tide_port',
        objectives: [
            { id: 'visit_port', text: 'Llega a Tide Port desde la zona del lago.', eventId: 'visit_map_tide_port' },
            { id: 'talk_dockmaster', text: 'Habla con Dockmaster Rei para revisar el manifiesto.', eventId: 'talk_npc_port_dockmaster' },
            { id: 'talk_mechanic', text: 'Coordina el cierre tecnico con Mecanica Asha.', eventId: 'talk_npc_port_mechanic' },
        ],
        reward: {
            xp: 42,
            credits: 160,
            items: { ultra_ball: 1, super_potion: 1 },
            unlockEvent: 'dock_manifest_done',
            message: 'Manifiesto del puerto cerrado. El ferry medico queda disponible.',
        },
    },
    {
        id: 'tower_calibration',
        title: 'Calibracion de Torre',
        description: 'Activa la red de señal del canon para habilitar enlaces tacticos avanzados.',
        requiresQuestCompleted: 'lakeside_clearance',
        startEventId: 'visit_map_signal_tower',
        objectives: [
            { id: 'visit_tower', text: 'Ingresa a Signal Tower en el Canon Norte.', eventId: 'visit_map_signal_tower' },
            { id: 'talk_operator', text: 'Habla con la Operadora Nera.', eventId: 'talk_npc_tower_operator' },
            { id: 'defeat_cadet', text: 'Derrota al Cadete Flux para validar estabilidad.', eventId: 'defeat_trainer_tower_cadet' },
            { id: 'report_researcher', text: 'Reporta resultados con Noe en el canon.', eventId: 'talk_npc_canyon_researcher' },
        ],
        reward: {
            xp: 40,
            credits: 150,
            items: { great_ball: 1, super_potion: 1 },
            unlockEvent: 'tower_signal_calibrated',
            message: 'Signal Tower calibrada. Se habilitan rutas de precision.',
        },
    },
    {
        id: 'northline_sparring',
        title: 'Sparring del Norte',
        description: 'Completa una escalera de combate entre bosque, ruta y puerto para afinar ritmo tactico.',
        requiresQuestCompleted: 'route_field_briefing',
        startEventId: 'defeat_trainer_bugboy',
        objectives: [
            { id: 'defeat_bugboy', text: 'Derrota a Beni en Ruta Norte.', eventId: 'defeat_trainer_bugboy' },
            { id: 'defeat_twin', text: 'Derrota a Twin Leda en Moss Grove.', eventId: 'defeat_trainer_grove_twin' },
            { id: 'defeat_courier', text: 'Derrota a Courier Galo en Tide Port.', eventId: 'defeat_trainer_port_courier' },
        ],
        reward: {
            xp: 52,
            credits: 200,
            items: { great_ball: 2, super_potion: 1 },
            message: 'Escalera de sparring completada. Tu equipo gano consistencia.',
        },
    },
    {
        id: 'courier_chain',
        title: 'Cadena de Mensajeria',
        description: 'Conecta coordinacion de pueblo y puerto para acelerar suministros.',
        requiresQuestCompleted: 'dock_manifest',
        startEventId: 'talk_npc_save_clerk',
        objectives: [
            { id: 'talk_clerk', text: 'Habla con Mara, la encargada de guardado en Pallet Town.', eventId: 'talk_npc_save_clerk' },
            { id: 'talk_courier', text: 'Regresa a Tide Port y habla con Courier Galo.', eventId: 'talk_npc_port_courier' },
            { id: 'buy_ball', text: 'Compra al menos una Super Ball para cerrar el protocolo.', eventId: 'buy_item_great_ball' },
        ],
        reward: {
            xp: 35,
            credits: 150,
            items: { great_ball: 2, pokeball: 2 },
            message: 'Cadena de mensajeria estabilizada.',
        },
    },
    {
        id: 'dojo_trials',
        title: 'Pruebas del Dojo',
        description: 'Supera las pruebas del Dojo Ceniza para reforzar control tactico de late-mid game.',
        requiresQuestCompleted: 'tower_calibration',
        startEventId: 'visit_map_ashen_dojo',
        objectives: [
            { id: 'visit_dojo', text: 'Ingresa al Ashen Dojo desde Ruta de Ruinas.', eventId: 'visit_map_ashen_dojo' },
            { id: 'defeat_apprentice', text: 'Derrota al Aprendiz Kio.', eventId: 'defeat_trainer_dojo_apprentice' },
            { id: 'defeat_master', text: 'Derrota a la Maestra Ryn.', eventId: 'defeat_trainer_dojo_master' },
            { id: 'talk_medic', text: 'Habla con la Medica del Dojo para cerrar protocolo.', eventId: 'talk_npc_dojo_medic' },
        ],
        reward: {
            xp: 54,
            credits: 220,
            items: { full_restore: 1, ultra_ball: 1 },
            healParty: true,
            unlockEvent: 'dojo_trials_done',
            message: 'Pruebas del dojo superadas. Tu equipo sale reforzado.',
        },
    },
    {
        id: 'grove_relic_link',
        title: 'Enlace de Reliquias',
        description: 'Cruza informacion entre ruinas y bosque para ubicar patrones antiguos.',
        requiresQuestCompleted: 'ruins_recon',
        startEventId: 'talk_npc_relic_hunter',
        objectives: [
            { id: 'talk_hunter', text: 'Habla con Bran, el cazador de reliquias en Ruinas.', eventId: 'talk_npc_relic_hunter' },
            { id: 'talk_scholar', text: 'Consulta a Scholar Mirel en Moss Grove.', eventId: 'talk_npc_grove_scholar' },
        ],
        reward: {
            xp: 46,
            credits: 180,
            items: { rare_candy: 1, super_potion: 1 },
            message: 'Los registros de reliquias fueron sincronizados.',
        },
    },
    {
        id: 'medic_roundtrip',
        title: 'Ronda Medica',
        description: 'Coordina nodos de curacion entre puerto, pueblo y dojo para estabilizar emergencias.',
        requiresQuestCompleted: 'dock_manifest',
        startEventId: 'talk_npc_port_medic',
        objectives: [
            { id: 'talk_port_medic', text: 'Habla con Medica Soli en Tide Port.', eventId: 'talk_npc_port_medic' },
            { id: 'talk_healer', text: 'Habla con Nurse Aya en Pallet Town.', eventId: 'talk_npc_healer' },
            { id: 'talk_dojo_medic', text: 'Habla con la Medica Sae en Ashen Dojo.', eventId: 'talk_npc_dojo_medic' },
        ],
        reward: {
            xp: 34,
            credits: 145,
            items: { antidote: 2, revive: 1 },
            message: 'Ronda medica completada. La red de soporte queda sincronizada.',
        },
    },
    {
        id: 'ruins_signal_bridge',
        title: 'Puente de Senal',
        description: 'Cruza reportes entre ruinas, santuario y torre para mapear interferencias antiguas.',
        requiresQuestCompleted: 'ruins_recon',
        startEventId: 'talk_npc_ruins_scout',
        objectives: [
            { id: 'talk_ruins_scout', text: 'Habla con Nia en Ruta de Ruinas.', eventId: 'talk_npc_ruins_scout' },
            { id: 'talk_acolyte', text: 'Habla con el Acolito Zen en el Santuario.', eventId: 'talk_npc_shrine_acolyte' },
            { id: 'talk_tower_analyst', text: 'Consulta a Analista Eon en Signal Tower.', eventId: 'talk_npc_tower_analyst' },
        ],
        reward: {
            xp: 40,
            credits: 170,
            items: { rare_candy: 1, great_ball: 1 },
            message: 'Puente de senal completado. Se depuraron patrones de interferencia.',
        },
    },
    {
        id: 'shrine_entry',
        title: 'Sello del Santuario',
        description: 'Activa enlace interno del santuario y prepara la prueba final.',
        requiresQuestCompleted: 'ruins_recon',
        objectives: [
            { id: 'visit_shrine', text: 'Entra al Santuario de Ruinas.', eventId: 'visit_map_ruins_shrine' },
            { id: 'talk_keeper', text: 'Habla con Keeper Elun.', eventId: 'talk_npc_shrine_keeper' },
        ],
        reward: {
            xp: 36,
            credits: 160,
            healParty: true,
            items: { super_potion: 1 },
            message: 'El santuario restauro por completo a tu equipo.',
        },
    },
    {
        id: 'shrine_trial',
        title: 'Prueba del Oraculo',
        description: 'Supera evaluacion completa del Santuario para liberar acceso a Cumbre.',
        requiresQuestCompleted: 'shrine_entry',
        objectives: [
            { id: 'defeat_oracle', text: 'Derrota a Oracle Nyx en el Santuario.', eventId: 'defeat_trainer_shrine_oracle' },
        ],
        reward: {
            xp: 58,
            credits: 260,
            items: { super_potion: 2, pokeball: 2 },
            unlockEvent: 'shrine_trial_done',
            message: 'La prueba del Santuario fue superada.',
        },
    },
    {
        id: 'summit_finale',
        title: 'Cumbre de Cierre',
        description: 'Ejecuta cierre total de la expedicion y confirma estabilidad regional.',
        requiresQuestCompleted: 'shrine_trial',
        objectives: [
            { id: 'visit_summit', text: 'Llega a la Cumbre Final.', eventId: 'visit_map_final_summit' },
            { id: 'defeat_archon', text: 'Derrota a Archon Kaelus.', eventId: 'defeat_trainer_archon_kaelus' },
        ],
        reward: {
            xp: 88,
            credits: 420,
            items: { super_potion: 3, pokeball: 3 },
            healParty: true,
            unlockEvent: 'game_completed',
            message: 'Expedicion completada. El registro central confirma tu victoria.',
        },
    },
    {
        id: 'regional_relay',
        title: 'Rele Regional',
        description: 'Sincroniza laboratorio, puerto y torre para cerrar la red tecnica de Loto.',
        requiresQuestCompleted: 'summit_finale',
        startEventId: 'talk_npc_tower_operator',
        objectives: [
            { id: 'talk_operator', text: 'Habla con Operadora Nera en Signal Tower.', eventId: 'talk_npc_tower_operator' },
            { id: 'talk_mechanic', text: 'Coordina con Mecanica Asha en Tide Port.', eventId: 'talk_npc_port_mechanic' },
            { id: 'talk_lab', text: 'Confirma enlace final con Asistente Vea en laboratorio.', eventId: 'talk_npc_lab_assist' },
        ],
        reward: {
            xp: 66,
            credits: 330,
            items: { ultra_ball: 2, link_cable: 1 },
            message: 'Red regional sincronizada de extremo a extremo.',
        },
    },
    {
        id: 'postgame_liaison',
        title: 'Enlace Regional',
        description: 'Consolida acuerdos entre cumbre, pueblo y puerto tras la operacion final.',
        requiresQuestCompleted: 'summit_finale',
        startEventId: 'talk_npc_summit_herald',
        objectives: [
            { id: 'talk_herald', text: 'Habla con Heraldo Iris en la Cumbre Final.', eventId: 'talk_npc_summit_herald' },
            { id: 'talk_lina', text: 'Vuelve a casa y reporta a Lina.', eventId: 'talk_npc_mom_house' },
            { id: 'talk_dockmaster', text: 'Cierra el enlace con Dockmaster Rei en Tide Port.', eventId: 'talk_npc_port_dockmaster' },
        ],
        reward: {
            xp: 60,
            credits: 300,
            items: { ultra_ball: 3, full_restore: 1 },
            message: 'La red regional queda estabilizada bajo tu coordinacion.',
        },
    },
];

const QUESTS_BY_ID = new Map<string, QuestDef>(QUESTS.map((q) => [q.id, q]));

export class QuestManager {
    static ensureState(events: Record<string, boolean>, quests: QuestStateMap): void {
        for (const def of QUESTS) {
            if (!quests[def.id]) {
                quests[def.id] = {
                    started: false,
                    currentObjective: 0,
                    completed: false,
                    completedAt: 0,
                };
            }
        }

        for (const def of QUESTS) {
            const state = quests[def.id];
            if (!state.started && this._canStart(def, quests, events)) {
                if (def.autoStart || def.requiresQuestCompleted || def.startEventId) {
                    state.started = true;
                }
            }
        }

        this._fastForwardFromEvents(events, quests);
    }

    static applyEvent(eventId: string, events: Record<string, boolean>, quests: QuestStateMap): QuestUpdate[] {
        if (!eventId) return [];
        events[eventId] = true;
        const updates: QuestUpdate[] = [];

        this.ensureState(events, quests);

        let madeProgress = true;
        while (madeProgress) {
            madeProgress = false;

            for (const def of QUESTS) {
                const state = quests[def.id];

                if (!state.started && this._canStart(def, quests, events)) {
                    state.started = true;
                    updates.push({
                        type: 'started',
                        questId: def.id,
                        title: def.title,
                        text: `Nueva mision: ${def.title}`,
                    });
                    madeProgress = true;
                }

                if (!state.started || state.completed) continue;

                while (state.currentObjective < def.objectives.length) {
                    const objective = def.objectives[state.currentObjective];
                    if (!events[objective.eventId]) break;

                    state.currentObjective += 1;
                    updates.push({
                        type: 'objective',
                        questId: def.id,
                        title: def.title,
                        text: objective.text,
                    });
                    madeProgress = true;
                }

                if (!state.completed && state.currentObjective >= def.objectives.length) {
                    state.completed = true;
                    state.completedAt = Date.now();
                    updates.push({
                        type: 'completed',
                        questId: def.id,
                        title: def.title,
                        text: `Mision completada: ${def.title}`,
                    });
                    madeProgress = true;
                }
            }
        }

        return updates;
    }

    static getJournal(events: Record<string, boolean>, quests: QuestStateMap): QuestJournalEntry[] {
        this.ensureState(events, quests);
        return QUESTS.map((def) => {
            const state = quests[def.id];
            const objectives = def.objectives.map((obj, idx) => ({
                id: obj.id,
                text: obj.text,
                done: idx < state.currentObjective || state.completed,
            }));
            const currentObjective = def.objectives[state.currentObjective];
            return {
                id: def.id,
                title: def.title,
                description: def.description,
                started: state.started,
                completed: state.completed,
                currentObjectiveText: state.completed
                    ? 'Completada'
                    : (currentObjective?.text ?? 'Sin objetivo activo'),
                objectives,
            };
        });
    }

    static getActiveQuestSummary(
        events: Record<string, boolean>,
        quests: QuestStateMap,
    ): { title: string; objective: string } | null {
        const journal = this.getJournal(events, quests);
        const active = journal.find((q) => q.started && !q.completed);
        if (!active) return null;
        return { title: active.title, objective: active.currentObjectiveText };
    }

    static isKnownQuest(questId: string): boolean {
        return QUESTS_BY_ID.has(questId);
    }

    static getQuestTitle(questId: string): string {
        const quest = QUESTS_BY_ID.get(questId);
        return quest?.title ?? questId;
    }

    static getRewardForQuest(questId: string): QuestRewardDef | null {
        return QUESTS_BY_ID.get(questId)?.reward ?? null;
    }

    private static _canStart(def: QuestDef, quests: QuestStateMap, events: Record<string, boolean>): boolean {
        if (def.requiresQuestCompleted) {
            const required = quests[def.requiresQuestCompleted];
            if (!required?.completed) return false;
        }
        if (def.startEventId && !events[def.startEventId]) {
            return false;
        }
        return true;
    }

    private static _fastForwardFromEvents(events: Record<string, boolean>, quests: QuestStateMap): void {
        for (const def of QUESTS) {
            const state = quests[def.id];
            if (!state.started) continue;

            let idx = 0;
            while (idx < def.objectives.length) {
                if (!events[def.objectives[idx].eventId]) break;
                idx++;
            }

            state.currentObjective = Math.max(state.currentObjective, idx);
            if (state.currentObjective >= def.objectives.length) {
                state.completed = true;
                if (!state.completedAt) state.completedAt = Date.now();
            }
        }
    }
}
