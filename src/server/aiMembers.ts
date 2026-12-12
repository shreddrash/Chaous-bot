import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';
import type { MemberRecord } from '../shared/types.ts';

interface GeneratedAiProfile {
  displayName: string;
  username: string;
  roleLabel: string;
  introLine: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured in Settings -> Secrets. Add your Gemini API key to generate AI members with /start.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeUsername(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, '')
    .slice(0, 24);
  return cleaned || `chaos_${crypto.randomBytes(2).toString('hex')}`;
}

export async function generateAiSquadMembers(
  guildName: string,
  count: number,
  existingUsernames: string[]
): Promise<MemberRecord[]> {
  const clamped = Math.max(1, Math.min(10, Math.floor(count)));
  const ai = getGeminiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Generate ${clamped} harmless, friendly fictional Discord community/roleplay member profiles for the server "${guildName}" (CHAOS FAMILY / SAHP gaming crew). Avoid duplicating these existing usernames: ${existingUsernames
      .slice(0, 25)
      .join(', ') || 'none'}. Keep all names family-friendly, creative, and safe.`,
    config: {
      systemInstruction:
        'You create safe, fictional, non-harmful Discord gaming community character profiles for testing and roleplay rosters.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            displayName: {
              type: Type.STRING,
              description:
                'Short readable server display name or nickname (2-24 chars).',
            },
            username: {
              type: Type.STRING,
              description:
                'Lowercase Discord-style handle using letters, numbers, or underscores.',
            },
            roleLabel: {
              type: Type.STRING,
              description:
                'Harmless role title such as Highway Patrol, Cadet, Scout, or Crew.',
            },
            introLine: {
              type: Type.STRING,
              description:
                'One short friendly greeting line (under 90 characters).',
            },
          },
          required: ['displayName', 'username', 'roleLabel', 'introLine'],
        },
      },
    },
  });

  const rawJson = (response.text ?? '[]').trim();
  let parsed: GeneratedAiProfile[];
  try {
    parsed = JSON.parse(rawJson) as GeneratedAiProfile[];
  } catch {
    throw new Error('AI returned an invalid profile format. Please try again.');
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('AI did not return any member profiles. Please try again.');
  }

  return parsed.slice(0, clamped).map((item) => {
    const cleanDisplay =
      (item.displayName || 'SAHP Trooper').trim().slice(0, 32) || 'SAHP Trooper';
    const cleanUser = sanitizeUsername(item.username || cleanDisplay);
    const idSuffix = crypto.randomInt(100000, 999999);
    return {
      userId: `ai-${Date.now()}-${idSuffix}`,
      username: cleanUser,
      globalName: cleanDisplay,
      nickname: cleanDisplay,
      displayName: cleanDisplay,
      isBot: false,
      isAiVirtual: true,
      introLine: (item.introLine || 'Reporting in safely for CHAOS FAMILY.')
        .trim()
        .slice(0, 120),
      manageable: true,
      highestRole: `AI · ${(item.roleLabel || 'Squad').trim().slice(0, 24)}`,
      highestRolePosition: 1,
      avatarUrl: null,
    };
  });
}
