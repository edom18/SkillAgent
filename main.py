import os
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from openai import AsyncOpenAI
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

app = FastAPI()

# Initialize OpenAI client
client = AsyncOpenAI(api_key=os.getenv("OPENAI_API_KEY"))

# Paths
BASE_DIR = Path(__file__).parent
STATIC_DIR = BASE_DIR / "static"
PROMPTS_DIR = BASE_DIR / "prompts"
SYSTEM_PROMPT_PATH = PROMPTS_DIR / "system.md"

# Mount static files
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

class ChatRequest(BaseModel):
    message: str
    history: list[dict] = []

def get_system_prompt():
    if not SYSTEM_PROMPT_PATH.exists():
        return "You are a helpful assistant assisting in creating AI skills."
    return SYSTEM_PROMPT_PATH.read_text(encoding="utf-8")

@app.get("/")
async def get_index():
    return FileResponse(STATIC_DIR / "index.html")

@app.post("/chat")
async def chat_endpoint(request: ChatRequest):
    system_prompt = get_system_prompt()
    
    messages = [{"role": "system", "content": system_prompt}]
    # Add history and current message
    # Validate history format (simple check)
    for msg in request.history:
        if "role" in msg and "content" in msg:
            messages.append(msg)
            
    messages.append({"role": "user", "content": request.message})

    async def generate():
        try:
            stream = await client.chat.completions.create(
                model="gpt-5.2", # Or gpt-4-turbo, configurable
                messages=messages,
                stream=True,
            )
            async for chunk in stream:
                if chunk.choices[0].delta.content is not None:
                    yield chunk.choices[0].delta.content
        except Exception as e:
            yield f"Error: {str(e)}"

    return StreamingResponse(generate(), media_type="text/plain")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
