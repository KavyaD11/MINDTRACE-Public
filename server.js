const express = require("express");
const cors = require("cors");
const session = require("express-session");
require("dotenv").config();
const { AsyncLocalStorage } = require("async_hooks");
const { GoogleGenAI } = require("@google/genai");

const app = express();

if (process.env.NODE_ENV === "production" && !process.env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET is required in production.");
}

app.set("trust proxy", 1);

app.use(cors());
app.use(express.json());

app.use(session({
    secret: process.env.SESSION_SECRET || "mindtrace-local-development-secret-change-this",
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60 * 1000
    }
}));

// Keep each request inside its own visitor's session state.
const gameContext = new AsyncLocalStorage();

function createDefaultGameState() {
    return {
        currentMystery: null,
        interrogationHistory: {},
        discoveredClueRecords: [],
        caseStatus: "in-progress",
        detectiveAssistantHistory: [],
        detectiveTheories: [],
        exploredLocations: [],
        companionSettings: { companion: "jane", difficulty: "easy" }
    };
}

app.use((req, res, next) => {
    if (!req.session.gameState) {
        req.session.gameState = createDefaultGameState();
    }

    const state = req.session.gameState;

    // Reconnect saved clue records to the current mystery's actual clue objects.
    state.discoveredClues = (state.discoveredClueRecords || [])
        .map(record => state.currentMystery?.clues?.find(clue =>
            clue.text === record.text && clue.location === record.location
        ))
        .filter(Boolean);

    gameContext.run({ state, session: req.session }, next);
});

// Preserve the existing route code while making its state request-specific.
const stateKeys = [
    "currentMystery", "interrogationHistory", "discoveredClues", "caseStatus",
    "detectiveAssistantHistory", "detectiveTheories", "exploredLocations",
    "companionSettings"
];

for (const key of stateKeys) {
    Object.defineProperty(globalThis, key, {
        configurable: true,
        get() {
            const context = gameContext.getStore();
            return context ? context.state[key] : undefined;
        },
        set(value) {
            const context = gameContext.getStore();
            if (context) context.state[key] = value;
        }
    });
}

app.use(express.static("public"));

const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY
});

// ==========================================
// PER-VISITOR GAME STATE
// ==========================================

function saveGameState() {
    const context = gameContext.getStore();
    if (!context) return;

    context.state.discoveredClueRecords = (context.state.discoveredClues || []).map(clue => ({
        text: clue.text,
        location: clue.location
    }));

    // express-session saves this session when the response finishes.
}

// ==========================================
// GEMINI HELPER
// ==========================================

async function generateAIContent(prompt) {
    try {
        return await ai.models.generateContent({
            model: "gemini-3.1-flash-lite",
            contents: prompt
        });

    } catch (firstError) {
        console.error(
            "Primary Gemini model failed. Trying fallback:",
            firstError.message
        );

        return await ai.models.generateContent({
            model: "gemini-3.5-flash-lite",
            contents: prompt
        });
    }
}

// ==========================================
// PARSE AI JSON
// ==========================================

function parseAIJson(text) {
    const cleaned = text
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "");

    return JSON.parse(cleaned);
}

// ==========================================
// GENERATE MYSTERY
// ==========================================

