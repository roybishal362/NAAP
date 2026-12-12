import type { FieldKey } from '../lib/vocab.ts';
import type { Feature } from '../lib/requirements.ts';

export declare const GARMENT_WORDS: Record<string, string[]>;
export declare const GARMENT_KEYS: string[];
export declare const FIELD_WORDS: Record<FieldKey, string>;
export declare const MEASURE: Record<string, FieldKey[]>;
export declare const REQUIRED_COUNT: Record<string, number>;
export declare const DESIGN: Record<string, Feature[]>;
export declare const ASK_DESIGN: Record<string, Feature[]>;
export declare const OPTIONS: { [K in Feature]?: Record<string, string> };
export declare function designFor(garment: string | undefined): Feature[];
export declare function measureFor(garment: string | undefined): FieldKey[];
export declare function requiredFor(garment: string | undefined): FieldKey[];
export declare function askDesignFor(garment: string | undefined): Feature[];
export declare function garmentKey(word: string | undefined | null): string | undefined;
export declare function garmentHeard(key: string, text: string): boolean;
