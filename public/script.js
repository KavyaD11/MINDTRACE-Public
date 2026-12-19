
const generateBtn = document.getElementById("generateBtn");

const loading = document.getElementById("loading");
const mystery = document.getElementById("mystery");

const title = document.getElementById("title");
const description = document.getElementById("description");

const suspects = document.getElementById("suspects");
const locations = document.getElementById("locations");
const clues = document.getElementById("clues");

// ==========================================
// INTERROGATION ELEMENTS
// ==========================================

const interrogationPanel =
    document.getElementById("interrogationPanel");

const interrogationSuspect =
    document.getElementById("interrogationSuspect");

const closeInterrogation =
    document.getElementById("closeInterrogation");

const conversation =
    document.getElementById("conversation");

const questionInput =
    document.getElementById("questionInput");

const askQuestion =
    document.getElementById("askQuestion");

const quitInvestigationBtn =
    document.getElementById("quitInvestigationBtn");

const quitConfirmation =
    document.getElementById("quitConfirmation");

const confirmQuitBtn =
    document.getElementById("confirmQuitBtn");

const cancelQuitBtn =
    document.getElementById("cancelQuitBtn");

let selectedSuspect = null;

// ==========================================
// HOME SCREEN ELEMENTS
// ==========================================

const homeScreen = document.getElementById("homeScreen");
const gameScreen = document.getElementById("gameScreen");

const openCaseBtn = document.getElementById("openCaseBtn");
const optionsBtn = document.getElementById("optionsBtn");
const howToPlayBtn = document.getElementById("howToPlayBtn");
const quitBtn = document.getElementById("quitBtn");


const continueCaseBtn = document.getElementById("continueCaseBtn");
const savedCasePreview = document.getElementById("savedCasePreview");
const savedCaseTitle = document.getElementById("savedCaseTitle");
const savedCaseDetails = document.getElementById("savedCaseDetails");

let savedCaseAvailable = false;

// // DETECTIVE ASSISTANT ELEMENTS
// const detectiveMode = document.getElementById("detectiveMode");
// const assistantConversation = document.getElementById("assistantConversation");
// const assistantInput = document.getElementById("assistantInput");
// const askAssistantBtn = document.getElementById("askAssistantBtn");


// ==========================================
// HOME SCREEN NAVIGATION
// ==========================================

// Open a new case

openCaseBtn.addEventListener("click", async () => {
    // Check the backend before deciding whether confirmation is needed.
    try {
        const response = await fetch("/active-case");

        if (!response.ok) {
            throw new Error("Could not check the current case.");
        }

        const data = await response.json();

        if (data.hasActiveCase) {
            const confirmed = confirm(
                "You have an investigation in progress.\n\n" +
                "Starting a new case will replace your current saved case.\n\n" +
                "Do you want to continue?"
            );

            if (!confirmed) {
                return; // Preserve the existing investigation.
            }
        }

        homeScreen.classList.add("hidden");
        gameScreen.classList.remove("hidden");
        gameScreen.classList.add("active");

        window.scrollTo({ top: 0, behavior: "smooth" });

        await generateMystery();

        // Refresh the home-screen saved-case information.
        await checkForSavedCase();

    } catch (error) {
        console.error("START NEW CASE ERROR:", error);
        alert("Couldn't start a new case. Please try again.");
    }
});


// How to Play
howToPlayBtn.addEventListener("click", () => {
    alert(
        "HOW TO PLAY\n\n" +
        "1. Open a new case.\n" +
        "2. Read the case description.\n" +
        "3. Examine the suspects and locations.\n" +
        "4. Interrogate suspects to learn more.\n" +
        "5. Investigate locations to discover clues.\n" +
        "6. Use the evidence to solve the mystery."
    );
});

// ==========================================
// GENERATE MYSTERY
// ==========================================

generateBtn.addEventListener("click", generateMystery);