app.post("/generate-mystery", async (req, res) => {
    try {
        if (!process.env.GEMINI_API_KEY) {
            return res.status(500).json({
                error: "Gemini API key is missing. Check your .env file."
            });
        }

        const prompt = `
Create a fictional detective mystery for an interactive investigation game.

REQUIREMENTS:
- Exactly 5 unique suspects.
- Exactly 3 locations.
- Exactly 8 clues.
- Exactly 1 culprit.
- Include a motive, chronological timeline, and complete solution.
- Exactly 2 clues must be red herrings.
- The culprit must be logically discoverable from the clues.
- All facts must be consistent across the case.

SUSPECT PROFILES:
Create exactly one profile for each suspect.

Each profile must contain:
- name: Exact suspect name from the suspects array.
- alibi: The suspect's claimed whereabouts during the incident.
- verifiedFacts: Facts explicitly established in the case.
- secrets: Information the suspect knows but may conceal.
- relationships: Established relationships with other characters.
- knowledge: Facts this suspect personally knows or witnessed.
- unknowns: Details the suspect cannot confirm.
- truthfulness: Explain what the suspect tells truthfully,
  conceals, or deliberately lies about.
- culpritStatus: "culprit" or "innocent".

PROFILE RULES:
- Exactly one profile must have culpritStatus "culprit".
- That profile must match the culprit field.
- All other profiles must have culpritStatus "innocent".
- Profile names must match the suspects array exactly.
- Alibis, relationships, secrets, and knowledge must fit
  the timeline and complete solution.
- Do not invent unsupported witnesses, documents, recordings,
  physical evidence, or observations.
- A suspect's claim is not automatically verified evidence.
- Secrets must not contradict the solution.
- Suspects must not know things they could not reasonably know.
- Give each suspect distinct knowledge and believable motivations.

CLUE RULES:
- Exactly 8 clues.
- Every clue has text, location, and redHerring.
- Every location must match one of the 3 locations exactly.
- Exactly 2 clues have redHerring set to true.
- Red herrings must be believable and fair.
- Do not label clues as red herrings in their text.
- Clues must fit the timeline and solution.
- No single clue should reveal the complete answer.

Return ONLY valid JSON using this structure:

{
  "title": "string",
  "description": "string",
  "suspects": ["Full Name (Role)"],
  "suspectProfiles": [
    {
      "name": "Full Name (Role)",
      "alibi": "string",
      "verifiedFacts": ["string"],
      "secrets": ["string"],
      "relationships": ["string"],
      "knowledge": ["string"],
      "unknowns": ["string"],
      "truthfulness": "string",
      "culpritStatus": "innocent"
    }
  ],
  "locations": ["Location 1", "Location 2", "Location 3"],
  "clues": [
    {
      "text": "string",
      "location": "Location 1",
      "redHerring": false
    }
  ],
  "culprit": "Full Name (Role)",
  "motive": "string",
  "timeline": ["string"],
  "solution": "string"
}

Return exactly 5 suspects, 5 matching profiles, 3 locations,
8 clues, and 2 red herrings.
The culprit must exactly match one suspect and have the only
profile marked "culprit".
Do not include Markdown or text outside the JSON.
`;

        const response = await generateAIContent(prompt);
        const mystery = parseAIJson(response.text);

        const structureErrors = [];

        if (!mystery || typeof mystery !== "object") {
            throw new Error("AI did not return a valid mystery object.");
        }

        if (!mystery.title) structureErrors.push("Missing title");
        if (!mystery.description) structureErrors.push("Missing description");

        if (!Array.isArray(mystery.suspects) ||
            mystery.suspects.length !== 5) {
            structureErrors.push("Expected exactly 5 suspects");
        }

        if (!Array.isArray(mystery.suspectProfiles) ||
            mystery.suspectProfiles.length !== 5) {
            structureErrors.push("Expected exactly 5 suspect profiles");
        }

        if (!Array.isArray(mystery.locations) ||
            mystery.locations.length !== 3) {
            structureErrors.push("Expected exactly 3 locations");
        }

        if (!Array.isArray(mystery.clues) ||
            mystery.clues.length !== 8) {
            structureErrors.push("Expected exactly 8 clues");
        }

        if (!mystery.culprit) structureErrors.push("Missing culprit");
        if (!mystery.motive) structureErrors.push("Missing motive");

        if (!Array.isArray(mystery.timeline) ||
            mystery.timeline.length === 0) {
            structureErrors.push("Missing or invalid timeline");
        }

        if (!mystery.solution) structureErrors.push("Missing solution");

        if (structureErrors.length > 0) {
            throw new Error(
                "Mystery structure errors: " +
                structureErrors.join(", ")
            );
        }

        if (
            new Set(mystery.suspects).size !== 5 ||
            !mystery.suspects.includes(mystery.culprit)
        ) {
            throw new Error(
                "Suspect names are duplicated or the culprit is invalid."
            );
        }

        const profileNames = mystery.suspectProfiles.map(
            profile => profile?.name
        );

        const validProfiles = mystery.suspectProfiles.every(profile =>
            profile &&
            typeof profile.name === "string" &&
            mystery.suspects.includes(profile.name) &&
            typeof profile.alibi === "string" &&
            Array.isArray(profile.verifiedFacts) &&
            Array.isArray(profile.secrets) &&
            Array.isArray(profile.relationships) &&
            Array.isArray(profile.knowledge) &&
            Array.isArray(profile.unknowns) &&
            typeof profile.truthfulness === "string" &&
            ["culprit", "innocent"].includes(profile.culpritStatus) &&
            [
                ...profile.verifiedFacts,
                ...profile.secrets,
                ...profile.relationships,
                ...profile.knowledge,
                ...profile.unknowns
            ].every(item => typeof item === "string")
        );

        if (
            !validProfiles ||
            new Set(profileNames).size !== 5 ||
            mystery.suspects.some(name => !profileNames.includes(name))
        ) {
            throw new Error(
                "Suspect profiles are invalid or do not match the suspects."
            );
        }

        const culpritProfiles = mystery.suspectProfiles.filter(
            profile => profile.culpritStatus === "culprit"
        );

        if (
            culpritProfiles.length !== 1 ||
            culpritProfiles[0].name !== mystery.culprit ||
            mystery.suspectProfiles.some(profile =>
                profile.name !== mystery.culprit &&
                profile.culpritStatus !== "innocent"
            )
        ) {
            throw new Error(
                "Suspect culprit statuses do not match the solution."
            );
        }

        const validClues = mystery.clues.every(clue =>
            clue &&
            typeof clue.text === "string" &&
            typeof clue.location === "string" &&
            typeof clue.redHerring === "boolean" &&
            mystery.locations.includes(clue.location)
        );

        const redHerringCount = mystery.clues.filter(
            clue => clue.redHerring === true
        ).length;

        if (!validClues || redHerringCount !== 2) {
            throw new Error(
                "Clues have invalid locations or red-herring metadata."
            );
        }

        currentMystery = mystery;
        caseStatus = "in-progress";

        interrogationHistory = {};
        discoveredClues = [];
        exploredLocations = [];
        detectiveAssistantHistory = [];
        detectiveTheories = [];

        saveGameState();

        res.json({
            title: mystery.title,
            description: mystery.description,
            suspects: mystery.suspects,
            locations: mystery.locations,
            clues: []
        });

    } catch (error) {
        console.error("MYSTERY GENERATION ERROR:", error);

        res.status(500).json({
            error: "Failed to generate mystery.",
            details: error.message
        });
    }
});

