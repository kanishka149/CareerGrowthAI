const userInput = document.getElementById("userInput");
const sendBtn = document.getElementById("sendBtn");
const chatMessages = document.getElementById("chatMessages");

const attachBtn = document.getElementById("attachBtn");
const fileInput = document.getElementById("fileInput");
const fileName = document.getElementById("fileName");

const sidebar = document.getElementById("sidebar");
const mobileMenu = document.getElementById("mobileMenu");

const welcomeSection = document.querySelector(".welcome-section");
const menuItems = document.querySelectorAll(".menu-item");

let selectedFile = null;

// Store conversations in browser storage
const STORAGE_KEY = "careerGrowthConversations";

let conversations = [];

try {
    conversations = JSON.parse(
        localStorage.getItem(STORAGE_KEY)
    ) || [];
} catch (error) {
    conversations = [];
}

let currentConversationId = null;


// Save conversations
function saveConversations() {
    localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(conversations)
    );
}


// Find current conversation
function getCurrentConversation() {
    return conversations.find(function(chat) {
        return chat.id === currentConversationId;
    });
}


// Save a message
function saveMessage(role, message) {

    let conversation = getCurrentConversation();

    // Create a new conversation if needed
    if (!conversation) {

        conversation = {
            id: Date.now().toString(),
            title: message.substring(0, 40),
            updatedAt: new Date().toISOString(),
            messages: []
        };

        conversations.unshift(conversation);

        currentConversationId = conversation.id;
    }

    conversation.messages.push({
        role: role,
        text: message
    });

    conversation.updatedAt = new Date().toISOString();

    saveConversations();
}


// Add message to chat screen
function addMessage(message, className, shouldSave = true) {

    const messageElement = document.createElement("div");

    messageElement.classList.add("message", className);
    messageElement.textContent = message;

    chatMessages.appendChild(messageElement);

    messageElement.scrollIntoView({
        behavior: "smooth",
        block: "nearest"
    });

    if (shouldSave) {

        const role =
            className === "user-message" ? "user" : "ai";

        saveMessage(role, message);
    }
}


// Send message to Flask backend
async function sendMessage() {

    const message = userInput.value.trim();

    if (message === "") {
        return;
    }

    // Display and save user message
    addMessage(message, "user-message");

    userInput.value = "";

    // Save attachment name if selected
    if (selectedFile !== null) {

        addMessage(
            "Attached file: " + selectedFile.name,
            "user-message"
        );
    }

    selectedFile = null;
    fileInput.value = "";
    fileName.textContent = "";

    // Disable button while processing
    sendBtn.disabled = true;

    const controller = new AbortController();

    const timeout = setTimeout(function() {
        controller.abort();
    }, 60000);

    try {

        const response = await fetch(
            "http://127.0.0.1:5000/chat",
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    message: message
                }),

                signal: controller.signal
            }
        );

        if (!response.ok) {

            const errorText = await response.text();

            throw new Error(
                "Server Error (" +
                response.status +
                "): " +
                errorText
            );
        }

        const data = await response.json();

        // Display and save AI response
        addMessage(
            data.reply || "Gemini returned an empty response.",
            "ai-message"
        );

    }

    catch (error) {

        console.error("Chat Error:", error);

        if (error.name === "AbortError") {

            addMessage(
                "The request took too long. Please try again.",
                "ai-message"
            );

        }

        else if (error instanceof TypeError) {

            addMessage(
                "Cannot connect to Flask. Check whether the backend is running.",
                "ai-message"
            );

        }

        else {

            addMessage(
                "Error: " + error.message,
                "ai-message"
            );

        }

    }

    finally {

        clearTimeout(timeout);
        sendBtn.disabled = false;

    }
}


// Send button
sendBtn.addEventListener("click", sendMessage);


// Enter key
userInput.addEventListener("keydown", function(event) {

    if (event.key === "Enter") {
        event.preventDefault();
        sendMessage();
    }

});


// Attachment button
attachBtn.addEventListener("click", function() {
    fileInput.click();
});


// Select file
fileInput.addEventListener("change", function() {

    if (fileInput.files.length > 0) {

        selectedFile = fileInput.files[0];

        fileName.textContent =
            "Selected: " + selectedFile.name;
    }

});


// Feature buttons
const featureButtons =
    document.querySelectorAll(".feature-btn");

featureButtons.forEach(function(button) {

    button.addEventListener("click", function() {

        userInput.value = button.dataset.prompt;
        userInput.focus();

    });

});