async function generateMystery() {
    loading.classList.remove("hidden");
    mystery.classList.add("hidden");
    interrogationPanel.classList.add("hidden");

    generateBtn.disabled = true;
    openCaseBtn.disabled = true;

    try {
        const response = await fetch("/generate-mystery", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            }
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.error || "Failed to generate mystery."
            );
        }

        // Display case information
        title.textContent = data.title || "Untitled Case";
        description.textContent = data.description || "";

        // ==========================================
        // DISPLAY SUSPECTS
        // ==========================================

        suspects.replaceChildren();

        (data.suspects || []).forEach((suspect, index) => {
            const card = document.createElement("div");
            card.className = "suspect-card";

            const number = document.createElement("div");
            number.className = "suspect-number";
            number.textContent =
                `SUSPECT ${String(index + 1).padStart(2, "0")}`;

            const name = document.createElement("div");
            name.className = "suspect-name";
            name.textContent = suspect;

            const button = document.createElement("button");
            button.className = "investigate-btn";
            button.textContent = "🔎 Investigate";

            button.addEventListener("click", () => {
                openInterrogation(suspect);
            });

            card.append(number, name, button);
            suspects.appendChild(card);
        });

        // Populate accusation dropdown for new mystery
        populateAccusationSuspects(data.suspects);

        // ==========================================
        // DISPLAY LOCATIONS
        // ==========================================

        locations.replaceChildren();

        (data.locations || []).forEach((location) => {
            const element = document.createElement("div");
            element.className = "location";

            const locationName = document.createElement("span");
            locationName.textContent = `📍 ${location}`;

            const button = document.createElement("button");
            button.className = "investigate-location-btn";
            button.textContent = "🔎 Investigate";

            button.addEventListener("click", () => {
                investigateLocation(location, button);
            });

            element.append(locationName, button);
            locations.appendChild(element);
        });

        // ==========================================
        // DISPLAY INITIAL CLUES
        // ==========================================

        clues.replaceChildren();

        (data.clues || []).forEach((clue, index) => {
            const clueText =
                typeof clue === "string" ? clue : clue.text;

            addClue(
                clueText || "Evidence description unavailable.",
                `CLUE ${String(index + 1).padStart(2, "0")}`
            );
        });

        // Reset interrogation panel
        selectedSuspect = null;

        // Show the generated case
        mystery.classList.remove("hidden");
        resetCompanionSelection();

        window.scrollTo({
            top: 0,
            behavior: "smooth"
        });

    } catch (error) {
        console.error("MYSTERY GENERATION ERROR:", error);

        alert(
            "Something went wrong while generating the mystery.\n\n" +
            error.message +
            "\n\nCheck the VS Code terminal for details."
        );

    } finally {
        loading.classList.add("hidden");
        generateBtn.disabled = false;
        openCaseBtn.disabled = false;
    }
}


function renderMystery(data) {
    title.textContent = data.title || "Untitled Case";
    description.textContent = data.description || "";

    // Render suspects
    suspects.replaceChildren();

    (data.suspects || []).forEach((suspect, index) => {
        const card = document.createElement("div");
        card.className = "suspect-card";

        const number = document.createElement("div");
        number.className = "suspect-number";
        number.textContent =
            `SUSPECT ${String(index + 1).padStart(2, "0")}`;

        const name = document.createElement("div");
        name.className = "suspect-name";
        name.textContent = suspect;

        const button = document.createElement("button");
        button.className = "investigate-btn";
        button.textContent = "🔎 Investigate";

        button.addEventListener("click", () => {
            openInterrogation(suspect);
        });

        card.append(number, name, button);
        suspects.appendChild(card);
    });

    // Populate accusation dropdown for restored mystery
    populateAccusationSuspects(data.suspects);

    // Render locations
    locations.replaceChildren();

    (data.locations || []).forEach(location => {
        const element = document.createElement("div");
        element.className = "location";

        const locationName = document.createElement("span");
        locationName.textContent = `📍 ${location}`;

        const button = document.createElement("button");
        button.className = "investigate-location-btn";
        button.textContent = "🔎 Investigate";

        button.addEventListener("click", () => {
            investigateLocation(location, button);
        });

        element.append(locationName, button);
        locations.appendChild(element);
    });

    // Render clues already discovered
    clues.replaceChildren();

    (data.discoveredClues || data.clues || []).forEach((clue, index) => {
        const clueText =
            typeof clue === "string" ? clue : clue.text;

        addClue(
            clueText || "Evidence description unavailable.",
            `CLUE ${String(index + 1).padStart(2, "0")}`
        );
    });

    selectedSuspect = null;
    interrogationPanel.classList.add("hidden");
    mystery.classList.remove("hidden");
}

// ==========================================
// OPEN INTERROGATION
// ==========================================


