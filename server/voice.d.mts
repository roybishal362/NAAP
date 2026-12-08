import type { IncomingMessage, ServerResponse } from 'node:http';
export const voiceApi: (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void;
export function voiceMiddleware(): typeof voiceApi;
export function aiMiddleware(): typeof voiceApi;
export const aiApi: typeof voiceApi;
