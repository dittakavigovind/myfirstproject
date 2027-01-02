const mongoose = require('mongoose');
const UserMemory = require('./src/models/UserMemory');
const ConsultationSummary = require('./src/models/ConsultationSummary');
require('dotenv').config();
const { OpenAI } = require('openai');
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

async function run() {
    await mongoose.connect(process.env.MONGO_URI);
    const userId = '6999e4c5f469fd0ea1d87c50';

    const existingMemory = await UserMemory.findOne({ userId });
    const sessionSummaryDoc = await ConsultationSummary.findOne({ userId }).sort({ createdAt: -1 });

    if (!existingMemory || !sessionSummaryDoc) {
        console.log('Missing memory or summary');
        process.exit();
    }

    const sessionSummary = sessionSummaryDoc.toObject();

    let memoryContext = 'No existing user memory. This is the users first session.';
    if (existingMemory && existingMemory.overallSummary) {
        memoryContext = `EXISTING USER MEMORY:
Overall Summary: ${existingMemory.overallSummary}
Themes: ${existingMemory.themes?.join(', ') || 'None'}
Frequent Questions: ${existingMemory.frequentQuestions?.join(', ') || 'None'}
Important Guidance: ${existingMemory.importantGuidance?.join(', ') || 'None'}
Consultation Count: ${existingMemory.consultationCount || 0}
Last Consultation: ${existingMemory.lastConsultationDate || 'Unknown'}
Previous Opening Prompts: ${existingMemory.conversationTips?.openingQuestions?.join(' | ') || 'None'}
Previous Follow-up Areas: ${existingMemory.conversationTips?.followUpAreas?.join(' | ') || 'None'}
Previous Reminders: ${existingMemory.conversationTips?.reminders?.join(' | ') || 'None'}`;
    }

    const mergeResponse = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
            {
                role: 'system',
                content: `You are an AI assistant preparing a continuous User Memory and PRIVATE PRE-SESSION BRIEFING NOTES for the ASTROLOGER (NOT for the user).
You are given the EXISTING USER MEMORY and the newly generated LATEST SESSION SUMMARY.
Your task is to:
1. Synthesize the user's ongoing journey into a concise third-person 'overallSummary' (e.g., "The user is navigating...").
2. Extract 'themes' by merging new topics without duplicating existing ones.
3. Preserve and update 'frequentQuestions' and 'importantGuidance' arrays based on recurring user questions and historically important guidance. Prioritize recent developments without losing critical historical context.
4. Generate fresh 'conversationTips' written STRICTLY FOR THE ASTROLOGER to guide their NEXT session with this user.

CRITICAL PERSPECTIVE RULES FOR conversationTips:
- Audience: The ASTROLOGER reading private coaching notes BEFORE/DURING the session. NEVER the user!
- Voice: Use concise imperative coaching phrasing directed at the astrologer (e.g., "Ask the user...", "Check whether...", "Follow up on...", "Acknowledge...", "Avoid repeating...").
- FORBIDDEN: NEVER write from the user's first-person perspective! NEVER use "I", "me", or "my" referring to the user. NEVER write questions a user would ask the astrologer.
- Total combined items across openingQuestions, followUpAreas, and reminders MUST be at most 5 short, scannable, actionable tips.
- Focus on what changed in the latest session and what still needs follow-up.

Do NOT endlessly concatenate strings. Replace old tips entirely with fresh, dynamic astrologer-facing recommendations.`
            },
            {
                role: 'user',
                content: `[EXISTING MEMORY]\n${memoryContext}\n\n[LATEST SESSION SUMMARY]\n${JSON.stringify(sessionSummary, null, 2)}`
            }
        ],
        response_format: {
            type: 'json_schema',
            json_schema: {
                name: 'memory_update',
                strict: true,
                schema: {
                    type: 'object',
                    properties: {
                        overallSummary: { type: 'string' },
                        themes: { type: 'array', items: { type: 'string' } },
                        frequentQuestions: { type: 'array', items: { type: 'string' } },
                        importantGuidance: { type: 'array', items: { type: 'string' } },
                        conversationTips: {
                            type: 'object',
                            properties: {
                                openingQuestions: { type: 'array', items: { type: 'string' } },
                                followUpAreas: { type: 'array', items: { type: 'string' } },
                                reminders: { type: 'array', items: { type: 'string' } }
                            },
                            required: ['openingQuestions', 'followUpAreas', 'reminders'],
                            additionalProperties: false
                        }
                    },
                    required: ['overallSummary', 'themes', 'frequentQuestions', 'importantGuidance', 'conversationTips'],
                    additionalProperties: false
                }
            }
        }
    });

    const memoryUpdate = JSON.parse(mergeResponse.choices[0].message.content);

    existingMemory.overallSummary = memoryUpdate.overallSummary;
    existingMemory.themes = memoryUpdate.themes;
    existingMemory.frequentQuestions = memoryUpdate.frequentQuestions;
    existingMemory.importantGuidance = memoryUpdate.importantGuidance;
    existingMemory.conversationTips = {
        openingQuestions: memoryUpdate.conversationTips.openingQuestions,
        followUpAreas: memoryUpdate.conversationTips.followUpAreas,
        reminders: memoryUpdate.conversationTips.reminders
    };

    existingMemory.translations = new Map();
    await existingMemory.save();
    console.log('Updated user memory and cleared translations cache!');
    process.exit();
}
run().catch(console.error);
