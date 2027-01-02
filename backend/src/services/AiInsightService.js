const ConsultationSummary = require('../models/ConsultationSummary');
const UserMemory = require('../models/UserMemory');
const Session = require('../models/Session');
const Message = require('../models/Message');
const admin = require('../config/firebase');
const { getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { OpenAI } = require('openai');

let openai;
try {
    if (process.env.OPENAI_API_KEY) {
        openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    }
} catch (e) {
    console.error("Failed to initialize OpenAI:", e);
}

// Prevent concurrent summary generation for the same session (e.g., REST end + socket end)
const processingSessions = new Set();

function stripTranslations(insightsData) {
    if (!insightsData || typeof insightsData !== 'object') return insightsData;
    const clean = JSON.parse(JSON.stringify(insightsData));
    if (clean.memory && typeof clean.memory === 'object') {
        delete clean.memory.translations;
    }
    return clean;
}

class AiInsightService {
    /**
     * Generate summary and update user memory after a session ends.
     * @param {string} sessionId 
     */
    static async generateSessionSummary(sessionId) {
        const sessionKey = sessionId ? sessionId.toString() : '';
        if (!sessionKey) return null;
        if (processingSessions.has(sessionKey)) {
            console.log(`[AiInsightService] Session ${sessionKey} is already being processed. Skipping duplicate trigger.`);
            return null;
        }
        processingSessions.add(sessionKey);

        try {
            const session = await Session.findById(sessionId);
            if (!session) {
                console.error(`[AiInsightService] Session ${sessionId} not found.`);
                return null;
            }

            // Only process if it's a chat session for now
            if (session.sessionType !== 'chat') {
                console.log(`[AiInsightService] Skipping summary for non-chat session ${sessionId} (type: ${session.sessionType})`);
                return null;
            }

            // Idempotency guard: never generate duplicate summaries for the same session
            const existingSummary = await ConsultationSummary.findOne({ sessionId: session._id });
            if (existingSummary) {
                console.log(`[AiInsightService] Summary already exists for session ${sessionId}. Skipping.`);
                return existingSummary;
            }

            if (getApps().length === 0) {
                console.error(`[AiInsightService] Firebase app not initialized. Cannot read transcript for session ${sessionId}.`);
                return null;
            }

            // Fetch chat messages from Firebase Firestore
            const db = getFirestore();
            const messagesSnapshot = await db.collection('chat_sessions')
                .doc(session.roomId)
                .collection('messages')
                .orderBy('createdAt', 'asc')
                .get();

            if (messagesSnapshot.empty) {
                console.log(`[AiInsightService] No messages found in Firebase for session ${sessionId} (roomId: ${session.roomId}). Skipping summary.`);
                return null;
            }

            const astrologerIdStr = session.astrologerId ? session.astrologerId.toString() : '';
            const transcript = messagesSnapshot.docs.map(doc => {
                const data = doc.data();
                const senderModel = data.senderModel || (astrologerIdStr && data.senderId === astrologerIdStr ? 'Astrologer' : 'User');
                const text = data.content || (data.fileUrl || data.mediaUrl ? '[Sent a file/image]' : '[Empty Message]');
                return `${senderModel}: ${text}`;
            }).join('\n');

            // Fetch Existing User Memory first so we can merge
            let memory = await UserMemory.findOne({ userId: session.userId });
            if (!memory) {
                memory = new UserMemory({ userId: session.userId });
            }

            let aiResponse;
            if (openai) {
                try {
                    aiResponse = await this.generateOpenAIInsights(transcript, memory);
                } catch (err) {
                    console.error("[AiInsightService] OpenAI API failed, falling back to placeholder. Error:", err.message);
                    aiResponse = this.generatePlaceholderInsights(transcript, memory);
                }
            } else {
                console.log("[AiInsightService] OPENAI_API_KEY not set. Falling back to placeholder insights.");
                aiResponse = this.generatePlaceholderInsights(transcript, memory);
            }

            // Create ConsultationSummary
            const summary = await ConsultationSummary.create({
                sessionId: session._id,
                userId: session.userId,
                astrologerId: session.astrologerId,
                sessionType: session.sessionType,
                primaryConcerns: aiResponse.summary.primaryConcerns,
                recurringTopics: aiResponse.summary.recurringTopics,
                emotionalState: aiResponse.summary.emotionalState,
                frequentlyAskedQuestions: aiResponse.summary.frequentlyAskedQuestions,
                importantGuidance: aiResponse.summary.importantGuidance,
                keyLifeAreas: aiResponse.summary.keyLifeAreas,
                overview: aiResponse.summary.overview
            });

            // Combine existing memory with new merged insights
            const sessionDate = session.endTime || session.startTime || session.createdAt || new Date();
            memory.lastUpdated = new Date();
            memory.consultationCount = (memory.consultationCount || 0) + 1;
            if (!memory.lastConsultationDate || sessionDate >= memory.lastConsultationDate) {
                memory.lastConsultationDate = sessionDate;
            }

            memory.overallSummary = aiResponse.memoryUpdate.overallSummary || memory.overallSummary || '';

            // Themes and historical arrays are intelligently merged by the prompt
            memory.themes = Array.isArray(aiResponse.memoryUpdate.themes)
                ? aiResponse.memoryUpdate.themes
                : (memory.themes || []);
            memory.frequentQuestions = Array.isArray(aiResponse.memoryUpdate.frequentQuestions)
                ? aiResponse.memoryUpdate.frequentQuestions
                : (memory.frequentQuestions || []);
            memory.importantGuidance = Array.isArray(aiResponse.memoryUpdate.importantGuidance)
                ? aiResponse.memoryUpdate.importantGuidance
                : (memory.importantGuidance || []);

            const tips = aiResponse.memoryUpdate.conversationTips || {};
            memory.conversationTips = {
                openingQuestions: Array.isArray(tips.openingQuestions) ? tips.openingQuestions : [],
                followUpAreas: Array.isArray(tips.followUpAreas) ? tips.followUpAreas : [],
                reminders: Array.isArray(tips.reminders) ? tips.reminders : []
            };

            // Invalidate any previously cached translations because memory has changed
            memory.translations = new Map();
            memory.markModified('translations');

            await memory.save();

            console.log(`[AiInsightService] Generated insights for session ${sessionId}`);
            return summary;
        } catch (error) {
            console.error(`[AiInsightService] Error generating summary for session ${sessionId}:`, error);
            return null;
        } finally {
            processingSessions.delete(sessionKey);
        }
    }

    static generatePlaceholderInsights(transcript, existingMemory = null) {
        // Placeholder logic to simulate AI processing
        return {
            summary: {
                primaryConcerns: ["Career growth", "Financial stability"],
                recurringTopics: ["Job change", "Promotions"],
                emotionalState: "Anxious but hopeful",
                frequentlyAskedQuestions: ["When will I get a new job?", "Is this a good time to invest?"],
                importantGuidance: "Advised the user to wait until next Jupiter transit before making big career moves.",
                keyLifeAreas: ["career", "finance"],
                overview: "User asked about career prospects and when they can expect a promotion. Discussed current planetary positions affecting job stability."
            },
            memoryUpdate: {
                overallSummary: "User is currently focused on career transitions and financial growth. Tends to ask about timing for job changes.",
                themes: ["career", "finance"],
                frequentQuestions: existingMemory?.frequentQuestions || [],
                importantGuidance: existingMemory?.importantGuidance || [],
                conversationTips: {
                    openingQuestions: ["Ask how their job applications have been going since the last session."],
                    followUpAreas: ["Check if they followed the suggested remedy for Jupiter."],
                    reminders: ["Avoid repeating immediate job-change advice unless their situation changed."]
                }
            }
        };
    }

    static async generateOpenAIInsights(transcript, existingMemory) {
        // Step 1: Generate Session Summary ONLY
        const summaryResponse = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [
                {
                    role: "system",
                    content: `You are an AI assistant helping astrologers summarize their consultations. 
Given the transcript of an astrology consultation between an 'Astrologer' and a 'User', extract the required JSON structure accurately. Write strictly in third person about the user (e.g., "The user asked...", "Advised the user to..."). Summarize the key life areas discussed, the user's emotional state, what they asked, and what guidance the astrologer gave.
Do not include any personal identifying information (PII).`
                },
                {
                    role: "user",
                    content: transcript
                }
            ],
            response_format: {
                type: "json_schema",
                json_schema: {
                    name: "session_summary",
                    strict: true,
                    schema: {
                        type: "object",
                        properties: {
                            primaryConcerns: { type: "array", items: { type: "string" } },
                            recurringTopics: { type: "array", items: { type: "string" } },
                            emotionalState: { type: "string" },
                            frequentlyAskedQuestions: { type: "array", items: { type: "string" } },
                            importantGuidance: { type: "string" },
                            keyLifeAreas: { type: "array", items: { type: "string" } },
                            overview: { type: "string" }
                        },
                        required: ["primaryConcerns", "recurringTopics", "emotionalState", "frequentlyAskedQuestions", "importantGuidance", "keyLifeAreas", "overview"],
                        additionalProperties: false
                    }
                }
            }
        });

        const sessionSummary = JSON.parse(summaryResponse.choices[0].message.content);

        // Step 2: Merge Memory & Generate Tips ONLY
        let memoryContext = "No existing user memory. This is the user's first session.";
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
            model: "gpt-4o-mini",
            messages: [
                {
                    role: "system",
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
- FORBIDDEN: NEVER write from the user's first-person perspective! NEVER use "I", "me", or "my" referring to the user. NEVER write questions a user would ask the astrologer (e.g., "Can you elaborate on...", "How is my Rahu Dasa affecting my career?").
- Good examples:
  * openingQuestions: "Ask how their job vs business decision has progressed since last session."
  * openingQuestions: "Check whether they followed the Durga worship remedy and felt any relief."
  * followUpAreas: "Follow up on Rahu Dasha anxiety and any recent workplace developments."
  * reminders: "Avoid repeating prior career-timing advice unless their situation has changed."
- Bad examples (NEVER produce these):
  * "How is my Rahu Dasa influencing my career path right now?"
  * "Can you elaborate on the astrological influences affecting my job vs business choices?"
  * "Avoid reiterating previous guidance unless it specifically relates to my current career dilemmas."

Additional rules for conversationTips:
- Total combined items across openingQuestions, followUpAreas, and reminders MUST be at most 5 tips (e.g., 1-2 openingQuestions, 1-2 followUpAreas, 1-2 reminders).
- Generate only specific, actionable, scannable tips.
- Avoid generic advice and do not repeat previous tips verbatim.
- Focus on what changed in the latest session and what still needs follow-up.
- Prioritize the user's strongest recurring concerns.

Do NOT endlessly concatenate strings. Replace old tips entirely with fresh, dynamic astrologer-facing recommendations.`
                },
                {
                    role: "user",
                    content: `[EXISTING MEMORY]\n${memoryContext}\n\n[LATEST SESSION SUMMARY]\n${JSON.stringify(sessionSummary, null, 2)}`
                }
            ],
            response_format: {
                type: "json_schema",
                json_schema: {
                    name: "memory_update",
                    strict: true,
                    schema: {
                        type: "object",
                        properties: {
                            overallSummary: {
                                type: "string",
                                description: "Concise third-person summary of the user's journey for the astrologer."
                            },
                            themes: { type: "array", items: { type: "string" } },
                            frequentQuestions: { type: "array", items: { type: "string" } },
                            importantGuidance: { type: "array", items: { type: "string" } },
                            conversationTips: {
                                type: "object",
                                description: "Private astrologer-facing coaching tips for the next session. Max 5 items total across all three arrays. Never written from the user's first-person perspective.",
                                properties: {
                                    openingQuestions: {
                                        type: "array",
                                        items: { type: "string" },
                                        description: "1-2 short prompts instructing the astrologer what to ask the user to open the next session (e.g., 'Ask how their job decision progressed since last time.'). Never use 'my' or user-perspective questions."
                                    },
                                    followUpAreas: {
                                        type: "array",
                                        items: { type: "string" },
                                        description: "1-2 specific topics the astrologer should check or follow up on with the user (e.g., 'Check whether they practiced the suggested remedy.')."
                                    },
                                    reminders: {
                                        type: "array",
                                        items: { type: "string" },
                                        description: "1-2 internal reminders for the astrologer on what to prioritize or avoid repeating (e.g., 'Avoid repeating prior career advice unless circumstances changed.')."
                                    }
                                },
                                required: ["openingQuestions", "followUpAreas", "reminders"],
                                additionalProperties: false
                            }
                        },
                        required: ["overallSummary", "themes", "frequentQuestions", "importantGuidance", "conversationTips"],
                        additionalProperties: false
                    }
                }
            }
        });

        const memoryUpdate = JSON.parse(mergeResponse.choices[0].message.content);

        return {
            summary: sessionSummary,
            memoryUpdate: memoryUpdate
        };
    }

    static stripTranslations(insightsData) {
        return stripTranslations(insightsData);
    }

    /**
     * Translate the insights data into a target language using OpenAI.
     * Only translates text fields and merges them back into a clean copy so metadata (dates, IDs, counts) stays intact.
     * @param {Object} insightsData The insights object containing memory and latestSummary
     * @param {string} targetLanguage The target language (e.g. 'Hindi', 'Telugu')
     */
    static async translateInsights(insightsData, targetLanguage) {
        if (!openai) {
            console.log("[AiInsightService] OPENAI_API_KEY not set. Cannot translate.");
            return null;
        }

        try {
            const cleanData = stripTranslations(insightsData);
            if (!cleanData || (!cleanData.memory && !cleanData.latestSummary)) {
                return null;
            }

            // Split into parallel chunks (core text vs themes) so first-time translation finishes in ~2.5-3.5s
            const hasMemoryThemes = Array.isArray(cleanData.memory?.themes) && cleanData.memory.themes.length > 0;
            const hasMemorySummary = Boolean(cleanData.memory?.overallSummary);

            const corePayload = {};
            if (cleanData.memory) {
                const tips = cleanData.memory.conversationTips || {};
                corePayload.memory = {
                    overallSummary: cleanData.memory.overallSummary || "",
                    conversationTips: {
                        openingQuestions: Array.isArray(tips.openingQuestions) ? tips.openingQuestions : [],
                        followUpAreas: Array.isArray(tips.followUpAreas) ? tips.followUpAreas : [],
                        reminders: Array.isArray(tips.reminders) ? tips.reminders : []
                    }
                };
            }

            if (cleanData.latestSummary) {
                const summaryPayload = {};
                if (cleanData.latestSummary.importantGuidance) {
                    summaryPayload.importantGuidance = cleanData.latestSummary.importantGuidance;
                }
                if (!hasMemorySummary && cleanData.latestSummary.overview) {
                    summaryPayload.overview = cleanData.latestSummary.overview;
                }
                if (!hasMemoryThemes && Array.isArray(cleanData.latestSummary.primaryConcerns) && cleanData.latestSummary.primaryConcerns.length > 0) {
                    summaryPayload.primaryConcerns = cleanData.latestSummary.primaryConcerns;
                }
                if (Object.keys(summaryPayload).length > 0) {
                    corePayload.latestSummary = summaryPayload;
                }
            }

            const systemPrompt = `You are a native expert translator specializing in Vedic astrology for Indian languages.
Translate EVERY string in the JSON into natural, grammatically PERFECT, idiomatic ${targetLanguage} written for a professional astrologer.

STRICT QUALITY RULES:
- Use correct grammar, gender agreement, verb forms, matras, and spellings (e.g., in Hindi: "पिछले सत्र", NOT "पिछली सत्र"; avoid repeating "के बारे में"; in Telugu: "రాహు దశ", NOT "రహు దశ").
- Avoid literal English calques and software jargon:
  * In Telugu, refer to the client naturally as "వారు" or "జాతకుడు" (NEVER "వాడుకరి" or "ఉపయోగదారు"). Translate "session" as "సెషన్" or "సమావేశం" (NEVER "సత్రం"). Translate "follow up on" naturally as "గురించి మళ్ళీ అడగండి" / "పై చర్చ కొనసాగించండి" (NEVER literal "అనుసరించండి").
  * In Hindi, translate "follow up on" naturally as "पर चर्चा आगे बढ़ाएं" / "की जानकारी लें" (NEVER literal "अनुसरण करें").
  * Translate concepts into accurate native words instead of clumsy phonetic transliterations (e.g., "Emotional wellbeing" -> Telugu "భావోద్వేగ శ్రేయస్సు", Hindi "भावनात्मक कल्याण", NEVER phonetic typos like "ఎమోషనల్ బెల్లింగ్").
- Standard Vedic astrology terms (Rahu Dasa, Guru, Shani, Kundli, Puja, Remedy, Matchmaking -> Hindi "कुंडली मिलान", Telugu "వివాహ పొంతన" / "జాతక పొంతన") must use accurate traditional spellings in ${targetLanguage}.
- Never leave stray English words untranslated unless it is a proper noun with no standard native equivalent.
- Preserve exact JSON keys and array lengths. Keep conversationTips addressed strictly to the astrologer (polite imperative coaching tone).
- Output ONLY valid JSON matching the input structure.`;

            const requests = [
                openai.chat.completions.create({
                    model: "gpt-4.1",
                    temperature: 0.2,
                    messages: [
                        { role: "system", content: systemPrompt },
                        { role: "user", content: JSON.stringify(corePayload) }
                    ],
                    response_format: { type: "json_object" }
                })
            ];

            if (hasMemoryThemes) {
                requests.push(
                    openai.chat.completions.create({
                        model: "gpt-4.1",
                        temperature: 0.2,
                        messages: [
                            { role: "system", content: systemPrompt },
                            { role: "user", content: JSON.stringify({ themes: cleanData.memory.themes }) }
                        ],
                        response_format: { type: "json_object" }
                    })
                );
            }

            const responses = await Promise.all(requests);
            const translated = JSON.parse(responses[0].choices[0].message.content);
            if (hasMemoryThemes && responses[1]) {
                const translatedThemes = JSON.parse(responses[1].choices[0].message.content);
                if (Array.isArray(translatedThemes?.themes)) {
                    translated.memory = translated.memory || {};
                    translated.memory.themes = translatedThemes.themes;
                }
            }

            // Merge translated text fields back into the clean copy so dates, counts, and IDs remain untouched
            if (cleanData.memory && translated.memory) {
                if (typeof translated.memory.overallSummary === 'string') {
                    cleanData.memory.overallSummary = translated.memory.overallSummary;
                }
                if (Array.isArray(translated.memory.themes)) {
                    cleanData.memory.themes = translated.memory.themes;
                }
                if (Array.isArray(translated.memory.frequentQuestions)) {
                    cleanData.memory.frequentQuestions = translated.memory.frequentQuestions;
                }
                if (Array.isArray(translated.memory.importantGuidance)) {
                    cleanData.memory.importantGuidance = translated.memory.importantGuidance;
                }
                if (translated.memory.conversationTips && typeof translated.memory.conversationTips === 'object') {
                    cleanData.memory.conversationTips = {
                        openingQuestions: Array.isArray(translated.memory.conversationTips.openingQuestions)
                            ? translated.memory.conversationTips.openingQuestions
                            : (cleanData.memory.conversationTips?.openingQuestions || []),
                        followUpAreas: Array.isArray(translated.memory.conversationTips.followUpAreas)
                            ? translated.memory.conversationTips.followUpAreas
                            : (cleanData.memory.conversationTips?.followUpAreas || []),
                        reminders: Array.isArray(translated.memory.conversationTips.reminders)
                            ? translated.memory.conversationTips.reminders
                            : (cleanData.memory.conversationTips?.reminders || [])
                    };
                }
            }

            if (cleanData.latestSummary && translated.latestSummary) {
                if (Array.isArray(translated.latestSummary.primaryConcerns)) {
                    cleanData.latestSummary.primaryConcerns = translated.latestSummary.primaryConcerns;
                }
                if (Array.isArray(translated.latestSummary.recurringTopics)) {
                    cleanData.latestSummary.recurringTopics = translated.latestSummary.recurringTopics;
                }
                if (typeof translated.latestSummary.emotionalState === 'string') {
                    cleanData.latestSummary.emotionalState = translated.latestSummary.emotionalState;
                }
                if (Array.isArray(translated.latestSummary.frequentlyAskedQuestions)) {
                    cleanData.latestSummary.frequentlyAskedQuestions = translated.latestSummary.frequentlyAskedQuestions;
                }
                if (typeof translated.latestSummary.importantGuidance === 'string') {
                    cleanData.latestSummary.importantGuidance = translated.latestSummary.importantGuidance;
                }
                if (Array.isArray(translated.latestSummary.keyLifeAreas)) {
                    cleanData.latestSummary.keyLifeAreas = translated.latestSummary.keyLifeAreas;
                }
                if (typeof translated.latestSummary.overview === 'string') {
                    cleanData.latestSummary.overview = translated.latestSummary.overview;
                }
            }

            return cleanData;
        } catch (error) {
            console.error("[AiInsightService] Translation failed:", error.message);
            return null; // Fallback handled by the route
        }
    }
}

module.exports = AiInsightService;