// Create Progress screen
const progressView = document.createElement("div");

progressView.id = "progressView";
progressView.className = "progress-view";

welcomeSection.parentElement.insertBefore(
    progressView,
    welcomeSection.nextSibling
);


// Create other feature screen
const featureView = document.createElement("div");

featureView.id = "featureView";
featureView.className = "progress-view";

welcomeSection.parentElement.insertBefore(
    featureView,
    progressView.nextSibling
);


// Hide all screens
function hideAllScreens() {

    welcomeSection.style.display = "none";
    progressView.style.display = "none";
    featureView.style.display = "none";

}


// Show home screen
function showHome() {

    // Keep the completed assessment result visible
    if (
        window.currentAssessment &&
        window.currentAssessment.completed
    ) {
        hideAllScreens();

        featureView.style.display = "block";
        welcomeSection.style.display = "none";
        progressView.style.display = "none";

        return;
    }

    hideAllScreens();
    welcomeSection.style.display = "";
}

// Set active sidebar button
function setActiveMenu(selectedItem) {

    menuItems.forEach(function(item) {

        item.classList.remove("active");

        if (item.dataset.feature === selectedItem) {
            item.classList.add("active");
        }

    });

}


// Show previous conversations
function showProgress() {

    hideAllScreens();

    progressView.style.display = "block";

    renderProgress();
}


// Display conversation list
let weeklyChart = null;

async function renderProgress() {

    progressView.innerHTML = "";

    // Main heading
    const heading = document.createElement("h1");
    heading.textContent = "My Progress";
    progressView.appendChild(heading);

    // Assessment section
    const assessmentSection = document.createElement("div");
    assessmentSection.className = "assessment-dashboard";

    assessmentSection.innerHTML = `
        <h2>Assessment Performance</h2>
        <p>Track your weekly learning improvement.</p>

        <div class="progress-chart-card">
            <h3>Weekly Score Trend</h3>
            <canvas id="weeklyScoreChart"></canvas>
            <p id="chartMessage"></p>
        </div>
    `;

    progressView.appendChild(assessmentSection);

    // Fetch real weekly scores from Flask
    try {

        const response = await fetch(
            "http://127.0.0.1:5000/weekly-progress",
            {
                credentials:"include"
            }
        );

        if (!response.ok) {
            throw new Error("Could not load weekly progress.");
        }

        const data = await response.json();

        const weeklyData = data.weekly_progress || [];

        const message = document.getElementById("chartMessage");

        if (weeklyData.length === 0) {

            message.textContent =
                "Complete your first skill assessment to see your progress graph.";

        } else {

            // API returns newest week first.
            // Reverse it to show oldest week first.
            weeklyData.reverse();

            const labels = weeklyData.map(item => item.week);
            const scores = weeklyData.map(item => item.average_score);

            const canvas = document.getElementById("weeklyScoreChart");

            if (weeklyChart) {
                weeklyChart.destroy();
            }

            weeklyChart = new Chart(canvas, {
                type: "line",

                data: {
                    labels: labels,

                    datasets: [{
                        label: "Average Assessment Score",
                        data: scores,
                        borderColor: "#9b7cff",
                        backgroundColor: "rgba(155, 124, 255, 0.15)",
                        fill: true,
                        tension: 0.4,
                        pointRadius: 5,
                        pointBackgroundColor: "#9b7cff"
                    }]
                },

                options: {
                    responsive: true,

                    scales: {
                        y: {
                            beginAtZero: true,
                            max: 100,
                            title: {
                                display: true,
                                text: "Score (%)"
                            }
                        },

                        x: {
                            title: {
                                display: true,
                                text: "Week"
                            }
                        }
                    },

                    plugins: {
                        legend: {
                            labels: {
                                color: "#ffffff"
                            }
                        }
                    }
                }
            });
        }

    } catch (error) {

        document.getElementById("chartMessage").textContent =
            "Unable to load assessment results. Please check whether Flask is running.";

        console.error(error);
    }

    // Previous conversations section
    const conversationHeading = document.createElement("h2");
    conversationHeading.textContent = "Previous Conversations";

    const description = document.createElement("p");
    description.textContent =
        "Your previous conversations with Career Growth AI.";

    progressView.appendChild(conversationHeading);
    progressView.appendChild(description);

    if (conversations.length === 0) {

        const emptyMessage = document.createElement("p");

        emptyMessage.className = "progress-empty";

        emptyMessage.textContent =
            "No conversations yet. Start a new chat to see your history here.";

        progressView.appendChild(emptyMessage);

        return;
    }

    const conversationList = document.createElement("div");
    conversationList.className = "progress-list";

    const sortedConversations = [...conversations].sort(
        function(a, b) {
            return new Date(b.updatedAt) - new Date(a.updatedAt);
        }
    );

    sortedConversations.forEach(function(chat) {

        const chatButton = document.createElement("button");
        chatButton.className = "progress-chat-item";

        const title = document.createElement("h3");
        title.textContent = chat.title || "New Conversation";

        const details = document.createElement("p");

        const date = new Date(chat.updatedAt);

        details.textContent =
            date.toLocaleString() +
            " • " +
            chat.messages.length +
            " messages";

        chatButton.appendChild(title);
        chatButton.appendChild(details);

        chatButton.addEventListener("click", function() {
            openConversation(chat.id);
        });

        conversationList.appendChild(chatButton);

    });

    progressView.appendChild(conversationList);
}