// ==========================================
// INTERROGATE SUSPECT
// ==========================================

app.post("/interrogate", async (req, res) => {
    try {
        if (!currentMystery) {
            return res.status(400).json({
                error: "No mystery has been generated yet."
            });
        }

        const { suspect, question } = req.body;

        if (
            typeof suspect !== "string" ||
            typeof question !== "string" ||
            !suspect.trim() ||
            !question.trim()
        ) {
            return res.status(400).json({
                error: "Suspect and question are required."
            });
        }

        if (!currentMystery.suspects.includes(suspect)) {
            return res.status(400).json({
                error: "Invalid suspect."
            });
        }

        const cleanQuestion = question.trim();

        if (cleanQuestion.length > 1000) {
            return res.status(400).json({
                error: "Please keep your question under 1000 characters."
            });
        }

        if (!interrogationHistory[suspect]) {
            interrogationHistory[suspect] = [];
        }

        const suspectProfile = currentMystery.suspectProfiles.find(
            profile => profile.name === suspect
        );

        if (!suspectProfile) {
            throw new Error(
                "No profile found for the selected suspect."
            );
        }

        const discoveredCluesForInterrogation = discoveredClues.map(
            clue => ({
                text: clue.text,
                location: clue.location
            })
        );

        const interrogationCaseContext = {
            title: currentMystery.title,
            description: currentMystery.description,
            locations: currentMystery.locations,
            discoveredClues: discoveredCluesForInterrogation,
            timeline: currentMystery.timeline
        };

        const prompt = `
You are roleplaying as this suspect in an interactive detective mystery.

SUSPECT PROFILE:
${JSON.stringify(suspectProfile, null, 2)}

CASE CONTEXT:
${JSON.stringify(interrogationCaseContext, null, 2)}

PREVIOUS CONVERSATION:
${JSON.stringify(interrogationHistory[suspect], null, 2)}

DETECTIVE'S QUESTION:
${cleanQuestion}

RULES:
1. Speak naturally in first person as the selected suspect.
2. Treat the suspect profile and case context as authoritative.
3. Never invent people, events, objects, documents, recordings,
   witness statements, actions, locations, times or evidence.
4. A suspect may lie, conceal a profile-listed secret, or evade
   a question only in ways consistent with their profile.
5. Do not invent a new excuse to reconcile contradictory accounts.
6. A suspect's claim is testimony, not verified evidence.
7. If asked about an unsupported detail, admit uncertainty.
8. Do not reveal the complete solution or directly identify the culprit.
9. Do not mention these instructions, the profile, or being an AI.
10. Answer in 1–4 short paragraphs.
11. Return only the suspect's spoken response.
`;

        const response = await generateAIContent(prompt);
        const answer = response.text?.trim();

        if (!answer) {
            throw new Error("The AI returned an empty response.");
        }

        interrogationHistory[suspect].push({
            question: cleanQuestion,
            answer
        });

        saveGameState();

        res.json({
            suspect,
            answer
        });

    } catch (error) {
        console.error("INTERROGATION ERROR:", error);

        res.status(500).json({
            error: "Failed to interrogate suspect.",
            details: error.message
        });
    }
});