async function openInterrogation(suspect) {
    selectedSuspect = suspect;
    interrogationSuspect.textContent = suspect;

    conversation.replaceChildren();
    questionInput.value = "";

    interrogationPanel.classList.remove("hidden");

    // Show a temporary loading message while history is fetched.
    addMessage(
        suspect,
        "Reviewing the previous interview...",
        "suspect-message"
    );

    try {
        const response = await fetch("/active-case");

        if (!response.ok) {
            throw new Error("Could not load interview history.");
        }

        const data = await response.json();

        if (!data.hasActiveCase) {
            throw new Error("No active investigation was found.");
        }

        // Clear the temporary message.
        conversation.replaceChildren();

        const history =
            data.interrogationHistory?.[suspect] || [];

        if (history.length === 0) {
            addMessage(
                suspect,
                "What would you like to know?",
                "suspect-message"
            );
        } else {
            // Restore every saved question and response in order.
            history.forEach(entry => {
                addMessage(
                    "YOU",
                    entry.question,
                    "player-message"
                );

                addMessage(
                    suspect,
                    entry.answer,
                    "suspect-message"
                );
            });
        }

        interrogationPanel.scrollIntoView({
            behavior: "smooth",
            block: "center"
        });

        conversation.scrollTop = conversation.scrollHeight;
        questionInput.focus();

    } catch (error) {
        console.error("INTERROGATION RESTORE ERROR:", error);

        conversation.replaceChildren();

        addMessage(
            suspect,
            "I couldn't retrieve the previous interview. Please try again.",
            "suspect-message"
        );
    }
}


// ==========================================
// CLOSE INTERROGATION
// ==========================================

closeInterrogation.addEventListener("click", () => {
    interrogationPanel.classList.add("hidden");
    selectedSuspect = null;
});

// ==========================================
// ASK A SUSPECT A QUESTION
// ==========================================

askQuestion.addEventListener("click", askSuspect);

questionInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
        askSuspect();
    }
});

async function askSuspect() {
    const question = questionInput.value.trim();

    if (!selectedSuspect || !question) {
        return;
    }

    const suspectBeingQuestioned = selectedSuspect;

    addMessage("YOU", question, "player-message");

    questionInput.value = "";
    askQuestion.disabled = true;
    questionInput.disabled = true;

    const thinkingMessage = addMessage(
        suspectBeingQuestioned,
        "Thinking...",
        "suspect-message"
    );

    try {
        const response = await fetch("/interrogate", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                suspect: suspectBeingQuestioned,
                question: question
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.error || "Interrogation failed."
            );
        }

        thinkingMessage.querySelector("p").textContent =
            data.answer || "The suspect has nothing to say.";

    } catch (error) {
        console.error("INTERROGATION ERROR:", error);

        thinkingMessage.querySelector("p").textContent =
            "I couldn't get a response. Please try again.";

    } finally {
        askQuestion.disabled = false;
        questionInput.disabled = false;

        if (!interrogationPanel.classList.contains("hidden")) {
            questionInput.focus();
        }
    }
}

// ==========================================
// ADD A CONVERSATION MESSAGE
// ==========================================

function addMessage(label, text, className) {
    const message = document.createElement("div");
    message.className = className;

    const messageLabel = document.createElement("span");
    messageLabel.className = "message-label";
    messageLabel.textContent = label;

    const paragraph = document.createElement("p");
    paragraph.textContent = text;

    message.append(messageLabel, paragraph);
    conversation.appendChild(message);

    conversation.scrollTop = conversation.scrollHeight;

    return message;
}

// ==========================================
// INVESTIGATE A LOCATION
// ==========================================

async function investigateLocation(location, button) {
    button.disabled = true;

    const originalText = button.textContent;
    button.textContent = "Investigating...";

    try {
        const response = await fetch("/investigate", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                location: location
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.error || "Failed to investigate location."
            );
        }

        if (data.clue) {
            addClue(data.clue, "CLUE DISCOVERED");
        } else {
            alert(
                data.message || "You found nothing useful here."
            );
        }

    } catch (error) {
        console.error("LOCATION INVESTIGATION ERROR:", error);

        alert(
            error.message ||
            "Something went wrong while investigating this location."
        );

    } finally {
        button.disabled = false;
        button.textContent = originalText;
    }
}

// ==========================================
// ADD A CLUE TO THE EVIDENCE SECTION
// ==========================================

function addClue(clue, label = "CLUE DISCOVERED") {
    const element = document.createElement("div");
    element.className = "clue";

    const number = document.createElement("span");
    number.className = "clue-number";
    number.textContent = label;

    const description = document.createElement("p");
    description.textContent =
        typeof clue === "string" ? clue : clue.text || "";

    element.append(number, description);
    clues.appendChild(element);
}


