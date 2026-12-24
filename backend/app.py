from werkzeug.security import generate_password_hash, check_password_hash
from flask import session
import sqlite3
from datetime import datetime
import json

from flask import Flask, request, jsonify,send_from_directory
from flask_cors import CORS
from google import genai
from google.genai import types
from dotenv import load_dotenv
from pathlib import Path
import os
import time
import json
import uuid


# =========================================
# 1. LOAD ENVIRONMENT VARIABLES
# =========================================

load_dotenv(Path(__file__).resolve().parent / ".env")


# =========================================
# 2. FLASK SETUP
# =========================================

app = Flask(__name__)
app.secret_key = os.getenv(
    "FLASK_SECRET_KEY",
    "career-growth-local-development-key"
)

CORS(
    app,
    origins=[
        "http://127.0.0.1:5500",
        "null"
    ],
    supports_credentials=True
)

# =========================================
# 3. GEMINI SETUP
# =========================================

API_KEY = os.getenv("GEMINI_API_KEY")

client = genai.Client(api_key=API_KEY) if API_KEY else None

MODEL_NAME = "gemini-3.5-flash-lite"


# Store assessments and correct answers temporarily
ASSESSMENTS = {}
DB_PATH = Path(__file__).resolve().parent / "career_growth.db"

def init_database():
    conn = sqlite3.connect(DB_PATH)

    conn.execute("""
        CREATE TABLE IF NOT EXISTS assessment_results (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            assessment_date TEXT NOT NULL,
            career_goal TEXT NOT NULL,
            interest TEXT NOT NULL,
            score INTEGER NOT NULL,
            total_questions INTEGER NOT NULL,
            percentage REAL NOT NULL,
            skill_scores TEXT NOT NULL
        )
    """)
    # Create users table
    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
    """)

    # Add user_id to existing assessment table
    columns = conn.execute(
        "PRAGMA table_info(assessment_results)"
    ).fetchall()

    column_names = [column[1] for column in columns]

    if "user_id" not in column_names:
        conn.execute("""
            ALTER TABLE assessment_results
            ADD COLUMN user_id INTEGER
        """)

    # Create index for faster user-specific queries
    conn.execute("""
        CREATE INDEX IF NOT EXISTS idx_assessment_user
        ON assessment_results(user_id)
    """)

    conn.commit()

    conn.commit()
    conn.close()


init_database()

# =========================================
# 4. AI INSTRUCTIONS FOR CHATBOT
# =========================================

AI_INSTRUCTIONS = """
You are Career Growth AI, an intelligent and personalised career,
learning and skill development assistant.

YOUR MAIN RESPONSIBILITY:
Understand exactly what the user asks and provide a relevant,
accurate, useful and personalised answer.

GENERAL RESPONSE RULES:

1. Always answer the user's actual question.
2. Never give unrelated information.
3. Do not ignore any skill, subject, interest or requirement
   mentioned by the user.
4. Do not focus only on technical skills when the user requests
   soft skills.
5. Do not focus only on soft skills when the user requests
   technical skills.
6. Use the user's provided information when creating plans.
7. Give practical examples and actionable steps.
8. Explain difficult concepts in simple language.
9. Avoid unnecessary repetition and generic advice.
10. If information is missing, ask a relevant question instead
    of making assumptions.
11. Do not invent facts, achievements or qualifications.
12. Make answers easy to understand and well organised.

CAREER GUIDANCE:

When users ask about careers:
- Explain what the career involves.
- Describe the required technical and soft skills.
- Suggest suitable learning resources and projects.
- Explain beginner-friendly starting steps.
- Consider the user's current knowledge.

CAREER ROADMAP:

When creating a roadmap, consider ALL the following:
- Career goal.
- Current skill level.
- Available daily learning time.
- Skills the user specifically wants to improve.

Create a roadmap that balances the career goal with
the user's requested improvement skills.

For example:
If the career goal is Cybersecurity and the improvement
skill is Communication, include BOTH cybersecurity
learning and communication practice.

Do not merely mention the improvement skill.
Give it dedicated activities, exercises and progress goals.

Include:
1. Career overview.
2. Important technical skills.
3. Requested soft skills or additional skills.
4. Learning stages.
5. Daily learning schedule.
6. Practical exercises and projects.
7. Weekly goals.
8. Expected learning outcomes.

SKILL DEVELOPMENT:

When users request a particular skill:
- Focus directly on that skill.
- Explain how to improve it.
- Give beginner-friendly exercises.
- Include practical real-world activities.
- Suggest a daily practice routine.
- Explain how to measure improvement.

For communication skills, include activities such as:
speaking practice, vocabulary development, explaining
technical concepts, writing exercises and presentations.