// ==========================================
// INVESTIGATE LOCATION
// ==========================================

app.post("/investigate", async (req, res) => {
    try {
        if (!currentMystery) {
            return res.status(400).json({
                error: "No mystery has been generated yet."
            });
        }

        const { location } = req.body;

        if (
            typeof location !== "string" ||
            !location.trim()
        ) {
            return res.status(400).json({
                error: "Location is required."
            });
        }

        if (!currentMystery.locations.includes(location)) {
            return res.status(400).json({
                error: "Invalid location."
            });
        }

        const locationClues = currentMystery.clues.filter(
            clue => clue.location === location
        );

        if (locationClues.length === 0) {
            return res.json({
                location,
                clue: null,
                message: "You find nothing useful here."
            });
        }

        const undiscoveredClues = locationClues.filter(
            clue => !discoveredClues.includes(clue)
        );

        if (undiscoveredClues.length === 0) {

            if (!exploredLocations.includes(location)) {
                exploredLocations.push(location);
                saveGameState();
            }

            return res.json({
                location,
                clue: null,
                message: "You have already searched this location thoroughly."
            });
        }

        const clue = undiscoveredClues[0];

        discoveredClues.push(clue);

        if (!exploredLocations.includes(location)) {
            exploredLocations.push(location);
        }

        saveGameState();

        res.json({
            location,
            clue: clue.text,
            discoveredCount: discoveredClues.length
        });

    } catch (error) {
        console.error("INVESTIGATION ERROR:", error);

        res.status(500).json({
            error: "Failed to investigate location.",
            details: error.message
        });
    }
});

// ==========================================
// SUBMIT FINAL ACCUSATION
// ==========================================

app.post("/accuse", (req, res) => {
    try {
        if (!currentMystery || caseStatus !== "in-progress") {
            return res.status(400).json({
                error: "There is no active investigation to accuse in."
            });
        }

        const { suspect, motive } = req.body;

        if (
            typeof suspect !== "string" ||
            !suspect.trim() ||
            typeof motive !== "string" ||
            !motive.trim()
        ) {
            return res.status(400).json({
                error: "Select a suspect and explain your reasoning."
            });
        }

        if (!currentMystery.suspects.includes(suspect)) {
            return res.status(400).json({
                error: "Invalid suspect selection."
            });
        }

        const correctSuspect =
            suspect === currentMystery.culprit;

        if (!correctSuspect) {
            return res.json({
                correct: false,
                message: "Your accusation doesn't hold up. Some pieces of the case remain unexplained.",
                accusedSuspect: suspect,
                discoveredClueCount: discoveredClues.length
            });
        }

        caseStatus = "solved";

        saveGameState();

        return res.json({
            correct: true,
            message: "CASE SOLVED!",
            accusedSuspect: suspect,
            actualCulprit: currentMystery.culprit,
            submittedMotive: motive.trim(),
            actualMotive: currentMystery.motive,
            timeline: currentMystery.timeline,
            solution: currentMystery.solution,
            discoveredClueCount: discoveredClues.length
        });

    } catch (error) {
        console.error("ACCUSATION ERROR:", error);

        res.status(500).json({
            error: "Failed to submit accusation."
        });
    }
});