async function checkForSavedCase() {
    try {
        const response = await fetch("/active-case");

        if (!response.ok) {
            throw new Error("Could not check for a saved case.");
        }

        const data = await response.json();

        savedCaseAvailable = data.hasActiveCase === true;

        if (savedCaseAvailable) {
            continueCaseBtn.classList.remove("hidden");
            savedCasePreview.classList.remove("hidden");

            savedCaseTitle.textContent =
                data.title || "Untitled Case";

            savedCaseDetails.textContent =
                `${(data.suspects || []).length} suspects · ` +
                `${(data.locations || []).length} locations · ` +
                `${(data.discoveredClues || []).length} clues discovered`;

            openCaseBtn.textContent = "▶  Start a New Case";
        } else {
            continueCaseBtn.classList.add("hidden");
            savedCasePreview.classList.add("hidden");

            openCaseBtn.textContent = "▶  Open a New Case";
        }

    } catch (error) {
        console.error("SAVED CASE CHECK ERROR:", error);

        savedCaseAvailable = false;
        continueCaseBtn.classList.add("hidden");
        savedCasePreview.classList.add("hidden");
    }
}


checkForSavedCase()

continueCaseBtn.addEventListener("click", async () => {
    if (!savedCaseAvailable) return;

    try {
        const response = await fetch("/active-case");
        const data = await response.json();

        if (!response.ok || !data.hasActiveCase) {
            alert("Your saved case could not be found.");
            await checkForSavedCase();
            return;
        }

        homeScreen.classList.add("hidden");
        gameScreen.classList.remove("hidden");
        gameScreen.classList.add("active");

        // We'll restore the actual case content next.
        renderMystery(data);

        await restoreCompanionSettings(data);



    } catch (error) {
        console.error("RESUME CASE ERROR:", error);
        alert("Couldn't resume your investigation. Please try again.");
    }
});

// ==========================================
// POPULATE FINAL ACCUSATION SUSPECTS
// ==========================================

function populateAccusationSuspects(suspectList) {
    const suspectSelect =
        document.getElementById("accusationSuspect");

    suspectSelect.replaceChildren();

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Select your suspect...";
    placeholder.disabled = true;
    placeholder.selected = true;

    suspectSelect.appendChild(placeholder);

    (suspectList || []).forEach(suspect => {
        const option = document.createElement("option");

        option.value = suspect;
        option.textContent = suspect;

        suspectSelect.appendChild(option);
    });
}


// ==========================================
// FINAL ACCUSATION SUBMISSION
// ==========================================

const accusationForm = document.getElementById("accusationForm");
const accusationSuspect = document.getElementById("accusationSuspect");
const accusationReason = document.getElementById("accusationReason");
const submitAccusationBtn = document.getElementById("submitAccusationBtn");
const accusationResult = document.getElementById("accusationResult");

accusationForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const suspect = accusationSuspect.value;
    const motive = accusationReason.value.trim();

    if (!suspect || !motive) {
        alert("Please select a suspect and explain your reasoning.");
        return;
    }

    submitAccusationBtn.disabled = true;
    submitAccusationBtn.textContent = "Evaluating accusation...";

    accusationResult.classList.add("hidden");
    accusationResult.replaceChildren();

    try {
        const response = await fetch("/accuse", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                suspect,
                motive
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Accusation failed.");
        }

        accusationResult.classList.remove("hidden");

        // ==================================
        // INCORRECT ACCUSATION
        // ==================================

        if (!data.correct) {
            accusationResult.className =
                "accusation-result incorrect-result";

            const heading = document.createElement("h3");
            heading.textContent = "❌ ACCUSATION REJECTED";

            const message = document.createElement("p");
            message.textContent = data.message;

            const hint = document.createElement("p");
            hint.textContent =
                "The investigation is not over. Examine the evidence again.";

            accusationResult.append(heading, message, hint);

            submitAccusationBtn.disabled = false;
            submitAccusationBtn.textContent =
                "⚖️ Submit Final Accusation";

            return;
        }

        // ==================================
        // CORRECT ACCUSATION
        // ==================================

        accusationResult.className =
            "accusation-result correct-result";

        const heading = document.createElement("h2");
        heading.textContent = "🏆 CASE SOLVED";

        const subtitle = document.createElement("p");
        subtitle.textContent =
            "The evidence has finally revealed the truth.";

        const culprit = document.createElement("h3");
        culprit.textContent =
            `The Culprit: ${data.actualCulprit}`;

        const motiveHeading = document.createElement("h3");
        motiveHeading.textContent = "The Motive";

        const motiveText = document.createElement("p");
        motiveText.textContent = data.actualMotive;

        const solutionHeading = document.createElement("h3");
        solutionHeading.textContent = "The Complete Solution";

        const solutionText = document.createElement("p");
        solutionText.textContent = data.solution;

        accusationResult.append(
            heading,
            subtitle,
            culprit,
            motiveHeading,
            motiveText,
            solutionHeading,
            solutionText
        );

        // Display the chronological timeline
        if (Array.isArray(data.timeline) && data.timeline.length > 0) {
            const timelineHeading = document.createElement("h3");
            timelineHeading.textContent = "🕰️ Case Timeline";

            const timelineList = document.createElement("ul");

            data.timeline.forEach(event => {
                const item = document.createElement("li");
                item.textContent = event;
                timelineList.appendChild(item);
            });

            accusationResult.append(
                timelineHeading,
                timelineList
            );
        }

        submitAccusationBtn.disabled = true;
        submitAccusationBtn.textContent = "✓ Case Solved";

        accusationForm.querySelectorAll("input, select, textarea")
            .forEach(element => {
                element.disabled = true;
            });

        accusationResult.scrollIntoView({
            behavior: "smooth",
            block: "center"
        });

    } catch (error) {
        console.error("ACCUSATION ERROR:", error);

        alert(error.message || "Something went wrong. Please try again.");

        submitAccusationBtn.disabled = false;
        submitAccusationBtn.textContent =
            "⚖️ Submit Final Accusation";
    }
});

