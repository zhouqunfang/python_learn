import json
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from sandbox.executor import CodeExecutor

app = FastAPI(title="Python 学习平台")

BASE_DIR = Path(__file__).parent
LESSONS_PATH = BASE_DIR / "data" / "lessons.json"

with open(LESSONS_PATH, "r", encoding="utf-8") as f:
    lessons_data = json.load(f)

# 预构建 ID → 课程 的映射，实现 O(1) 查找
_lessons_by_id = {l["id"]: l for l in lessons_data["lessons"]}

executor = CodeExecutor()


class CodeRunRequest(BaseModel):
    code: str


@app.get("/api/lessons")
async def list_lessons():
    return {
        "lessons": [
            {"id": l["id"], "title": l["title"], "order": l["order"]}
            for l in lessons_data["lessons"]
        ]
    }


@app.get("/api/lessons/{lesson_id}")
async def get_lesson(lesson_id: str):
    lesson = _lessons_by_id.get(lesson_id)
    if lesson is None:
        return {"error": "课程未找到"}
    return lesson


@app.post("/api/code/run")
async def run_code(request: CodeRunRequest):
    return executor.execute(request.code)


app.mount("/static", StaticFiles(directory=str(BASE_DIR / "static")), name="static")


@app.get("/")
async def serve_spa():
    return FileResponse(str(BASE_DIR / "static" / "index.html"))
