import subprocess
import sys
import uuid
import shutil
from pathlib import Path

MAX_CODE_LENGTH = 50 * 1024        # 50KB
MAX_OUTPUT_LENGTH = 100 * 1024     # 100KB
WALL_CLOCK_TIMEOUT = 5             # seconds
CPU_TIME_LIMIT = 3                 # seconds
MEMORY_LIMIT = 128 * 1024 * 1024   # 128 MB

SANDBOX_DIR = Path("/tmp/python_sandbox")


def _set_limits():
    """Apply resource limits in the child process (before exec)."""
    import resource
    try:
        resource.setrlimit(resource.RLIMIT_CPU, (CPU_TIME_LIMIT, CPU_TIME_LIMIT + 1))
    except Exception:
        pass
    try:
        resource.setrlimit(resource.RLIMIT_AS, (MEMORY_LIMIT, MEMORY_LIMIT))
    except Exception:
        pass
    try:
        resource.setrlimit(resource.RLIMIT_FSIZE, (0, 0))
    except Exception:
        pass


def _make_result(stdout="", stderr="", timed_out=False, truncated=False):
    """构建统一的执行结果字典。"""
    return {
        "stdout": stdout,
        "stderr": stderr,
        "timedOut": timed_out,
        "truncated": truncated,
    }


def _truncate(text, limit):
    """截断过长文本，超过限制时追加截断提示。"""
    if len(text) > limit:
        return text[:limit] + "\n...（输出过长，已截断）", True
    return text, False


class CodeExecutor:
    def execute(self, code: str) -> dict:
        code = code.strip()
        if not code:
            return _make_result(stderr="错误：代码为空")
        if len(code) > MAX_CODE_LENGTH:
            return _make_result(
                stderr=f"错误：代码过长（限制 {MAX_CODE_LENGTH // 1024}KB）"
            )

        sandbox_id = uuid.uuid4().hex
        work_dir = SANDBOX_DIR / sandbox_id
        work_dir.mkdir(parents=True, exist_ok=True)
        script_path = work_dir / "script.py"

        try:
            script_path.write_text(code, encoding="utf-8")

            proc = subprocess.run(
                [sys.executable, "-I", str(script_path)],
                capture_output=True,
                timeout=WALL_CLOCK_TIMEOUT,
                cwd=str(work_dir),
                preexec_fn=_set_limits,
                env={"PATH": "/usr/bin:/bin", "HOME": "/tmp"},
            )

            if proc.returncode and proc.returncode < 0:
                # Killed by signal (e.g., SIGXCPU from RLIMIT_CPU)
                return _make_result(
                    stderr=f"错误：代码执行超时或超出资源限制（信号 {-proc.returncode}）",
                    timed_out=True,
                )

            stdout = proc.stdout.decode("utf-8", errors="replace")
            stderr = proc.stderr.decode("utf-8", errors="replace")

            stdout, out_trunc = _truncate(stdout, MAX_OUTPUT_LENGTH)
            stderr, err_trunc = _truncate(stderr, MAX_OUTPUT_LENGTH)

            return _make_result(
                stdout=stdout,
                stderr=stderr,
                truncated=out_trunc or err_trunc,
            )

        except subprocess.TimeoutExpired:
            return _make_result(
                stderr=f"错误：代码执行超时（超过 {WALL_CLOCK_TIMEOUT} 秒），可能存在死循环",
                timed_out=True,
            )
        except Exception as e:
            return _make_result(stderr=f"系统错误：{e}")
        finally:
            shutil.rmtree(work_dir, ignore_errors=True)
