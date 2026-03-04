export type Gen3MonSource = 'party' | 'pc';

export interface Gen3ImportedMon {
    pokeId: number;
    level: number;
    nickname?: string;
    source: Gen3MonSource;
    sourceIndex: number;
}

export interface Gen3ParseResult {
    mons: Gen3ImportedMon[];
    scannedParty: number;
    scannedPc: number;
    invalidEntries: number;
}

const SECTION_SIZE = 4096;
const SECTION_DATA_SIZE = 3968;
const NUM_SECTIONS = 14;
const FOOTER_SECTION_ID = 0xFF4;
const FOOTER_SIGNATURE = 0xFF8;
const FOOTER_SAVE_INDEX = 0xFFC;
const SAVE_SIGNATURE = 0x08012025;
const SLOT_SIZE = SECTION_SIZE * NUM_SECTIONS;

const PARTY_COUNT_OFFSET = 0x234;
const PARTY_DATA_OFFSET = 0x238;
const PARTY_MON_SIZE = 100;

const PC_DATA_OFFSET = 4;
const BOX_MON_SIZE = 80;
const PC_MON_COUNT = 14 * 30;

const SUBSTRUCT_ORDER: number[][] = [
    [0, 1, 2, 3], [0, 1, 3, 2], [0, 2, 1, 3], [0, 3, 1, 2], [0, 2, 3, 1], [0, 3, 2, 1],
    [1, 0, 2, 3], [1, 0, 3, 2], [2, 0, 1, 3], [3, 0, 1, 2], [2, 0, 3, 1], [3, 0, 2, 1],
    [1, 2, 0, 3], [1, 3, 0, 2], [2, 1, 0, 3], [3, 1, 0, 2], [2, 3, 0, 1], [3, 2, 0, 1],
    [1, 2, 3, 0], [1, 3, 2, 0], [2, 1, 3, 0], [3, 1, 2, 0], [2, 3, 1, 0], [3, 2, 1, 0],
];

interface SaveSlotData {
    saveIndex: number;
    sections: Uint8Array[];
}

interface DecodedBoxMon {
    pokeId: number;
    levelHint: number;
    nickname?: string;
}

export function parseGen3Save(arrayBuffer: ArrayBuffer): Gen3ParseResult {
    const bytes = new Uint8Array(arrayBuffer);
    if (bytes.length < SLOT_SIZE) {
        return { mons: [], scannedParty: 0, scannedPc: 0, invalidEntries: 0 };
    }

    const slotA = readSaveSlot(bytes, 0);
    const slotB = bytes.length >= SLOT_SIZE * 2
        ? readSaveSlot(bytes, SLOT_SIZE)
        : null;

    const best = pickBestSlot(slotA, slotB);
    if (!best) {
        return { mons: [], scannedParty: 0, scannedPc: 0, invalidEntries: 0 };
    }

    const saveBlock1 = concatSections(best.sections.slice(0, 5));
    const pcBlock = concatSections(best.sections.slice(5, 14));
    const mons: Gen3ImportedMon[] = [];
    let invalidEntries = 0;

    const partyCount = readU32(saveBlock1, PARTY_COUNT_OFFSET);
    const safePartyCount = Math.max(0, Math.min(6, partyCount));
    for (let i = 0; i < safePartyCount; i++) {
        const off = PARTY_DATA_OFFSET + i * PARTY_MON_SIZE;
        if (off + PARTY_MON_SIZE > saveBlock1.length) break;
        const parsed = parsePartyMon(saveBlock1, off);
        if (!parsed) {
            invalidEntries++;
            continue;
        }
        mons.push({
            pokeId: parsed.pokeId,
            level: parsed.levelHint,
            nickname: parsed.nickname,
            source: 'party',
            sourceIndex: i,
        });
    }

    for (let i = 0; i < PC_MON_COUNT; i++) {
        const off = PC_DATA_OFFSET + i * BOX_MON_SIZE;
        if (off + BOX_MON_SIZE > pcBlock.length) break;
        const parsed = parseBoxMon(pcBlock, off);
        if (!parsed) continue;
        mons.push({
            pokeId: parsed.pokeId,
            level: parsed.levelHint,
            nickname: parsed.nickname,
            source: 'pc',
            sourceIndex: i,
        });
    }

    return {
        mons,
        scannedParty: safePartyCount,
        scannedPc: PC_MON_COUNT,
        invalidEntries,
    };
}

function readSaveSlot(data: Uint8Array, baseOffset: number): SaveSlotData | null {
    const sections: Uint8Array[] = Array.from({ length: NUM_SECTIONS }, () => new Uint8Array(0));
    const found = new Set<number>();
    let saveIndex = -1;

    for (let i = 0; i < NUM_SECTIONS; i++) {
        const off = baseOffset + i * SECTION_SIZE;
        if (off + SECTION_SIZE > data.length) return null;
        const sectionId = readU16(data, off + FOOTER_SECTION_ID);
        const signature = readU32(data, off + FOOTER_SIGNATURE);
        const index = readU32(data, off + FOOTER_SAVE_INDEX);
        if (signature !== SAVE_SIGNATURE) continue;
        if (sectionId < 0 || sectionId >= NUM_SECTIONS) continue;
        if (found.has(sectionId)) continue;

        sections[sectionId] = data.slice(off, off + SECTION_DATA_SIZE);
        found.add(sectionId);
        if (index > saveIndex) saveIndex = index;
    }

    if (found.size < NUM_SECTIONS) return null;
    return { saveIndex, sections };
}