// Open previous conversation
function openConversation(id) {

    const conversation = conversations.find(function(chat) {
        return chat.id === id;
    });

    if (!conversation) {
        return;
    }

    currentConversationId = id;

    // Show chat screen
    showHome();

    // Clear existing messages
    chatMessages.innerHTML = "";

    // Display saved messages
    conversation.messages.forEach(function(message) {

        const className =
            message.role === "user"
                ? "user-message"
                : "ai-message";

        addMessage(message.text, className, false);

    });

    setActiveMenu("My Progress");

}


// Start a new chat
function startNewChat() {

    currentConversationId = null;

    chatMessages.innerHTML = "";
    userInput.value = "";

    selectedFile = null;
    fileInput.value = "";
    fileName.textContent = "";

    showHome();

    setActiveMenu("New Chat");

}

function showCareerRoadmap() {

    hideAllScreens();

    featureView.style.display = "block";

    featureView.innerHTML = `

        <div class="roadmap-container">

            <h1>Build Your Career Roadmap</h1>

            <p>
                Tell us about your career goal.
                We will create a learning plan to help you achieve it.
            </p>

            <form id="roadmapForm">

                <div class="roadmap-form-group">

                    <label>What is your career goal?</label>

                    <input
                        type="text"
                        id="careerGoal"
                        placeholder="Example: Software Developer"
                        required
                    >

                </div>

                <div class="roadmap-form-group">

                    <label>What is your current skill level?</label>

                    <select id="skillLevel" required>

                        <option value="">Select your level</option>

                        <option value="Beginner">Beginner</option>

                        <option value="Intermediate">Intermediate</option>

                        <option value="Advanced">Advanced</option>

                    </select>

                </div>

                <div class="roadmap-form-group">

                    <label>How much time can you spend learning daily?</label>

                    <select id="studyTime" required>

                        <option value="">Select your time</option>

                        <option value="1 hour">1 hour</option>

                        <option value="2 hours">2 hours</option>

                        <option value="3 hours">3 hours</option>

                        <option value="4 or more hours">4 or more hours</option>

                    </select>

                </div>

                <div class="roadmap-form-group">

                    <label>What skills do you want to improve?</label>

                    <textarea
                        id="weakSkills"
                        placeholder="Example: Programming, communication, problem solving..."
                        rows="4"
                    ></textarea>

                </div>

                <button type="submit" id="generateRoadmapBtn">
                    Generate My Roadmap
                </button>

            </form>

            <div id="roadmapResult"></div>

        </div>

    `;


    // Handle roadmap form

    document.getElementById("roadmapForm")
        .addEventListener("submit", async function(event) {

            event.preventDefault();

            const careerGoal =
                document.getElementById("careerGoal").value.trim();

            const skillLevel =
                document.getElementById("skillLevel").value;

            const studyTime =
                document.getElementById("studyTime").value;

            const weakSkills =
                document.getElementById("weakSkills").value.trim();

            const resultArea =
                document.getElementById("roadmapResult");

            const generateBtn =
                document.getElementById("generateRoadmapBtn");


            const prompt = `

You are a professional career guidance AI.

Create a detailed and beginner-friendly career roadmap.

Career Goal: ${careerGoal}

Current Skill Level: ${skillLevel}

Daily Learning Time: ${studyTime}

Skills to Improve: ${weakSkills || "Identify important skills for this career."}

Give the roadmap in these sections:

1. Career Overview
2. Important Skills to Learn
3. Learning Roadmap with clear stages
4. Weekly Learning Plan
5. Practical Projects
6. How to Track Progress
7. Tips to Stay Consistent

Make the plan realistic according to the user's daily available time.

Use simple language and actionable steps.

`;


            generateBtn.disabled = true;

            generateBtn.textContent = "Creating Your Roadmap...";

            resultArea.innerHTML = `
                <p class="roadmap-loading">
                    Creating your personalised career roadmap...
                </p>
            `;


            try {

                const response = await fetch(
                    "http://127.0.0.1:5000/chat",
                    {
                        method: "POST",

                        headers: {
                            "Content-Type": "application/json"
                        },

                        body: JSON.stringify({
                            message: prompt
                        })
                    }
                );


                if (!response.ok) {
                    throw new Error("Unable to generate roadmap.");
                }


                const data = await response.json();

                const roadmap = data.reply ||
                    "No roadmap was returned. Please try again.";


                resultArea.innerHTML = "";

                const heading = document.createElement("h2");

                heading.textContent = "Your Personalised Career Roadmap";

                const content = document.createElement("div");

                content.className = "roadmap-output";

                content.textContent = roadmap;

                resultArea.appendChild(heading);

                resultArea.appendChild(content);


            } catch (error) {

                console.error("Roadmap Error:", error);

                resultArea.innerHTML = `
                    <p class="roadmap-error">
                        Could not generate your roadmap.
                        Please check whether your Flask backend is running.
                    </p>
                `;

            } finally {

                generateBtn.disabled = false;

                generateBtn.textContent = "Generate My Roadmap";

            }

        });

}