// =====================================
// QUIT INVESTIGATION & REVEAL SOLUTION
// =====================================

const solutionReveal =
    document.getElementById("solutionReveal");

const solutionContent =
    document.getElementById("solutionContent");

const returnHomeBtn =
    document.getElementById("returnHomeBtn");


// Show quit confirmation
quitInvestigationBtn.addEventListener("click", () => {
    quitConfirmation.classList.remove("hidden");
    quitConfirmation.scrollIntoView({
        behavior: "smooth",
        block: "center"
    });
});


// Continue investigation
cancelQuitBtn.addEventListener("click", () => {
    quitConfirmation.classList.add("hidden");
});

// QUIT INVESTIGATION

quitInvestigationBtn.addEventListener("click", () => {
    quitConfirmation.classList.remove("hidden");
});

cancelQuitBtn.addEventListener("click", () => {
    quitConfirmation.classList.add("hidden");
});

// Reveal the complete solution
confirmQuitBtn.addEventListener("click", async () => {
    try {
        confirmQuitBtn.disabled = true;

        const response = await fetch("/reveal-solution");

        if (!response.ok) {
            throw new Error("Could not retrieve the solution.");
        }

        const data = await response.json();

        solutionContent.innerHTML = `
            <h3>${data.title}</h3>

            <p><strong>THE CULPRIT:</strong> ${data.culprit}</p>

            <p><strong>MOTIVE:</strong> ${data.motive}</p>

            <h3>THE COMPLETE EXPLANATION</h3>
            <p>${data.solution}</p>

            <h3>CHRONOLOGICAL TIMELINE</h3>
            <ul>
                ${data.timeline.map(item => `<li>${item}</li>`).join("")}
            </ul>
        `;

        quitConfirmation.classList.add("hidden");
        accusationSection.classList.add("hidden");
        quitInvestigationBtn.classList.add("hidden");

        solutionReveal.classList.remove("hidden");

        solutionReveal.scrollIntoView({
            behavior: "smooth"
        });

    } catch (error) {
        console.error("SOLUTION REVEAL ERROR:", error);
        alert("Could not reveal the solution. Please try again.");
    } finally {
        confirmQuitBtn.disabled = false;
    }
});

// Return to home screen and end the saved case
returnHomeBtn.addEventListener("click", async () => {
    try {
        const response = await fetch("/end-case", {
            method: "POST"
        });

        if (!response.ok) {
            throw new Error("Could not end the case.");
        }

        solutionReveal.classList.add("hidden");
        gameScreen.classList.add("hidden");
        gameScreen.classList.remove("active");

        homeScreen.classList.remove("hidden");

        await checkForSavedCase();

    } catch (error) {
        console.error("RETURN HOME ERROR:", error);
        alert("Could not return to the home screen.");
    }
});


// ==========================================
// DETECTIVE ASSISTANT FRONTEND
// ==========================================


// ==========================================
// AGENTIC AI DETECTIVE COMPANION
// ==========================================