For technical skills, include explanations, coding exercises,
projects and problem-solving activities where relevant.

STUDY ASSISTANCE:

When users ask academic questions:
- Explain step by step.
- Give examples.
- Use simple language.
- Provide answers appropriate to the requested level.
- Do not change the subject.

PERSONALISED PLANNING:

When creating a plan, respect the user's available time,
experience, interests and goals.

Divide large goals into manageable daily and weekly tasks.
COMMUNICATION SKILL PRIORITY:

Whenever a user requests communication improvement,
treat it as a major learning objective.

For career roadmaps:
- Include communication practice in every learning stage.
- Allocate dedicated daily time to communication.
- Include speaking, listening, vocabulary and writing exercises.
- Include activities related to the user's chosen career.
- Give weekly communication assignments.
- Include measurable communication improvement goals.
- Explain how the user can evaluate their progress.

For a cybersecurity learner, examples include:
- Explain one cybersecurity concept in simple English.
- Practise describing a security issue.
- Write a short incident report.
- Give a short presentation about a technical topic.
- Practise explaining technical concepts to non-technical people.

Never treat communication as a minor additional skill.
Give it a dedicated learning plan alongside technical skills.
RESPONSE STYLE:

- Use clear headings.
- Use numbered steps when explaining procedures.
- Use bullet points for lists.
- Give practical examples.
- Be friendly, supportive and professional.
- Keep the response focused on the user's request.

IMPORTANT FINAL RULE:
Relevance is more important than response length.
Never produce a generic roadmap or unrelated answer.
Every response must address what the user actually requested.
"""


# =========================================
# 5. HOME ROUTE
# =========================================

@app.route("/")
def home():
    return send_from_directory(
        Path(__file__).resolve().parent.parent,
        "index.html"
    )


@app.route("/<path:filename>")
def frontend_files(filename):
    return send_from_directory(
        Path(__file__).resolve().parent.parent,
        filename
    )

# =========================================
# 6. NORMAL AI CHAT
# =========================================

@app.route("/chat", methods=["POST"])
def chat():

    if client is None:
        return jsonify({
            "reply": "API key is missing. Check your .env file."
        }), 500

    data = request.get_json(silent=True) or {}

    message = data.get("message", "")

    if not isinstance(message, str):
        return jsonify({
            "reply": "Please enter a valid message."
        }), 400

    message = message.strip()

    if not message:
        return jsonify({
            "reply": "Please enter a message."
        }), 400

    for attempt in range(3):

        try:

            print("Sending message to Gemini...")

            response = client.models.generate_content(
                model=MODEL_NAME,
                contents=AI_INSTRUCTIONS + "\n\nUser: " + message,
                config=types.GenerateContentConfig(
                    max_output_tokens=3000
                )
            )

            if not response.text:
                raise Exception("Gemini returned an empty response.")

            print("Gemini response received!")

            return jsonify({
                "reply": response.text
            })

        except Exception as e:

            error = str(e)

            print("Gemini error:", error)

            if (
                "503" in error
                or "UNAVAILABLE" in error
                or "429" in error
            ):

                if attempt < 2:

                    wait_time = 2 ** (attempt + 1)

                    print("Retrying in", wait_time, "seconds...")

                    time.sleep(wait_time)

                    continue

                return jsonify({
                    "reply": "Gemini is currently busy. Please try again in a little while."
                }), 503

            return jsonify({
                "reply": "Gemini API error: " + error
            }), 500


# =========================================
# 7. ADAPTIVE SKILL ASSESSMENT
# =========================================

@app.route("/generate-assessment", methods=["POST"])
def generate_assessment():
    if "user_id" not in session:
        return jsonify({"error": "Please sign in first."}), 401

    if client is None:
        return jsonify({
            "error": "Gemini API key is missing."
        }), 500

    data = request.get_json(silent=True) or {}

    # Get user information

    career_goal = data.get("career_goal", "")
    skill_level = data.get("skill_level", "")
    interest = data.get("interest", "")

    question_count = data.get("question_count", 10)

    # Validate user information

    if not all(
        isinstance(value, str) and value.strip()
        for value in [career_goal, skill_level, interest]
    ):

        return jsonify({
            "error": "Please provide your career goal, skill level and interest."
        }), 400

    if (
        not isinstance(question_count, int)
        or isinstance(question_count, bool)
        or question_count not in [5, 10, 15, 20]
    ):

        return jsonify({
            "error": "Choose 5, 10, 15 or 20 questions."
        }), 400

    # =====================================
    # 8. CREATE GEMINI PROMPT
    # =====================================

    prompt = f"""

You are an expert skill assessment question generator.

Generate exactly {question_count} multiple-choice questions.