// Show other sections temporarily
function showOtherFeature(feature) {
    // =========================================
// CAREER ROADMAP
// =========================================

    hideAllScreens();

    featureView.style.display = "block";

    featureView.innerHTML = `
        <h1>${feature}</h1>
        <p>Welcome to your ${feature} section.</p>
        <p>This feature will be developed next.</p>
    `;

}


// Sidebar navigation
menuItems.forEach(function(item) {
    item.addEventListener("click", function(event) {

        // Ignore clicks triggered automatically by JavaScript
        if (!event.isTrusted) {
            return;
        }

        const feature = item.dataset.feature;
        if (feature === "New Chat") {

            startNewChat();

        }

        else if (feature === "My Progress") {

            setActiveMenu("My Progress");
            showProgress();

        }

       else if (feature === "Career Roadmap") {

    setActiveMenu("Career Roadmap");

    showCareerRoadmap();

}
else if (feature === "Skill Assessment") {
    setActiveMenu("Skill Assessment");
    showSkillAssessment();
}

else {

    setActiveMenu(feature);

    showOtherFeature(feature);

}

        sidebar.classList.remove("open");

    });

});


// Mobile menu
mobileMenu.addEventListener("click", function() {

    sidebar.classList.toggle("open");

});


    function showSkillAssessment() {
    hideAllScreens();
    featureView.style.display = "block";

    featureView.innerHTML = `
        <div class="assessment-container">
            <h2>Skill Assessment</h2>
            <p class="assessment-subtitle">
                Discover your strengths and identify the skills you need to improve.
            </p>

            <form id="adaptiveAssessmentForm">

                <div class="assessment-field">
                    <label for="assessmentCareer">Career goal</label>
                    <input type="text" id="assessmentCareer"
                        placeholder="e.g. Software Developer" required>
                </div>

                <div class="assessment-field">
                    <label for="assessmentLevel">Your current skill level</label>
                    <select id="assessmentLevel">
                        <option value="Beginner">Beginner</option>
                        <option value="Intermediate">Intermediate</option>
                        <option value="Advanced">Advanced</option>
                    </select>
                </div>

                <div class="assessment-field">
                    <label for="assessmentInterest">Area of interest</label>
                    <select id="assessmentInterest">
                        <option value="Programming">Programming</option>
                        <option value="Web Development">Web Development</option>
                        <option value="Data Science">Data Science</option>
                        <option value="Artificial Intelligence">Artificial Intelligence</option>
                        <option value="Cybersecurity">Cybersecurity</option>
                        <option value="Database Management">Database Management</option>
                    </select>
                </div>

                <div class="assessment-field">
                    <label for="assessmentCount">Number of questions</label>
                    <select id="assessmentCount">
                        <option value="5">5 - Quick</option>
                        <option value="10" selected>10 - Standard</option>
                        <option value="15">15 - Detailed</option>
                        <option value="20">20 - Comprehensive</option>
                    </select>
                </div>

                <button type="submit" id="startAssessmentBtn">
                    Start Assessment
                </button>
            </form>

            <div id="assessmentResult"></div>
        </div>
    `;

    const form = document.getElementById("adaptiveAssessmentForm");
    const result = document.getElementById("assessmentResult");
    const startButton = document.getElementById("startAssessmentBtn");

    form.addEventListener("submit", async function(event) {

        // Prevent the page from refreshing
        event.preventDefault();

        startButton.disabled = true;
        startButton.textContent = "Generating questions...";
        result.textContent = "Please wait. Gemini is preparing your assessment.";

        const career = document.getElementById("assessmentCareer").value;
        const level = document.getElementById("assessmentLevel").value;
        const interest = document.getElementById("assessmentInterest").value;
        const count = Number(document.getElementById("assessmentCount").value);

        try {
            const response = await fetch("http://127.0.0.1:5000/generate-assessment", {
                method: "POST",
                credentials:"include",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    career_goal: career,
                    skill_level: level,
                    interest: interest,
                    question_count: count
                })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || data.reply || "Could not generate assessment.");
            }

           window.currentAssessment = {
    id: data.assessment_id,
    questions: data.questions,
    currentQuestion: 0,
    answers: [],
    career_goal: career,
    interest: interest
};

            displayAssessmentQuestion();

        } catch (error) {
            result.textContent = "Error: " + error.message;
        } finally {
            startButton.disabled = false;
            startButton.textContent = "Start Assessment";
        }
    });
}
function displayAssessmentQuestion() {

    const assessment = window.currentAssessment;
    const result = document.getElementById("assessmentResult");

    const index = assessment.currentQuestion;
    const question = assessment.questions[index];

    if (!question) {
        result.textContent = "Assessment questions could not be displayed.";
        return;
    }

    result.innerHTML = `
        <div class="question-card">
            <p class="question-number">
                Question ${index + 1} of ${assessment.questions.length}
            </p>

            <div class="assessment-progress">
                <div class="assessment-progress-fill"
                    style="width:${((index + 1) / assessment.questions.length) * 100}%">
                </div>
            </div>

            <p class="question-skill">
                ${question.skill || "General Skill"}
            </p>

            <h3 id="questionText"></h3>

            <div id="questionOptions"></div>

            <button type="button" id="nextQuestionBtn">
                ${index === assessment.questions.length - 1 ? "Finish Assessment" : "Next Question"}
            </button>
        </div>
    `;

    // Display question text safely
    document.getElementById("questionText").textContent = question.question;

    const optionsContainer = document.getElementById("questionOptions");

    question.options.forEach(function(option, optionIndex) {

        const label = document.createElement("label");
        label.className = "assessment-option";

        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = "assessmentAnswer";
        radio.value = optionIndex;

        const span = document.createElement("span");
        span.textContent = option;

        label.appendChild(radio);
        label.appendChild(span);

        optionsContainer.appendChild(label);
    });

    document.getElementById("nextQuestionBtn").addEventListener("click", function() {

        const selected = document.querySelector(
            'input[name="assessmentAnswer"]:checked'
        );

        if (!selected) {
            alert("Please select an answer.");
            return;
        }

        assessment.answers[index] = Number(selected.value);

        if (index < assessment.questions.length - 1) {
            assessment.currentQuestion++;
            displayAssessmentQuestion();
        } else {
           submitAssessment();
        }
    });
}
async function submitAssessment() {

    const assessment = window.currentAssessment;
    const result = document.getElementById("assessmentResult");

    result.innerHTML = "<p>Calculating your score...</p>";

    try {
        const response = await fetch(
            "http://127.0.0.1:5000/submit-assessment",
            {
                method: "POST",
                credentials: "include",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    assessment_id: assessment.id,
                    answers: assessment.answers,
                    career_goal: assessment.career_goal,
                    interest: assessment.interest
                })
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Submission failed.");
        }
window.currentAssessment.completed = true;
        let skillHTML = "";

        for (const skill in data.skill_scores) {
            const item = data.skill_scores[skill];

            skillHTML += `
                <div class="skill-score-item">
                    <p>${skill}</p>
                    <p>${item.correct}/${item.total} correct - ${item.percentage}%</p>
                </div>
            `;
        }

        let reviewHTML = "";

        data.answer_review.forEach(function(item, index) {

            const selectedText = item.options[item.selected_answer];
            const correctText = item.options[item.correct_answer];

            reviewHTML += `
                <div class="question-card">
                    <h3>Question ${index + 1}</h3>
                    <p>${item.question}</p>

                    <p>Your answer: ${selectedText}</p>

                    <p>Correct answer: ${correctText}</p>

                    <p>${item.is_correct ? "Correct!" : "Incorrect"}</p>
                </div>
            `;
        });

        result.innerHTML = `
            <div class="question-card">
                <h2>Assessment Completed!</h2>

                <h1>${data.percentage}%</h1>

                <p>You scored ${data.score} out of ${data.total}.</p>

                <h3>Your Skill Breakdown</h3>
                ${skillHTML}

                <h3>Answer Review</h3>
                ${reviewHTML}

                <p>Your result has been saved successfully.</p>
            </div>
        `;
featureView.style.display = "block";
welcomeSection.style.display = "none";
progressView.style.display = "none";
        window.scrollTo({
            top: 0,
            behavior: "smooth"
        });

    } catch (error) {
        result.textContent = "Error: " + error.message;
        console.error(error);
    }
}
// AUTHENTICATION