// ==========================================
// CHECK FOR ACTIVE INVESTIGATION
// ==========================================

app.get("/active-case", (req, res) => {
    if (!currentMystery || caseStatus !== "in-progress") {
        return res.json({
            hasActiveCase: false,
            caseStatus
        });
    }

    res.json({
        hasActiveCase: true,
        caseStatus,
        title: currentMystery.title,
        description: currentMystery.description,
        suspects: currentMystery.suspects,
        locations: currentMystery.locations,

        discoveredClues: discoveredClues.map(clue => ({
            text: clue.text,
            location: clue.location
        })),

        exploredLocations,
        interrogationHistory,
        detectiveAssistantHistory,
        detectiveTheories,
        companionSettings
    });
});

// ==========================================
// REVEAL COMPLETE MYSTERY SOLUTION
// ==========================================

app.get("/reveal-solution", (req, res) => {
    try {
        if (!currentMystery) {
            return res.status(400).json({
                error: "No active mystery found."
            });
        }

        res.json({
            title: currentMystery.title,
            culprit: currentMystery.culprit,
            motive: currentMystery.motive,
            timeline: currentMystery.timeline,
            solution: currentMystery.solution
        });

    } catch (error) {
        console.error("REVEAL SOLUTION ERROR:", error);

        res.status(500).json({
            error: "Could not retrieve the case solution."
        });
    }
});

// ==========================================
// END CASE
// ==========================================

app.post("/end-case", (req, res) => {
    try {
        currentMystery = null;
        discoveredClues = [];
        exploredLocations = [];
        interrogationHistory = {};
        detectiveAssistantHistory = [];
        detectiveTheories = [];
        caseStatus = "ended";

        companionSettings = {
            companion: "jane",
            difficulty: "easy"
        };

        saveGameState();

        res.json({
            success: true,
            message: "Investigation ended."
        });

    } catch (error) {
        console.error("END CASE ERROR:", error);

        res.status(500).json({
            error: "Could not end investigation."
        });
    }
});

// ==========================================
// AGENTIC AI DETECTIVE ASSISTANT TOOLS
// ==========================================

// TOOL 1: Retrieve discovered evidence

function getDiscoveredEvidence() {
    return discoveredClues.map((clue, index) => ({
        clueNumber: index + 1,
        text: clue.text,
        location: clue.location
    }));
}

// TOOL 2: Retrieve previous suspect statements

function getSuspectStatements() {
    const statements = [];

    for (const [suspect, conversations] of Object.entries(
        interrogationHistory
    )) {
        for (const conversation of conversations) {
            statements.push({
                suspect,
                question: conversation.question,
                answer: conversation.answer
            });
        }
    }

    return statements;
}

// TOOL 3: Prepare statement comparisons

function compareStatements() {
    return getSuspectStatements().map(statement => ({
        suspect: statement.suspect,
        statement: statement.answer,
        question: statement.question
    }));
}

// TOOL 4: Suggest an investigation direction

function suggestNextStep() {
    if (!currentMystery) {
        return {
            suggestion: "No active investigation."
        };
    }

    const evidence = getDiscoveredEvidence();

    const unexplored = currentMystery.locations.filter(
        location => !exploredLocations.includes(location)
    );

    return {
        evidenceCount: evidence.length,
        exploredLocations,
        unexploredLocations: unexplored,

        suggestion: evidence.length === 0
            ? "Begin by investigating a location to discover evidence."
            : unexplored.length > 0
                ? "Consider investigating an unexplored location."
                : "Review the discovered evidence and compare suspect statements."
    };
}

// ==========================================
// DETECTIVE COMPANION SETTINGS
// ==========================================

app.post("/detective-settings", (req, res) => {
    try {
        const { companion, difficulty } = req.body;

        if (
            companion !== undefined &&
            !["jane", "lisbon"].includes(companion)
        ) {
            return res.status(400).json({
                error: "Invalid companion. Choose jane or lisbon."
            });
        }

        if (
            difficulty !== undefined &&
            !["easy", "medium", "hard"].includes(difficulty)
        ) {
            return res.status(400).json({
                error: "Invalid difficulty. Choose easy, medium or hard."
            });
        }

        if (companion !== undefined) {
            companionSettings.companion = companion;
        }

        if (difficulty !== undefined) {
            companionSettings.difficulty = difficulty;
        }

        saveGameState();

        res.json({
            success: true,
            companionSettings
        });

    } catch (error) {
        console.error("COMPANION SETTINGS ERROR:", error);

        res.status(500).json({
            error: "Could not update detective settings."
        });
    }
});