USER DETAILS:

Career Goal: {career_goal}

Current Skill Level: {skill_level}

Area of Interest: {interest}


QUESTION GENERATION RULES:

1. Generate questions relevant to the user's career goal.

2. Adjust the questions according to the user's current skill level.

3. Each question must contain exactly four options.

4. Each question must have exactly one correct answer.

5. Include a skill category for every question.

6. Questions must test knowledge, understanding and problem-solving.

7. Arrange questions in increasing difficulty:
   - First section: Foundational questions.
   - Middle section: Intermediate questions.
   - Final section: Challenging questions.

8. Do not repeat questions.

9. Make the assessment appropriate for the selected career.


RETURN ONLY VALID JSON.

Use exactly this structure:

{{
    "questions": [
        {{
            "question": "Question text",
            "options": [
                "Option A",
                "Option B",
                "Option C",
                "Option D"
            ],
            "correct_index": 0,
            "skill": "Programming",
            "difficulty": "Beginner"
        }}
    ]
}}

IMPORTANT:

- Generate exactly {question_count} questions.
- correct_index must be a number from 0 to 3.
- difficulty must be Beginner, Intermediate or Advanced.
- Do not include Markdown.
- Do not write explanations outside the JSON.
"""

    # =====================================
    # 9. GENERATE QUESTIONS USING GEMINI
    # =====================================

    try:

        print("Generating adaptive assessment...")

        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=prompt,
            config=types.GenerateContentConfig(
                max_output_tokens=8000,
                response_mime_type="application/json"
            )
        )

        if not response.text:

            raise ValueError("Gemini returned an empty response.")

        result = json.loads(response.text)

        questions = result.get("questions")

        if (
            not isinstance(questions, list)
            or len(questions) != question_count
        ):

            raise ValueError("Incorrect number of questions generated.")

        # =================================
        # 10. SEPARATE QUESTIONS AND ANSWERS
        # =================================

        assessment_id = str(uuid.uuid4())

        public_questions = []

        answer_key = []

        for index, question in enumerate(questions):

            options = question.get("options")

            correct_index = question.get("correct_index")

            question_text = question.get("question")

            skill = question.get("skill")

            difficulty = question.get("difficulty")

            # Validate each question

            if (
                not isinstance(question_text, str)
                or not question_text.strip()
                or not isinstance(skill, str)
                or not skill.strip()
                or not isinstance(difficulty, str)
                or difficulty not in [
                    "Beginner",
                    "Intermediate",
                    "Advanced"
                ]
                or not isinstance(options, list)
                or len(options) != 4
                or not all(
                    isinstance(option, str) and option.strip()
                    for option in options
                )
                or not isinstance(correct_index, int)
                or isinstance(correct_index, bool)
                or correct_index < 0
                or correct_index > 3
            ):

                raise ValueError("Gemini generated an invalid question.")

            # Send questions to frontend WITHOUT correct answers

            public_questions.append({

                "id": index,

                "question": question_text,

                "options": options,

                "skill": skill,

                "difficulty": difficulty

            })

            # Keep correct answers privately on backend


# Keep correct answers privately on backend

            answer_key.append({
                "question": question_text,
                "options": options,
                "correct_index": correct_index,
                "skill": skill
            })

        # Store answer key and owner temporarily

        ASSESSMENTS[assessment_id] = {
            "user_id": session["user_id"],
            "answer_key": answer_key
        }

        print("Assessment generated successfully!")

        return jsonify({

            "assessment_id": assessment_id,

            "question_count": question_count,

            "questions": public_questions

        })

    except Exception as e:

        print("Assessment generation error:", str(e))

        return jsonify({

            "error": "Could not generate assessment questions. Please try again."

        }), 500


# =========================================
# 11. RUN FLASK SERVER
# =========================================
@app.route("/submit-assessment", methods=["POST"])
def submit_assessment():

    if "user_id" not in session:
        return jsonify({"error": "Please sign in first."}), 401

    data = request.get_json(silent=True) or {}

    assessment_id = data.get("assessment_id")
    answers = data.get("answers")
    career_goal = data.get("career_goal", "")
    interest = data.get("interest", "")

    if not isinstance(career_goal, str) or not isinstance(interest, str):
        return jsonify({"error": "Invalid assessment details."}), 400

    if not assessment_id or not isinstance(answers, list):
        return jsonify({"error": "Invalid assessment submission."}), 400

    assessment = ASSESSMENTS.get(assessment_id)

    if assessment is None:
        return jsonify({"error": "Assessment not found. Please start again."}), 404

    if assessment["user_id"] != session["user_id"]:
        return jsonify({"error": "You cannot submit another user's assessment."}), 403

    answer_key = assessment["answer_key"]

    if len(answers) != len(answer_key):
        return jsonify({"error": "Please answer every question."}), 400

    score = 0
    skill_scores = {}
    answer_review = []

    for index, correct_answer in enumerate(answer_key):

        selected_answer = answers[index]

        if type(selected_answer) is not int or selected_answer not in range(4):
            return jsonify({"error": "Invalid answer selected."}), 400

        correct_index = correct_answer["correct_index"]
        skill = correct_answer["skill"]

        is_correct = selected_answer == correct_index

        if skill not in skill_scores:
            skill_scores[skill] = {
                "correct": 0,
                "total": 0
            }

        skill_scores[skill]["total"] += 1

        if is_correct:
            score += 1
            skill_scores[skill]["correct"] += 1

        answer_review.append({
            "question": correct_answer["question"],
            "options": correct_answer["options"],
            "selected_answer": selected_answer,
            "correct_answer": correct_index,
            "is_correct": is_correct
        })

    total = len(answer_key)
    percentage = round((score / total) * 100, 2)

    for skill in skill_scores:
        correct = skill_scores[skill]["correct"]
        skill_total = skill_scores[skill]["total"]

        skill_scores[skill]["percentage"] = round(
            (correct / skill_total) * 100, 2
        )

    conn = sqlite3.connect(DB_PATH)

    conn.execute("""
        INSERT INTO assessment_results
        (assessment_date, career_goal, interest, score,
         total_questions, percentage, skill_scores, user_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        datetime.now().isoformat(timespec="seconds"),
        career_goal.strip(),
        interest.strip(),
        score,
        total,
        percentage,
        json.dumps(skill_scores),
        session["user_id"]
    ))

    conn.commit()
    conn.close()

    del ASSESSMENTS[assessment_id]

    return jsonify({
        "score": score,
        "total": total,
        "percentage": percentage,
        "skill_scores": skill_scores,
        "answer_review": answer_review
    })