function pickBestSlot(a: SaveSlotData | null, b: SaveSlotData | null): SaveSlotData | null {
    if (!a) return b;
    if (!b) return a;
    return b.saveIndex > a.saveIndex ? b : a;
}

function concatSections(sections: Uint8Array[]): Uint8Array {
    const total = sections.reduce((n, s) => n + s.length, 0);
    const out = new Uint8Array(total);
    let off = 0;
    for (const s of sections) {
        out.set(s, off);
        off += s.length;
    }
    return out;
}

function parsePartyMon(block: Uint8Array, offset: number): DecodedBoxMon | null {
    const box = parseMonBase(block, offset);
    if (!box) return null;
    const level = block[offset + 84];
    const levelHint = Math.max(1, Math.min(100, level || box.levelHint));
    return { ...box, levelHint };
}

function parseBoxMon(block: Uint8Array, offset: number): DecodedBoxMon | null {
    return parseMonBase(block, offset);
}

function parseMonBase(block: Uint8Array, offset: number): DecodedBoxMon | null {
    const personality = readU32(block, offset + 0);
    const otId = readU32(block, offset + 4);
    if (personality === 0 && otId === 0) return null;

    const encrypted = block.slice(offset + 32, offset + 80);
    if (encrypted.length < 48) return null;
    const decrypted = decryptSubstructData(encrypted, personality, otId);
    const checksum = readU16(block, offset + 28);
    if (calcChecksum(decrypted) !== checksum) return null;

    const growth = getSubstruct(decrypted, personality, 0);
    const species = readU16(growth, 0);
    if (species <= 0) return null;
    const exp = readU32(growth, 4);

    const nickname = decodeNickname(block.slice(offset + 8, offset + 18));
    const levelHint = inferLevelFromExp(exp);
    return {
        pokeId: species,
        levelHint,
        nickname: nickname.length > 0 ? nickname : undefined,
    };
}

function decryptSubstructData(encrypted: Uint8Array, personality: number, otId: number): Uint8Array {
    const key = (personality ^ otId) >>> 0;
    const out = new Uint8Array(encrypted.length);
    for (let i = 0; i < encrypted.length; i += 4) {
        const enc = readU32(encrypted, i);
        writeU32(out, i, enc ^ key);
    }
    return out;
}

function getSubstruct(decrypted: Uint8Array, personality: number, logicalIndex: number): Uint8Array {
    const order = SUBSTRUCT_ORDER[personality % 24];
    const physical = order.indexOf(logicalIndex);
    const off = Math.max(0, physical) * 12;
    return decrypted.slice(off, off + 12);
}

function calcChecksum(decrypted: Uint8Array): number {
    let sum = 0;
    for (let i = 0; i < decrypted.length; i += 2) {
        sum = (sum + readU16(decrypted, i)) & 0xFFFF;
    }
    return sum;
}

function inferLevelFromExp(exp: number): number {
    if (!Number.isFinite(exp) || exp <= 0) return 1;
    const rough = Math.floor(Math.cbrt(exp));
    return Math.max(1, Math.min(100, rough));
}

function decodeNickname(raw: Uint8Array): string {
    const chars: string[] = [];
    for (let i = 0; i < raw.length; i++) {
        const b = raw[i];
        if (b === 0xFF || b === 0x00) break;
        chars.push(gen3CharToAscii(b));
    }
    return chars.join('').replace(/\s+/g, ' ').trim();
}

function gen3CharToAscii(byte: number): string {
    if (byte >= 0xA1 && byte <= 0xAA) return String(byte - 0xA1);
    if (byte >= 0xBB && byte <= 0xD4) return String.fromCharCode(65 + (byte - 0xBB));
    if (byte >= 0xD5 && byte <= 0xEE) return String.fromCharCode(97 + (byte - 0xD5));
    if (byte === 0x00) return '';
    if (byte === 0x7F) return ' ';
    if (byte === 0xAB) return '!';
    if (byte === 0xAC) return '?';
    if (byte === 0xAD) return '.';
    if (byte === 0xAE) return '-';
    return '?';
}

function readU16(data: Uint8Array, offset: number): number {
    if (offset + 2 > data.length) return 0;
    return data[offset] | (data[offset + 1] << 8);
}

function readU32(data: Uint8Array, offset: number): number {
    if (offset + 4 > data.length) return 0;
    return (
        (data[offset]) |
        (data[offset + 1] << 8) |
        (data[offset + 2] << 16) |
        (data[offset + 3] << 24)
    ) >>> 0;
}

function writeU32(data: Uint8Array, offset: number, value: number): void {
    data[offset] = value & 0xFF;
    data[offset + 1] = (value >>> 8) & 0xFF;
    data[offset + 2] = (value >>> 16) & 0xFF;
    data[offset + 3] = (value >>> 24) & 0xFF;
}