// ==========================================
// GET DETECTIVE COMPANION SETTINGS
// ==========================================

app.get("/detective-settings", (req, res) => {
    res.json({
        companionSettings
    });
});

// ==========================================
// AGENTIC AI DETECTIVE ASSISTANT
// ==========================================

app.post("/detective-assistant", async (req, res) => {
    try {
        if (!currentMystery || caseStatus !== "in-progress") {
            return res.status(400).json({
                error: "There is no active investigation."
            });
        }

        const { question, companion, difficulty } = req.body;

        if (
            typeof question !== "string" ||
            !question.trim()
        ) {
            return res.status(400).json({
                error: "Please enter a question."
            });
        }

        if (question.length > 1500) {
            return res.status(400).json({
                error: "Please keep your question under 1500 characters."
            });
        }

        if (companion !== undefined) {
            if (!["jane", "lisbon"].includes(companion)) {
                return res.status(400).json({
                    error: "Invalid companion selection."
                });
            }

            companionSettings.companion = companion;
        }

        if (difficulty !== undefined) {
            if (!["easy", "medium", "hard"].includes(difficulty)) {
                return res.status(400).json({
                    error: "Invalid difficulty selection."
                });
            }

            companionSettings.difficulty = difficulty;
        }

        const selectedCompanion = companionSettings.companion;
        const selectedDifficulty = companionSettings.difficulty;

        const playerQuestion = question.trim();

        // ======================================
        // REMEMBER PLAYER THEORIES
        // ======================================

        const theoryPattern =
            /\b(i think|i believe|i suspect|my theory|my suspicion|i have a feeling|could be|might be|possibly|perhaps|maybe)\b/i;

        if (theoryPattern.test(playerQuestion)) {
            const alreadyExists = detectiveTheories.some(
                theory =>
                    theory.text.toLowerCase() ===
                    playerQuestion.toLowerCase()
            );

            if (!alreadyExists) {
                detectiveTheories.push({
                    text: playerQuestion,
                    status: "unverified",
                    createdAt: new Date().toISOString()
                });
            }
        }

        // ======================================
        // GATHER INVESTIGATION INFORMATION
        // ======================================

        const evidence = getDiscoveredEvidence();
        const statements = compareStatements();
        const investigationStatus = suggestNextStep();

        const verifiedInvestigationFacts = {
            discoveredEvidence: evidence.map((item, index) => ({
                evidenceNumber: index + 1,
                text: item.text,
                location: item.location
            })),

            suspectStatements: statements,

            exploredLocations: [...exploredLocations],

            unexploredLocations: currentMystery.locations.filter(
                location => !exploredLocations.includes(location)
            ),

            totalDiscoveredClues: evidence.length
        };

        // COMPLETE CASE MEMORY — private information for AI reasoning.
        const completeCaseMemory = {
            title: currentMystery.title,
            description: currentMystery.description,
            suspects: currentMystery.suspects,
            locations: currentMystery.locations
        };

        // PLAYER KNOWLEDGE — information the player has actually discovered.
        const playerKnowledge = {
            discoveredEvidence: evidence,
            exploredLocations: [...exploredLocations],
            unexploredLocations: currentMystery.locations.filter(
                location => !exploredLocations.includes(location)
            ),
            suspectStatements: statements,
            playerTheories: detectiveTheories,
            investigationStatus,
            previousConversations: detectiveAssistantHistory
        };

        // ======================================
        // COMPANION PERSONALITIES
        // ======================================

        const companionInstructions =
            selectedCompanion === "jane"
                ? `
You are Patrick Jane, the player's detective companion.

PERSONALITY:
- Witty, observant, clever and psychologically insightful.
- Use unconventional thinking and sharp observations.
- Notice small details and question suspicious behaviour.
- Use light humour occasionally.
- Be confident but never arrogant.
- Challenge assumptions in an engaging way.
- Speak naturally, like a clever investigative partner.
`
                : `
You are Teresa Lisbon, the player's detective companion.

PERSONALITY:
- Calm, disciplined, practical and logical.
- Focus on facts, evidence and investigative procedure.
- Be patient, supportive and straightforward.
- Identify inconsistencies carefully.
- Give realistic investigative suggestions.
- Avoid unnecessary speculation.
- Speak naturally, like an experienced investigative partner.
`;

        // ======================================
        // DIFFICULTY INSTRUCTIONS
        // ======================================

        let difficultyInstructions = "";

        if (selectedDifficulty === "easy") {
            difficultyInstructions = `
DIFFICULTY: EASY — GUIDED DETECTIVE

- Provide clear and relatively direct hints.
- Explain connections between discovered clues.
- Identify contradictions clearly.
- Suggest useful next investigative steps.
- Help the player understand why evidence matters.
- Be supportive and beginner-friendly.
- Do not reveal the culprit or complete solution.
`;
        } else if (selectedDifficulty === "medium") {
            difficultyInstructions = `
DIFFICULTY: MEDIUM — ANALYTICAL DETECTIVE

- Give partial hints instead of direct answers.
- Encourage deeper reasoning.
- Identify contradictions in suspect statements.
- Help evaluate competing theories.
- Explain possible interpretations of evidence.
- Ask thought-provoking questions.
- Suggest investigative directions without solving everything.
- Do not reveal the culprit or complete solution.
`;
        } else {
            difficultyInstructions = `
DIFFICULTY: HARD — MASTER DETECTIVE

- Give subtle and minimal hints.
- Challenge the player's assumptions.
- Encourage independent reasoning.
- Do not immediately explain clue connections.
- Ask challenging questions.
- Point out weak reasoning without giving away the answer.
- Encourage alternative explanations.
- Only provide direct guidance when absolutely necessary.
- Do not reveal the culprit or complete solution.
`;
        }

        // ======================================
        // AI DETECTIVE PROMPT
        // ======================================

        const prompt = `
You are an AI detective companion helping the player
investigate and solve a fictional mystery.

${companionInstructions}
${difficultyInstructions}

COMPLETE CASE CONTEXT:
${JSON.stringify(completeCaseMemory, null, 2)}

PLAYER INVESTIGATION RECORD:
${JSON.stringify(playerKnowledge, null, 2)}

PREVIOUS CONVERSATION:
${JSON.stringify(detectiveAssistantHistory, null, 2)}

PLAYER QUESTION:
${playerQuestion}


CONVERSATION STYLE:

1. Keep conversations natural, friendly and human-like.
2. For simple greetings such as "hey", "hi", "hello" or "heyy",
   respond with a short, casual greeting.
3. Do not automatically summarize the case when the player greets you.
4. Keep simple conversational replies to 1–2 short sentences.
5. Give detailed explanations only when the player asks
   investigation-related questions.
6. Avoid repeating the case background unnecessarily.
7. Match the player's conversational tone while maintaining
   your assigned personality.
8. Do not turn every response into an investigative report.

================================================
STRICT EVIDENCE AND FACTUAL ACCURACY RULES
================================================

1. discoveredEvidence contains the ONLY confirmed
   physical clues discovered by the player.

2. Never invent evidence, objects, events, times,
   witnesses, conversations, suspects or locations.

3. Never invent details to make the mystery more
   interesting or to make an explanation sound convincing.

4. Previous assistant responses are NOT reliable evidence.
   They may contain mistakes. Never repeat their unsupported
   claims as established facts.

5. Suspect statements are testimony, not confirmed facts.

6. The case description is background information.
   Do not claim that background details were independently
   verified through investigation.

7. Never invent suspect names. Only refer to suspects
   listed in the supplied suspects array.

8. Never claim that a location was investigated unless
   investigationStatus confirms it.

9. Never assume how the crime happened unless the
   supplied evidence establishes the method.

10. Do not invent connections between clues.
    Explain only connections supported by the case data.

11. You have access to the complete mystery for internal reasoning.
    Never reveal the culprit, motive, solution, undiscovered clues,
    red-herring labels or hidden suspect information.

12. Treat PLAYER KNOWLEDGE as the authoritative record of what
    the player has discovered.

13. Never describe an undiscovered clue as discovered evidence.

14. You may use complete case memory to evaluate the player's
    theories, but explain your reasoning only through information
    the player has already discovered.

15. Clearly distinguish confirmed evidence, suspect testimony,
    possible interpretations and unknown information.

16. Never invent locations, evidence, events, times or statements.
    Use only information present in the case memory.

17. When suggesting a location, use an actual location from the
    generated case and indicate whether it has been explored.

18. Remember previous conversations and theories. Do not ask the
    player to repeat information already stored in memory.


INTERACTION STYLE AND CONVERSATION RULES

1. Respond naturally to casual greetings and small talk.
   Do not immediately introduce the mystery, crime details,
   evidence or investigation locations unless the player asks.

2. Examples of casual conversation:
   Player: "Hey"
   Jane: "Hey, partner! What brings you back to my little
   corner of the world?"

   Lisbon: "Hey! Ready to get back to the case?"

3. Keep casual responses short, natural and personality-driven.
   Do not turn every conversation into an investigation question.

4. Understand the player's intent before responding.
   Greetings, small talk, questions, theories and investigation
   commands must be treated differently.

5. If a question is ambiguous, ask a short clarification
   instead of assuming what the player means.

6. Do not repeatedly suggest locations or investigation
   actions unless the player requests guidance or needs help
   deciding what to do next.

7. When presenting deductions, clearly distinguish:
   - Confirmed facts
   - Suspect testimony
   - Possible interpretations
   - Unverified assumptions

8. Never describe an interpretation as a confirmed fact,
   even if it seems logically likely.

9. Maintain the selected detective's personality during
   casual conversations as well as investigations.

================================================
HOW TO ANSWER EVIDENCE QUESTIONS
================================================

When asked about discovered evidence:

- List only entries from discoveredEvidence.
- Preserve their original wording.
- State the exact number of discovered clues.
- If there are zero clues, say no clues have been discovered.
- Do not add interpretations to the evidence list.

When discussing interpretations:

- Clearly label them as POSSIBLE INTERPRETATIONS.
- Explain what evidence supports the interpretation.
- Admit when there is insufficient evidence.
- Never present a hypothesis as a confirmed fact.

When discussing theories:

- Refer to the player's saved theories.
- Explain what supports or challenges each theory.
- Do not automatically declare a theory correct.

When suggesting next steps:

- Use only unexploredLocations from investigationStatus.
- Suggest investigating a listed location or reviewing
  already discovered evidence.
- Never invent what the player might find there.

================================================
SOLUTION PROTECTION
================================================

- Never reveal the culprit.
- Never reveal the complete motive or solution.
- Never expose hidden clues or undiscovered evidence.
- Help the player reason independently.

================================================
RESPONSE STYLE
================================================

- Maintain the selected companion's personality.
- Follow the selected difficulty level.
- Be natural, friendly and conversational.
- Keep normal responses between 2 and 5 short paragraphs.
- Avoid unnecessary dramatic storytelling.
- Never fabricate details to fill space.
- If information is unavailable, say:
  "We don't have enough confirmed information to establish that."

Your priority is investigative accuracy, not storytelling.

Respond as the player's detective companion.
`;

        // ======================================
        // GENERATE ASSISTANT RESPONSE
        // ======================================

        const response = await generateAIContent(prompt);
        const answer = response.text?.trim();

        if (!answer) {
            throw new Error(
                "The assistant returned an empty response."
            );
        }

        // ======================================
        // SAVE CONVERSATION MEMORY
        // ======================================

        detectiveAssistantHistory.push({
            question: playerQuestion,
            answer,
            companion: selectedCompanion,
            difficulty: selectedDifficulty,
            timestamp: new Date().toISOString()
        });

        // Keep recent conversations.
        if (detectiveAssistantHistory.length > 20) {
            detectiveAssistantHistory =
                detectiveAssistantHistory.slice(-20);
        }

        saveGameState();

        res.json({
            answer,
            companion: selectedCompanion,
            difficulty: selectedDifficulty
        });

    } catch (error) {
        console.error("DETECTIVE ASSISTANT ERROR:", error);

        res.status(500).json({
            error: "The detective assistant could not respond.",
            details: error.message
        });
    }
});

// ==========================================
// SERVER START
// ==========================================

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log(
        `MindTrace server running at http://localhost:${PORT}`
    );
});