const companionSelection = document.getElementById("companionSelection");
const selectJaneBtn = document.getElementById("selectJaneBtn");
const selectLisbonBtn = document.getElementById("selectLisbonBtn");
const confirmCompanionBtn = document.getElementById("confirmCompanionBtn");
const initialDifficultyPicker = document.getElementById("initialDifficultyPicker");

const companionWidget = document.getElementById("companionWidget");
const companionLauncher = document.getElementById("companionLauncher");
const companionPanel = document.getElementById("companionPanel");
const companionAvatar = document.getElementById("companionAvatar");
const companionPanelAvatar = document.getElementById("companionPanelAvatar");
const companionName = document.getElementById("companionName");
const companionStatus = document.getElementById("companionStatus");
const companionPicker = document.getElementById("companionPicker");
const difficultyPicker = document.getElementById("difficultyPicker");

const chatModeBtn = document.getElementById("chatModeBtn");
const talkModeBtn = document.getElementById("talkModeBtn");
const assistantChatView = document.getElementById("assistantChatView");
const assistantTalkView = document.getElementById("assistantTalkView");

const assistantConversation = document.getElementById("assistantConversation");
const assistantInput = document.getElementById("assistantInput");
const askAssistantBtn = document.getElementById("askAssistantBtn");

const talkStatus = document.getElementById("talkStatus");
const talkButton = document.getElementById("talkButton");
const closeCompanionBtn = document.getElementById("closeCompanionBtn");

const companionProfiles = {
    jane: {
        name: "Patrick Jane",
        label: "THE OBSERVER",
        image: "/MINDTRACE(Patrick).png"
    },
    lisbon: {
        name: "Teresa Lisbon",
        label: "THE INVESTIGATOR",
        image: "/MINDTRACE(Teresa).png"
    }
};

let selectedCompanion = null;
let selectedDifficulty = "medium";
let assistantBusy = false;
let recognition = null;
let isListening = false;


// ==========================================
// CHARACTER SELECTION
// ==========================================

function highlightSelectedDetective(companion) {
    selectedCompanion = companion;

    selectJaneBtn.classList.toggle("selected", companion === "jane");
    selectLisbonBtn.classList.toggle("selected", companion === "lisbon");

    selectJaneBtn.querySelector(".choice-indicator").textContent =
        companion === "jane" ? "✓ SELECTED" : "SELECT";

    selectLisbonBtn.querySelector(".choice-indicator").textContent =
        companion === "lisbon" ? "✓ SELECTED" : "SELECT";

    confirmCompanionBtn.disabled = false;
}

selectJaneBtn.addEventListener("click", () => {
    highlightSelectedDetective("jane");
});

selectLisbonBtn.addEventListener("click", () => {
    highlightSelectedDetective("lisbon");
});

function setCompanion(companion, difficulty = "medium") {
    selectedCompanion = companionProfiles[companion] ? companion : "jane";

    selectedDifficulty = ["easy", "medium", "hard"].includes(difficulty)
        ? difficulty
        : "medium";

    const profile = companionProfiles[selectedCompanion];

    if (companionAvatar) companionAvatar.src = profile.image;
    if (companionPanelAvatar) companionPanelAvatar.src = profile.image;

    if (companionName) companionName.textContent = profile.name;
    if (companionStatus) companionStatus.textContent = profile.label;

    if (companionPicker) companionPicker.value = selectedCompanion;
    if (difficultyPicker) difficultyPicker.value = selectedDifficulty;
    if (initialDifficultyPicker) initialDifficultyPicker.value = selectedDifficulty;
}

async function saveDetectiveSettings() {
    try {
        const response = await fetch("/detective-settings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                companion: selectedCompanion,
                difficulty: selectedDifficulty
            })
        });

        if (!response.ok) {
            console.warn("Detective settings could not be saved.");
        }
    } catch (error) {
        console.error("DETECTIVE SETTINGS ERROR:", error);
    }
}

confirmCompanionBtn.addEventListener("click", async () => {
    if (!selectedCompanion) return;

    selectedDifficulty = initialDifficultyPicker.value;

    setCompanion(selectedCompanion, selectedDifficulty);

    await saveDetectiveSettings();

    companionSelection.classList.add("hidden");
    companionWidget.classList.remove("hidden");

    openCompanion();

    restoreAssistantHistory([]);
});


// ==========================================
// COMPANION PANEL
// ==========================================

function openCompanion() {
    companionPanel.classList.add("open");
    companionPanel.setAttribute("aria-hidden", "false");
    companionLauncher.setAttribute("aria-expanded", "true");
}