const authView = document.getElementById("authView");
const signupForm = document.getElementById("signupForm");
const loginForm = document.getElementById("loginForm");
const authTitle = document.getElementById("authTitle");
const authSubtitle = document.getElementById("authSubtitle");
const authMessage = document.getElementById("authMessage");
const authSwitchText = document.getElementById("authSwitchText");
const authSwitchLink = document.getElementById("authSwitchLink");

function showAuthPage(mode) {

    hideAllScreens();

    document.querySelector(".sidebar").style.display = "none";
    document.querySelector(".main-content").style.display = "none";

    authView.style.display = "flex";
    authMessage.textContent = "";

    if (mode === "signup") {

        authTitle.textContent = "Create Account";
        authSubtitle.textContent = "Start your personal career growth journey.";

        signupForm.style.display = "block";
        loginForm.style.display = "none";

        authSwitchText.textContent = "Already have an account?";
        authSwitchLink.textContent = "Sign In";

    } else {

        authTitle.textContent = "Welcome Back";
        authSubtitle.textContent = "Continue your career growth journey.";

        signupForm.style.display = "none";
        loginForm.style.display = "block";

        authSwitchText.textContent = "Don't have an account?";
        authSwitchLink.textContent = "Sign Up";
    }
}


// Switch between Sign Up and Sign In

