from google import genai
from dotenv import load_dotenv
from pathlib import Path
import os

load_dotenv(Path(__file__).resolve().parent / ".env")

client = genai.Client(
    api_key=os.getenv("GEMINI_API_KEY")
)

print("\nAvailable Gemini models:\n")

for model in client.models.list():
    if "generateContent" in (model.supported_actions or []):
        print(model.name)
        