function closeCompanion() {
    companionPanel.classList.remove("open");
    companionPanel.setAttribute("aria-hidden", "true");
    companionLauncher.setAttribute("aria-expanded", "false");
    stopListening();
}

companionLauncher.addEventListener("click", () => {
    if (companionPanel.classList.contains("open")) {
        closeCompanion();
    } else {
        openCompanion();
    }
});

closeCompanionBtn.addEventListener("click", closeCompanion);


// ==========================================
// CHANGE DETECTIVE / DIFFICULTY
// ==========================================

companionPicker.addEventListener("change", async () => {
    setCompanion(companionPicker.value, selectedDifficulty);
    await saveDetectiveSettings();
    restoreAssistantHistory([]);
});

difficultyPicker.addEventListener("change", async () => {
    setCompanion(selectedCompanion, difficultyPicker.value);
    await saveDetectiveSettings();
});


// ==========================================
// CHAT AND TALK MODES
// ==========================================

function setAssistantMode(mode) {
    const talk = mode === "talk";

    assistantChatView.classList.toggle("hidden", talk);
    assistantTalkView.classList.toggle("hidden", !talk);

    chatModeBtn.classList.toggle("active", !talk);
    talkModeBtn.classList.toggle("active", talk);

    if (!talk) assistantInput.focus();

    if (talk && !("webkitSpeechRecognition" in window || "SpeechRecognition" in window)) {
        talkStatus.textContent =
            "Voice input is not supported in this browser. Please use Chat mode.";
    }
}

chatModeBtn.addEventListener("click", () => setAssistantMode("chat"));
talkModeBtn.addEventListener("click", () => setAssistantMode("talk"));


// ==========================================
// RESTORE CONVERSATION HISTORY
// ==========================================

function restoreAssistantHistory(history = []) {
    assistantConversation.replaceChildren();

    if (!history.length) {
        const name = companionProfiles[selectedCompanion]?.name || "DETECTIVE";

        addAssistantMessage(
            name.toUpperCase(),
            "Hey! I'm ready to investigate with you. What would you like to look into?",
            "assistant-message"
        );

        return;
    }

    history.forEach(item => {
        addAssistantMessage("YOU", item.question, "player-message");

        const profile = companionProfiles[item.companion || selectedCompanion];

        addAssistantMessage(
            profile ? profile.name.toUpperCase() : "DETECTIVE",
            item.answer,
            "assistant-message"
        );
    });
}


// ==========================================
// SEND QUESTION TO DETECTIVE
// ==========================================

async function sendAssistantQuestion(question, speakReply = false) {
    if (!question || assistantBusy || !selectedCompanion) return;

    assistantBusy = true;

    addAssistantMessage("YOU", question, "player-message");

    assistantInput.value = "";
    assistantInput.disabled = true;
    askAssistantBtn.disabled = true;

    const profile = companionProfiles[selectedCompanion];

    const thinking = addAssistantMessage(
        profile.name.toUpperCase(),
        "Reviewing the case files...",
        "assistant-message"
    );

    try {
        const response = await fetch("/detective-assistant", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                question,
                companion: selectedCompanion,
                difficulty: selectedDifficulty
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Assistant request failed.");
        }

        thinking.querySelector("p").textContent =
            data.answer || "No response received.";

        if (speakReply) speakText(data.answer || "");

    } catch (error) {
        console.error("DETECTIVE ASSISTANT ERROR:", error);

        thinking.querySelector("p").textContent =
            error.message || "The detective could not respond.";

    } finally {
        assistantBusy = false;
        assistantInput.disabled = false;
        askAssistantBtn.disabled = false;
        assistantInput.focus();
    }
}

askAssistantBtn.addEventListener("click", () => {
    sendAssistantQuestion(assistantInput.value.trim());
});

assistantInput.addEventListener("keydown", event => {
    if (event.key === "Enter") {
        sendAssistantQuestion(assistantInput.value.trim());
    }
});


// ==========================================
// DISPLAY CHAT MESSAGES
// ==========================================

function addAssistantMessage(label, message, className) {
    const element = document.createElement("div");
    element.className = className;

    const messageLabel = document.createElement("span");
    messageLabel.className = "message-label";
    messageLabel.textContent = label;

    const paragraph = document.createElement("p");
    paragraph.textContent = message;

    element.append(messageLabel, paragraph);
    assistantConversation.appendChild(element);

    assistantConversation.scrollTop =
        assistantConversation.scrollHeight;

    return element;
}


// ==========================================
// VOICE REPLIES
// ==========================================


