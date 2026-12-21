import { randomInt } from 'node:crypto';

// Eight random capital letters; omit I and O for legibility.
export const activationCodeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export function generateTeacherActivationCode(): string {
  return Array.from({ length: 8 }, () => activationCodeAlphabet[randomInt(activationCodeAlphabet.length)]).join('');
}