authSwitchLink.addEventListener("click", function(event) {

    event.preventDefault();

    if (signupForm.style.display !== "none") {
        showAuthPage("login");
    } else {
        showAuthPage("signup");
    }
});


// Open Sign In from existing header button

document.querySelector(".sign-in").addEventListener("click", function() {
    showAuthPage("login");
});


// Registration

signupForm.addEventListener("submit", async function(event) {

    event.preventDefault();

    const name = document.getElementById("signupName").value.trim();
    const email = document.getElementById("signupEmail").value.trim();
    const password = document.getElementById("signupPassword").value;
    const confirm = document.getElementById("confirmPassword").value;

    if (password !== confirm) {
        authMessage.textContent = "Passwords do not match.";
        return;
    }

    try {

        const response = await fetch("http://127.0.0.1:5000/register", {
            method: "POST",
            credentials: "include",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                name: name,
                email: email,
                password: password
            })
        });

        const data = await response.json();
        console.log("SUBMISSION RESPONSE:", data);

        if (!response.ok) {
            throw new Error(data.error);
        }

        alert("Account created successfully!");

        authView.style.display = "none";
        document.querySelector(".sidebar").style.display = "";
        document.querySelector(".main-content").style.display = "";

        signupForm.reset();

    } catch (error) {
        authMessage.textContent = error.message;
    }
});


// Login

loginForm.addEventListener("submit", async function(event) {

    event.preventDefault();

    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;

    try {

        const response = await fetch("http://127.0.0.1:5000/login", {
            method: "POST",
            credentials: "include",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                email: email,
                password: password
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error);
        }

        alert("Welcome back, " + data.name + "!");

        authView.style.display = "none";
        document.querySelector(".sidebar").style.display = "";
        document.querySelector(".main-content").style.display = "";

        loginForm.reset();

    } catch (error) {
        authMessage.textContent = error.message;
    }
});


// Back to homepage

document.getElementById("backHomeBtn").addEventListener("click", function() {

    authView.style.display = "none";

    document.querySelector(".sidebar").style.display = "";
    document.querySelector(".main-content").style.display = "";
});