function getDetectiveVoice(companion) {
    const voices = window.speechSynthesis.getVoices();

    const englishVoices = voices.filter(voice =>
        voice.lang.toLowerCase().startsWith("en")
    );

    if (companion === "jane") {
        const preferredMaleVoices = [
            "Microsoft David",
            "Microsoft Ryan",
            "Google UK English Male",
            "Daniel",
            "David",
            "Guy",
            "Oliver"
        ];

        return englishVoices.find(voice =>
            preferredMaleVoices.some(name =>
                voice.name.toLowerCase().includes(name.toLowerCase())
            )
        ) || englishVoices.find(voice =>
            /male|david|daniel|ryan|guy/i.test(voice.name)
        );

    } else {
        const preferredFemaleVoices = [
            "Microsoft Zira",
            "Microsoft Aria",
            "Microsoft Jenny",
            "Samantha",
            "Google US English",
            "Zira"
        ];

        return englishVoices.find(voice =>
            preferredFemaleVoices.some(name =>
                voice.name.toLowerCase().includes(name.toLowerCase())
            )
        );
    }
}

function speakText(text) {
    if (!("speechSynthesis" in window) || !text) return;

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);

    const voice = getDetectiveVoice(selectedCompanion);

    if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
    } else {
        utterance.lang = "en-US";
    }

    utterance.rate = selectedCompanion === "jane" ? 0.96 : 0.94;
    utterance.pitch = selectedCompanion === "jane" ? 0.95 : 1.0;

    window.speechSynthesis.speak(utterance);
}



// ==========================================
// VOICE INPUT
// ==========================================

function stopListening() {
    if (recognition && isListening) {
        recognition.stop();
    }

    isListening = false;

    if (talkButton) {
        talkButton.textContent = "🎙 Start speaking";
    }
}

talkButton.addEventListener("click", () => {
    if (isListening) {
        stopListening();
        return;
    }

    const SpeechRecognition =
        window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
        talkStatus.textContent =
            "Speech recognition is unavailable. Try Chrome or Edge.";
        return;
    }

    recognition = new SpeechRecognition();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onstart = () => {
        isListening = true;
        talkButton.textContent = "■ Stop listening";
        talkStatus.textContent = "Listening... Speak your question.";
    };

    recognition.onresult = event => {
        const question = event.results[0][0].transcript.trim();

        talkStatus.textContent = `You said: "${question}"`;

        sendAssistantQuestion(question, true);
    };

    recognition.onerror = event => {
        talkStatus.textContent =
            event.error === "not-allowed"
                ? "Microphone permission was denied."
                : `Voice input error: ${event.error}`;
    };

    recognition.onend = () => {
        isListening = false;
        talkButton.textContent = "🎙 Start speaking";
    };

    recognition.start();
});


// ==========================================
// NEW CASE / RESTORE CASE COMPANION STATE
// ==========================================

function resetCompanionSelection() {
    selectedCompanion = null;
    selectedDifficulty = "medium";

    selectJaneBtn.classList.remove("selected");
    selectLisbonBtn.classList.remove("selected");

    selectJaneBtn.querySelector(".choice-indicator").textContent = "SELECT";
    selectLisbonBtn.querySelector(".choice-indicator").textContent = "SELECT";

    confirmCompanionBtn.disabled = true;

    companionSelection.classList.remove("hidden");
    companionWidget.classList.add("hidden");

    closeCompanion();
    restoreAssistantHistory([]);
}

async function restoreCompanionSettings(data) {
    const settings = data.companionSettings || {};

    const companion = settings.companion;
    const difficulty = settings.difficulty;

    if (!companionProfiles[companion]) {
        resetCompanionSelection();
        return;
    }

    setCompanion(companion, difficulty);

    companionSelection.classList.add("hidden");
    companionWidget.classList.remove("hidden");

    restoreAssistantHistory(data.detectiveAssistantHistory || []);
}


// Initial state: wait for the player to choose.
resetCompanionSelection();
setAssistantMode("chat");


// Display an assistant conversation message
function addAssistantMessage(label, message, className) {
    const element = document.createElement("div");
    element.className = className;

    const messageLabel = document.createElement("span");
    messageLabel.className = "message-label";
    messageLabel.textContent = label;

    const paragraph = document.createElement("p");
    paragraph.textContent = message;

    element.append(messageLabel, paragraph);
    assistantConversation.appendChild(element);

    assistantConversation.scrollTop =
        assistantConversation.scrollHeight;

    return element;
}