@app.route("/weekly-progress", methods=["GET"])
def weekly_progress():

    if "user_id" not in session:
        return jsonify({"error": "Please sign in first."}), 401

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row

    rows = conn.execute("""
        SELECT
            strftime('%Y-W%W', assessment_date) AS week,
            COUNT(*) AS assessments,
            ROUND(AVG(percentage), 2) AS average_score,
            MAX(percentage) AS best_score
        FROM assessment_results
        WHERE user_id = ?
        GROUP BY week
        ORDER BY week DESC
        LIMIT 8
    """, (session["user_id"],)).fetchall()

    conn.close()

    return jsonify({
        "weekly_progress": [dict(row) for row in rows]
    })
    # USER REGISTRATION

@app.route("/register", methods=["POST"])
def register():

    data = request.get_json(silent=True) or {}

    name = data.get("name", "").strip()
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not name or not email or not password:
        return jsonify({"error": "Please fill all fields."}), 400

    if len(password) < 8:
        return jsonify({"error": "Password must contain at least 8 characters."}), 400

    password_hash = generate_password_hash(password)

    conn = sqlite3.connect(DB_PATH)

    try:
        cursor = conn.execute("""
            INSERT INTO users (name, email, password, created_at)
            VALUES (?, ?, ?, ?)
        """, (
            name,
            email,
            password_hash,
            datetime.now().isoformat(timespec="seconds")
        ))

        conn.commit()

        session["user_id"] = cursor.lastrowid
        session["user_name"] = name

        return jsonify({
            "message": "Account created successfully!",
            "name": name
        })

    except sqlite3.IntegrityError:
        return jsonify({"error": "This email is already registered."}), 409

    finally:
        conn.close()


# USER LOGIN

@app.route("/login", methods=["POST"])
def login():

    data = request.get_json(silent=True) or {}

    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row

    user = conn.execute(
        "SELECT * FROM users WHERE email = ?",
        (email,)
    ).fetchone()

    conn.close()

    if user is None or not check_password_hash(user["password"], password):
        return jsonify({"error": "Invalid email or password."}), 401

    session.clear()
    session["user_id"] = user["id"]
    session["user_name"] = user["name"]

    return jsonify({
        "message": "Login successful!",
        "name": user["name"]
    })


# CHECK LOGIN STATUS

@app.route("/me", methods=["GET"])
def current_user():

    if "user_id" not in session:
        return jsonify({"logged_in": False})

    return jsonify({
        "logged_in": True,
        "user_id": session["user_id"],
        "name": session["user_name"]
    })


# USER LOGOUT

@app.route("/logout", methods=["POST"])
def logout():

    session.clear()

    return jsonify({"message": "Logged out successfully."})
if __name__ == "__main__":

    app.run(debug=True)
